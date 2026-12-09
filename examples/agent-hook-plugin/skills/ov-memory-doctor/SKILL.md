---
name: ov-memory-doctor
description: >
  Diagnose and fix the VibeKing context integration on this machine: the install (plugin enablement, hooks, MCP server, skills), the client configuration (ovcli.conf / ov.conf / VIBEKING_* env) and the connection to the VibeKing server (reachability, 401/403, /mcp). Use whenever VibeKing "isn't working": no <vibeking-context> block, empty recall, captures not landing, missing or failing VibeKing MCP tools, 401/403, an offline statusline, right after installing or updating the integration or switching servers/keys, or when the user asks for its status. Triggers: "memory not working", "context not injected", "check VibeKing", "plugin status", "cannot connect to VibeKing", "recall is empty", "401".
allowed-tools: Bash(node *ov-memory-doctor.mjs*)
---

# VibeKing Context Doctor

Troubleshooting for the VibeKing context integration in Claude Code and Cursor. Three things go wrong on a user's machine, each silently:

- **Install** — the plugin Claude Code loads, or the hooks and MCP server `scripts/install.mjs` wrote into Cursor's configuration, the runtime beside them, and the skills. When these are wrong, nothing runs and nothing is logged anywhere.
- **Configuration** — `~/.vibeking/ovcli.conf`, `~/.vibeking/ov.conf` and `VIBEKING_*` environment variables, resolved as env → ovcli.conf → ov.conf → defaults. A malformed file reads as "no config" and the integration silently falls back to `http://127.0.0.1:1933` with no key (Claude Code disables itself instead); a stray env var silently overrides the file.
- **Connection** — on a self-hosted server `/health` answers 200 even with a bad key, so everything can look reachable while every real request 401s. Behind an authenticating proxy `/health` and `/ready` are gated too, so the same probe answers 401 without a key and says nothing about the url.

When the resolved url is loopback, the server runs on this machine and the doctor adds a **Server health** section: whether anything listens on the port, plugin-only keys in `ov.conf` that make the server refuse to start, and `GET /ready`, the server's own per-subsystem verdict. For a remote server only `/ready` is probed. Everything else on the server side is `vibeking-server doctor`, run in the server's Python environment.

## Step 1 — run the doctor

Run the one command for the host this session runs in:

| Host | Command |
|---|---|
| Claude Code | `node <directory of this skill>/../../scripts/ov-memory-doctor.mjs` |
| Cursor | `node ~/.vibeking/agent-integrations/cursor/scripts/ov-memory-doctor.mjs` |

On Claude Code the doctor ships in the same plugin as this skill, two directories above it, and hands over to Claude Code's own doctor, which it recognises from the environment (pass `claude-code` as the first argument if it reports another client). With `VIBEKING_HOME` set, the `~/.vibeking` copy lives under it instead. Options: `--json` (machine-readable), `--offline` (skip network probes), `--timeout <ms>` (per probe, default 5000), `--no-color`.

The report has sections such as Environment, Plugin install, Configuration, Workspace, Connection, Server health and Recent activity, and a Summary listing every ✗/⚠ with a fix. Read the whole report before acting: one root cause usually shows up in several sections (a bad key → "api key rejected" + "system/status → 401").

The API key is never printed in full. Three-segment keys are shown as `account=<a> user=<u> secret=abcd…wxyz` (the first two segments are base64url identity, decoded so the user can see which account/user the key claims). Other shapes are shown as `abcd…wxyz (N chars, unsupported format)`. Keep it that way in anything you show the user.

## Step 2 — map findings to causes

Work top-down; fix the first ✗ and rerun before chasing the next. Findings that only Claude Code reports are in the Claude Code section of [reference.md](reference.md).

| Doctor finding | Meaning | Action |
|---|---|---|
| `plugin files missing` / `the shared runtime is not assembled beside this integration` | A partial or interrupted install; the first hook dies on a missing module and the host reports nothing | Cursor: run the install script again (below). Claude Code: reinstall the plugin (reference.md). |
| `<hooks file> not found` / `has no VibeKing hooks` | The integration was never installed for this host, or the host's config was rewritten without the VibeKing entries | Run the install script again. |
| `<hooks file> cannot be parsed` | The host's config is not valid JSON; the install script refuses to overwrite a file it cannot read | Fix the JSON with the user, then run the install script again. |
| `an installed hook names a script that is not on disk` / `the MCP server points at a proxy that is not on disk` | The runtime directory was moved or deleted after install | Run the install script again. |
| `no 'vibeking' MCP server` / `<mcp file> not found` | Hooks may work, but the VibeKing MCP tools are not wired up | Run the install script again. If `mcp.json` already held a `vibeking` server the script did not write, it was kept on purpose. |
| `the MCP server is tagged for <other client>` | The proxy reads its configuration under another client's name | Run the install script again. |
| `skills missing from …` | A skill was removed, or the install script kept a same-named directory it did not write | Run the install script again; move the unmanaged directory aside first if the user agrees. |
| `this copy was installed for <other client>` | The doctor was run from another host's copy | Run the command for this host from Step 1. |
| `ovcli.conf cannot be parsed` / `no usable config` | Trailing comma/comment; the file is treated as absent and the localhost default applies | Fix the JSON. Fresh machine: create `~/.vibeking/ovcli.conf` (`chmod 600`) with `{"url": "http://127.0.0.1:1933"}` for a local server, plus `api_key` when the server asks for one. |
| `node is not on PATH` / node < 18 | Hooks and the MCP server run `node`; GUI launches often lack nvm/volta shims | Put node on PATH for the environment that launches the host. |
| `server unreachable` (refused / dns / timeout / tls) | Wrong url/port, server down, DNS/VPN, private CA | Compare with `curl -sS <url>/health`; curl OK + doctor fails ⇒ proxy or CA issue (Step 3). |
| `base URL ends with /api/v1` or `/mcp`, no scheme, `GET /health → 404` | url shape wrong | Fix `url` to the API root. |
| `/health is authenticated at this deployment` (info) / `api key rejected on /health → 401` | A proxy in front of the server gates `/health` and `/ready` | The info line needs no fix. The ✗ means the proxy rejected this key: use one issued for that deployment. |
| `api key rejected` then `system/status → 401 Invalid API Key` | Key invalid/revoked/for another deployment | Get the key re-issued; check nothing overrides ovcli.conf ("← env" in the Configuration section). |
| `using the ROOT api key` / `403 ROOT API keys cannot access tenant-scoped data APIs` | `api_key` fell through to `ov.conf server.root_api_key`, or the root key was pasted | Use a user/admin key. |
| `server is in trusted mode and needs account + user` | Server identity comes from headers | Set `account` and `user` in ovcli.conf. |
| `configured account/user differ from the key's identity` / `plugin auth mode 'trusted' differs from the server's 'api_key'` | In `api_key` mode the server ignores the identity headers; data lands under the key's identity | Remove them (or set `VIBEKING_AUTH_MODE=api_key`), or use a key for that identity. |
| `request/capture timeout exceeds the hook budget` | The host kills the hook before the request finishes | Lower the timeout the finding names (`VIBEKING_TIMEOUT_MS`, `VIBEKING_RECALL_TIMEOUT_MS`, `VIBEKING_CAPTURE_TIMEOUT_MS`). |
| `POST /mcp tools/list → 404/406/502/504` while /health is fine | Reverse proxy not forwarding `/mcp`, rewriting `Accept`, or buffering SSE | Fix the proxy (`proxy_buffering off`, forward `/mcp`, pass `Authorization`). |
| `proxy variables set` + curl works but hooks fail | Node's fetch ignores `HTTP(S)_PROXY`; no CA handling | `NODE_USE_ENV_PROXY=1` or `NODE_EXTRA_CA_CERTS=<ca.pem>` in the environment that launches the host. |
| `MCP proxy last started against <other url>` | The proxy is a long-lived process; a changed url only takes effect after a restart | Restart the host. |
| `one or more injection paths are switched off` | `VIBEKING_AUTO_RECALL=0` / `VIBEKING_AUTO_CAPTURE=0` or the matching `plugin.<client>` setting | Switch it back on if the user did not intend it. |
| `no hook state … yet` / `no hook log … debug is on but no hook has run` | The host is not spawning the hooks at all | An install, registration or node problem, not a server problem. |
| `no session has ever captured a turn` | The Stop hook runs but writes fail | Fix the Connection findings; failed writes are queued and replayed at the next session start. |
| `ov.conf has a top-level '<harness>' block` / `server.url is rejected` | Plugin-only keys in the server's own config; the server refuses to start at its next restart | Move them to ovcli.conf (`plugin.<client>`, `url`) and delete them from ov.conf. |
| `nothing listens on port … — the server is not running` | Server down or never started | Start it (`vibeking-server`; first time `vibeking-server init`). Ask before restarting a server the user runs. |
| `/ready: embedding → error …` | The running server cannot call its embedding provider: recall searches nothing, commits extract nothing | Fix `embedding.*` in ov.conf and restart; `vibeking-server doctor` prints the provider's reply. |
| `/ready: vectordb → …` / `/ready: agfs → …` | Storage broken: disk full, two servers on one workspace, corrupted index | Server log; stop the duplicate; free disk. |
| `server is still initializing (503 /ready)` | First start downloads a local embedding model, or init is slow | Wait and rerun; if it never finishes, read the server log. |
| `docker container is up but has no ov.conf` | Official image started without a config mount (every request 503s) | Mount `~/.vibeking` at `/app/.vibeking`, or `docker exec -it vibeking vibeking-server init`. |

The install script, for the Cursor rows above, is in the checkout of the VibeKing repository the integration was installed from; `source` in `~/.vibeking/agent-integrations/cursor/integration.json` names that checkout, and each finding's fix line prints the full command:

```bash
node <vibe-king checkout>/examples/agent-hook-plugin/scripts/install.mjs            # add --dry-run to list the changes first
```

It downloads nothing, writes only under `~/.cursor` and `~/.vibeking/agent-integrations/cursor`, keeps other hooks and MCP servers, and is safe to run again.

More symptoms, exact error strings, where each piece lives and the Claude Code notes: [reference.md](reference.md).

## Step 3 — targeted checks (only when the report is not conclusive)

Prove hooks run at all: put `VIBEKING_DEBUG=1` in the environment that launches the host, run one turn, then read `~/.vibeking/logs/<client>-hooks.log` (`cc-hooks.log` on Claude Code; JSONL; grep `"error"`). An absent or unchanged log after a full turn means the hooks were not spawned.

Prove the key and identity by hand (`Bearer` is case-sensitive with exactly one space):

```bash
URL=<url>; KEY=<key>
curl -sS "$URL/health"                                  # reachability, version, auth_mode (401 when a proxy gates /health)
curl -sS -H "Authorization: Bearer $KEY" "$URL/health"  # 200 without account_id/user_id/role ⇒ key invalid
curl -sS -w '\n%{http_code}\n' -H "Authorization: Bearer $KEY" "$URL/api/v1/system/status"  # real 401/403
```

Prove `/mcp` directly (stateless — no initialize needed):

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$URL/mcp" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -H "Authorization: Bearer $KEY" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Prove a capture landed: the VibeKing session id is the host's own session id behind a prefix (`cc-` Claude Code, `cu-` Cursor), and both keep session state in `~/.vibeking/hook-state/<client>/`. `GET $URL/api/v1/sessions/<id>` (or `ov session get <id>`) should show the captured messages, and `commit_count > 0` proves extraction ran.

Second opinion from the CLI: `ov health` and `ov config validate` read the same `~/.vibeking/ovcli.conf`. `ov config list` reveals whether a different profile was switched in with `ov config switch`, which also retargets the integration unless env vars win.

Server side (only meaningful when the server runs on this machine):

```bash
curl -sS "$URL/ready"                       # agfs / vectordb / api_key_manager / embedding / ollama
vibeking-server doctor                    # in the server's own environment: config, native engine, embedding probe, VLM key, disk
lsof -nP -iTCP:1933 -sTCP:LISTEN            # who owns the port
docker logs --tail 100 vibeking           # container deployments
```

## Fixing

- Edit `~/.vibeking/ovcli.conf` only with the user's agreement; show the change, keep unknown keys, keep mode 0600, never echo the key.
- Install problems are fixed by running the install script again (Cursor) or reinstalling the plugin (Claude Code, reference.md), not by editing the host's hook or MCP configuration by hand. The exceptions, the Claude Code switches named in reference.md, are edited only for the keys named there.
- After changing `url`, installing or updating: restart the host or start a new session. Hooks re-read config per invocation, the MCP proxy does not.
- Confirm the fix by rerunning the doctor, then by observing an `<vibeking-context>` block on the next prompt.

## Documentation

- Source and issues: <https://github.com/nguyenthuan155632/vibe-king> — the integration lives under `examples/agent-hook-plugin/`; its `README.md` and `hosts/claude-code/README.md` cover install, configuration keys and known limitations.

## Rules

- Never print a full API key or the raw contents of `ovcli.conf`; the doctor's masked forms are the limit.
- `/health` returning 200 proves reachability only. Auth is proven by the identity fields with a key, or by `/api/v1/system/status`.
- `ov doctor` is `vibeking-server doctor`: it validates the server's own config and providers, and says nothing about this integration. Run it for provider-level failures, not first.
- The doctor only reads. Never stop, restart or `kill` the user's server, or edit `ov.conf`, without asking.
- Older proxy versions say "check that 'ov serve' is running" — there is no such command; the server is started with `vibeking-server`.
