# Usage/Audit Guide

Usage/Audit is the product statistics and request audit module that VibeKing Server provides
for Console. It reuses VibeKing's existing observability events, does not require Console to
depend on Prometheus directly, and does not write to the statistics store synchronously on the
normal API request path.

## When to Use It

The module currently serves the Console P0 pages:

- Overview landing view: context data volume, today's tokens, today's retrievals, Agent overview
- Token trend: query model token consumption over a date range
- Context commit heatmap: query context write activity by date and hour bucket
- Request log: paginated query of request details, status, duration, and success rate

This data carries product semantics; it is not operational metrics. For QPS, latency histograms,
queue depth, cache hit/miss, and similar, keep using Prometheus metrics.

## How It Works

The data flow is as follows:

```text
Business request / model call
        |
        v
Observability Event Bus
        |
        +--> Metrics subscriber
        |
        +--> Usage/Audit subscriber
                  |
                  v
            Usage/Audit worker
                  |
                  v
            Usage/Audit store
                  |
                  v
          /api/v1/console/* BFF
```

Key points:

- Usage/Audit subscribes to the shared event bus, so no Console-specific instrumentation is scattered around the code.
- `server.observability.metrics.enabled=false` does not affect Usage/Audit.
- The request path only publishes events without blocking; a background worker writes to the store in batches.
- The worker uses a bounded queue; when the queue is full, statistics events are dropped and `dropped_count` is incremented.
- On shutdown the service flushes the remaining events on a best-effort basis; if a batch is already being written, it waits for that batch to finish so that trailing audit records are neither lost nor written twice.

## Configuration

Usage/Audit is enabled by default. A minimal configuration does not need any of these fields.

Full configuration example:

```json
{
  "server": {
    "observability": {
      "usage_audit": {
        "enabled": true,
        "backend": "sqlite",
        "sqlite_path": "/path/to/usage_audit.sqlite3",
        "queue_size": 10000,
        "batch_size": 500,
        "flush_interval_seconds": 1.0,
        "shutdown_flush_timeout_seconds": 3.0,
        "usage_retention_days": 14,
        "audit_retention_days": 7,
        "audit_retention_per_account": 1000,
        "timezone": "local",
        "inventory_ttl_seconds": 10.0
      }
    }
  }
}
```

Field reference:

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Whether Usage/Audit is enabled |
| `backend` | `"sqlite"` | `sqlite` (local file) or `postgres` (shared PostgreSQL) |
| `postgres` | `{}` | PostgreSQL connection parameters, required when `postgres` is selected; see the example below |
| `sqlite_path` | `null` | SQLite file path; when empty, `_system/usage_audit/usage_audit.sqlite3` under the current VibeKing workspace is used |
| `queue_size` | `10000` | Size of the background write queue |
| `batch_size` | `500` | Maximum number of events in a single batch write |
| `flush_interval_seconds` | `1.0` | Interval of the worker's periodic flush |
| `shutdown_flush_timeout_seconds` | `3.0` | How long to wait for the flush on service shutdown |
| `usage_retention_days` | `14` | Retention in days for aggregated statistics, including tokens, retrievals, the context write heatmap, and Agent activity; `0` disables pruning by days |
| `audit_retention_days` | `7` | Retention in days for request audit logs; `0` disables pruning by days |
| `audit_retention_per_account` | `1000` | Number of most recent request audit records kept per account; `0` disables pruning by count |
| `timezone` | `"local"` | Fallback query time zone when a Console request does not pass `timezone`; writes are always stored in UTC. `"local"` means the local time zone of the machine/container the server process runs on |
| `inventory_ttl_seconds` | `10.0` | Cache TTL for the current context data volume query |

The local edition uses SQLite by default. When multiple instances serve Console at the same time,
you can choose the shared PostgreSQL backend. All instances use the same database and schema, and
each runs its own background worker.

### PostgreSQL

Install `vibeking[postgres]` and have an administrator run
[`sql/001_usage_audit_postgres.sql`](sql/001_usage_audit_postgres.sql) once.
At runtime only the version, column types, primary keys, text collation, and identity are
validated; tables are not created or migrated.
The PostgreSQL schema version is managed independently and is currently `2`; it does not use the
SQLite version number.
If the preview v1 schema is already in use, have an administrator run
[`sql/002_usage_audit_deletion_fence.sql`](sql/002_usage_audit_deletion_fence.sql);
stop all writing instances before the upgrade, deploy the new version everywhere after the
migration, and do not run old writers alongside new ones.

```json
{
  "server": {
    "observability": {
      "usage_audit": {
        "backend": "postgres",
        "postgres": {
          "host": "127.0.0.1",
          "port": 5432,
          "user": "vibeking_runtime",
          "password": "<password>",
          "database": "vibeking",
          "schema": "vibeking_usage_audit",
          "maxsize": 10,
          "connect_timeout": 10,
          "lock_timeout_ms": 1000,
          "sslmode": "verify-full",
          "sslrootcert": "/path/to/ca.pem"
        }
      }
    }
  }
}
```

`user` and `database` are required; `host` defaults to `127.0.0.1` and `port` to `5432`.
`schema` defaults to `vibeking_usage_audit` and only accepts a lowercase SQL identifier of 1–63
characters; for a custom schema, first replace every occurrence of the schema name in the
table creation script.
The connection parameters also support `sslcert` and `sslkey`; a DSN is not accepted. `sslmode`
defaults to `prefer`; in production, set the verification mode to match the database's TLS
configuration.
`lock_timeout_ms` defaults to `1000`, with a range of `1..60000`. In each write/delete transaction
it limits how long a single wait for an advisory lock or a table/row lock may take. A timeout rolls
back the whole batch; the worker records the failure and drops the batch under the existing
best-effort semantics, while a delete timeout is reported to the caller as an error. Shutdown still
waits for transactions that have already started; this setting limits database lock waits and does
not turn the shutdown timeout into a forced cancellation deadline.
The runtime role needs `USAGE` on the schema, `SELECT/INSERT/UPDATE/DELETE` on the tables, and
`USAGE/SELECT` on the sequences; it does not need the `CREATE` privilege.

Accumulation and pruning for the four projections happen in the same transaction, and an
account-level transactional advisory lock coordinates writes and deletes across instances. Usage is
pruned by the latest UTC date of each account in the current batch; Audit is pruned by the latest
persisted UTC date and then keeps the most recent N records by insertion ID, matching the SQLite
behavior. Queries are always scoped to an account and support user filtering and read-side time zone
conversion. The count and the rows of an Audit page use the same database snapshot.

A delete also increments the shared deletion version and stores an account-scoped or user-scoped
fence in the same transaction. When an event is enqueued it captures the version the writer has
observed; when another instance later writes an old queue, it first compares versions and rejects
old events in the deleted scope before generating projections. The decision does not depend on
event time or machine clocks. The writer refreshes the version on every write; new events in the
same scope that are received after a remote delete but before the refresh are also conservatively
dropped, while events received after the refresh are written normally, including for a recreated
identity with the same name. Fences are not cleaned up by the projection retention policy or by
account data deletion, to prevent old queues from writing data back.

Switching the backend does not migrate existing SQLite data automatically. The event queue is still
an in-process bounded queue and offers neither restart recovery nor exactly-once delivery; the
database transaction only guarantees the atomic write of one batch.

## Data Definitions

### Token

Comes from model call events:

| Event | How Console currently reports it |
| --- | --- |
| `vlm.call` | `prompt_tokens` counts toward `vlm_input`, `completion_tokens` counts toward `vlm_output` |
| `embedding.call` | `prompt_tokens` counts toward `embedding_input` |
| `rerank.call` | Already persisted, but not yet shown in the Console summary/series |

### Today's Retrievals

Comes from the HTTP request completion event `http.request`:

| API route | operation |
| --- | --- |
| `POST /api/v1/search/find` | `find` |
| `POST /api/v1/search/search` | `search` |

`2xx` and `3xx` are recorded as `success`, `4xx/5xx` as `error`. The Dashboard's today's retrievals
only shows the number of successful requests.

`usage_retrieval_hourly.result_count` accumulates the final number of results in successful HTTP
responses: list mode uses `total`, and the context mode of `search` uses the length of `entries`.
Failed requests only increase the request count.
This value is written with `http.request` and does not accumulate the result count of the internal
`retrieval.completed`; a single HTTP request may trigger several internal retrievals that are then
deduplicated and truncated, so it cannot be compared directly with the retrieval observer counts
since process start. The statistics still cover only the two endpoints in the table above and
exclude MCP and the deprecated `/recall`.

The total result count is not the number of zero-result requests; the zero-result rate cannot be
derived from `request_count` and `result_count` alone.
Result counts in buckets that existed before the fix remain at their historical zero value and are
not backfilled.

### Context Commit Heatmap

Comes from successful public write requests:

| API route | operation |
| --- | --- |
| `POST /api/v1/resources` | `add_resource` |
| `POST /api/v1/skills` | `add_skill` |
| `POST /api/v1/sessions/{session_id}/messages` | `session_add_message` |
| `POST /api/v1/sessions/{session_id}/commit` | `session_commit` |

Only `2xx/3xx` requests enter the context commit statistics.

### Context Data Volume

The context data volume on the Dashboard landing view is a query of the current state, not an
accumulation of historical events:

- `files`: reads `stat.count` of `viking://resources`
- `skills`: reads `stat.count` of the current Agent's `skills` root directory
- `memories`: reads `stat.count` of the `memories` root directories of the current User and the current Agent and sums them

`stat.count` is the directory count field exposed by the underlying `VikingFS.stat()`. Usage/Audit
does not build vector filters itself, nor does it derive the current inventory from historical
write events.

This part goes through the `inventory_ttl_seconds` cache so that Console refreshes do not hit the
underlying storage too often. A business root directory that does not exist is treated as 0, so that
new environments or empty tenants do not emit warnings repeatedly.

### Request Audit

Request audit comes from `http.request` and keeps these fields:

- `request_id`
- `account_id`
- `user_id`
- `method`
- `route`
- `api_type`
- `status_code`
- `duration_ms`
- `error_code` (standard error responses only)
- `error_message` (standard error responses only)
- `error_details` (standard error responses only, nullable)
- `created_at`

The error fields come from the standard error structure VibeKing has already returned to the
caller; the HTTP response body is neither read nor cached. `error_details` goes through credential
redaction and a size limit; it may contain rejected parameter values, but the raw request body,
headers, query string, stack trace, and exception text are not stored in addition.

The following routes are excluded from the audit:

- `/metrics`
- `/health`
- `/ready`
- `/docs`
- `/docs/oauth2-redirect`
- `/redoc`
- `/openapi.json`
- `/favicon.ico`
- `/favicon.png`
- `/apple-touch-icon.png`
- `/api/v1/console/*`

## Console BFF API

All endpoints live on the VibeKing Server side:

```text
/api/v1/console/*
```

The Console frontend accesses them through the Console server's allowlist proxy:

```text
/console/api/v1/ov/console/dashboard/summary
/console/api/v1/ov/console/tokens
/console/api/v1/ov/console/context-commits
/console/api/v1/ov/console/audit
```

Permission requirements:

- `ROOT` and `ADMIN` have access
- A regular `USER` gets `403 PERMISSION_DENIED`

### Dashboard Summary

```text
GET /api/v1/console/dashboard/summary
```

Parameters:

| Parameter | Required | Description |
| --- | --- | --- |
| `timezone` | No | IANA time zone name (e.g. `Asia/Shanghai`); falls back to the server time zone when omitted; used to determine the time zone boundary of "today" |

Example response:

```json
{
  "status": "ok",
  "result": {
    "context_counts": {
      "files": 12,
      "skills": 3,
      "memories": 8,
      "total": 23
    },
    "today_tokens": {
      "vlm_input": 1000,
      "vlm_output": 500,
      "embedding_input": 200,
      "total": 1700
    },
    "today_retrievals": {
      "find": 10,
      "search": 4,
      "total": 14
    }
  }
}
```

If Usage/Audit is disabled or not yet initialized, the response is:

```json
{
  "status": "ok",
  "result": {
    "enabled": false,
    "message": "Usage/Audit is disabled or not initialized."
  }
}
```

### Token Series

```text
GET /api/v1/console/tokens?start_date=2026-05-01&end_date=2026-05-12&bucket=day
```

Parameters:

| Parameter | Required | Description |
| --- | --- | --- |
| `start_date` | Yes | Start date in `YYYY-MM-DD` format (interpreted in the time zone given by `timezone`) |
| `end_date` | Yes | End date in `YYYY-MM-DD` format (interpreted in the time zone given by `timezone`) |
| `bucket` | No | Only `day` is supported at the moment |
| `timezone` | No | IANA time zone name (e.g. `Asia/Shanghai`); falls back to the server time zone when omitted; the returned `date` buckets follow this time zone |

Dates in the range that have no data are filled in the response.

### Context Commits

```text
GET /api/v1/console/context-commits?start_date=2026-05-01&end_date=2026-05-12&bucket=4h
```

Parameters:

| Parameter | Required | Description |
| --- | --- | --- |
| `start_date` | Yes | Start date in `YYYY-MM-DD` format (interpreted in the time zone given by `timezone`) |
| `end_date` | Yes | End date in `YYYY-MM-DD` format (interpreted in the time zone given by `timezone`) |
| `bucket` | No | `hour` or `4h`, defaults to `hour` |
| `timezone` | No | IANA time zone name (e.g. `Asia/Shanghai`); falls back to the server time zone when omitted; the returned `date` / `hour` buckets follow this time zone |

Buckets in the date and hour range that have no data are filled in the response.

### Audit Logs

```text
GET /api/v1/console/audit?page=1&page_size=20&status=success,error&api_type=search.find
```

Parameters:

| Parameter | Required | Description |
| --- | --- | --- |
| `page` | No | Page number, starting from `1` |
| `page_size` | No | Records per page, range `1..100` |
| `request_id` | No | Exact match on the request id |
| `status` | No | May be repeated or comma-separated |
| `api_type` | No | May be repeated or comma-separated |

`status` supports:

- `success` / `ok`: `2xx` and `3xx`
- `2xx`
- `3xx`
- `error` / `failed`: `4xx/5xx`
- Wildcard ranges such as `4xx` and `5xx`
- A specific status code, for example `404`

Response fields:

```json
{
  "status": "ok",
  "result": {
    "total": 123,
    "success_rate": 0.98,
    "page": 1,
    "page_size": 20,
    "items": []
  }
}
```

`success_rate` is the share of `2xx/3xx` under the current filters.

## Local Verification

After starting the server, you can generate data by sending a request:

```bash
curl -X POST "http://127.0.0.1:1933/api/v1/search/find" \
  -H "Authorization: Bearer $VIBEKING_API_KEY" \
  -H "X-VibeKing-Account: default" \
  -H "X-VibeKing-User: default" \
  -H "Content-Type: application/json" \
  -d '{"query":"hello","limit":3}'
```

Query the Console BFF:

```bash
curl "http://127.0.0.1:1933/api/v1/console/dashboard/summary" \
  -H "Authorization: Bearer $VIBEKING_API_KEY" \
  -H "X-VibeKing-Account: default" \
  -H "X-VibeKing-User: default" \
```

If you use the Console server, access the `/console/api/v1/ov/console/*` proxy paths instead.

## Tests

Related unit tests:

```bash
.venv/bin/python -m pytest \
  tests/observability/test_events.py \
  tests/observability/test_usage_audit_store.py \
  tests/observability/test_usage_audit_worker.py \
  tests/observability/test_console_router.py \
  tests/observability/test_usage_audit_runtime.py \
  tests/observability/test_usage_audit_inventory.py \
  tests/misc/test_console_proxy.py
```

Related lint:

```bash
.venv/bin/python -m ruff check \
  vibeking/observability/events.py \
  vibeking/observability/usage_audit \
  vibeking/server/routers/console.py \
  tests/observability
```

## FAQ

### Why does a Console query return `enabled=false`?

Usually `server.observability.usage_audit.enabled=false` is set, or the Usage/Audit runtime failed to initialize.
First check whether the server startup log contains `Usage/Audit store initialized with sqlite backend`.

### Why does the Dashboard show no tokens for today?

Check whether the model call events were emitted:

- VLM needs to produce `vlm.call`
- Embedding needs to produce `embedding.call`

Statistics are stored in UTC when written; Console queries prefer the `timezone` parameter in the request for read-side bucketing.
Only when the request does not pass `timezone` is `server.observability.usage_audit.timezone` used as the fallback.

### Why are Console's own requests missing from the request log?

This is expected. `/api/v1/console/*` and `/console/*` are excluded so that Console page refreshes do not pollute the product request audit.

### Why does a regular user get 403 from the Console BFF?

The Console BFF queries account-level aggregates and audit details, so only `ROOT` / `ADMIN` are currently allowed to access it.

### Where is the SQLite file?

If `sqlite_path` is not configured, it defaults to a location under the VibeKing workspace:

```text
<workspace>/_system/usage_audit/usage_audit.sqlite3
```

You can set it explicitly with `server.observability.usage_audit.sqlite_path`.

### How do I deploy multiple instances in production?

Set `backend=postgres`, create the schema in advance, and point every instance at the same database/schema.
This setting only shares the Usage/Audit projections; business storage, locks, and other multi-instance requirements still have to be configured separately.

The contract tests against a real PostgreSQL use a random isolated schema that is dropped automatically after the tests:

```bash
OV_TEST_USAGE_AUDIT_POSTGRES='host=localhost dbname=testdb user=testuser' \
  python -m pytest tests/observability/test_usage_audit_postgres.py
```

When this environment variable is not set, the database tests are skipped, so a passing run does not prove the behavior on a real PostgreSQL.
