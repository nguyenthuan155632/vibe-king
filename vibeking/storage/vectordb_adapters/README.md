# VectorDB Adapter Integration Guide (Adding a Third-Party Backend)

This guide explains how to add a third-party vector database backend under `vibeking/storage/vectordb_adapters` and plug it into VibeKing's existing retrieval pipeline.

---

## 1. Goals and Scope

### Goals
- Add a vector database backend with minimal changes.
- Keep the upper-layer business interfaces unchanged (`find/search` and so on are called the same way).
- Encapsulate backend differences in the Adapter layer so they do not leak into the business layer.

### Non-Goals
- No changes to the upper-layer semantic retrieval strategy (tenants, directory hierarchy, recall strategy).
- No new external API protocols.

---

## 2. Place in the Architecture and Responsibilities

The current layers and their responsibilities are:

1. **Upper semantic layer (VibeKing business logic)**  
   Works against semantic interfaces and is unaware of backend protocol differences.

2. **Generic vector storage layer (Store/Backend)**  
   Provides unified query, write, delete, and count capabilities.

3. **Adapter layer (this directory)**  
   Maps the unified capabilities onto a concrete backend implementation (local/http/volcengine/vikingdb/thirdparty).

When adding a backend, you mainly change only layer 3.

---

## 3. Prerequisites

Before you start, confirm the following:

- You have the third-party backend's:
  - Collection management APIs (get/create/delete collection)
  - Data APIs (upsert/get/delete/search/aggregate)
- You know the backend's:
  - Authentication method (AK/SK, token, header)
  - Filter syntax capabilities (whether must/range/and/or are supported)
  - Index parameter constraints (dense/sparse, distance metric, index type)

---

## 4. Integration Steps

## Step 1: Add the Adapter File

Add a file in this directory, for example:

- `vibeking/storage/vectordb_adapters/thirdparty_adapter.py`

Define the class:

- `ThirdPartyCollectionAdapter(CollectionAdapter)`

The base class is in:

- `vibeking/storage/vectordb_adapters/base.py`

---

## Step 2: Implement the Minimum Required Methods

You need to implement the following methods:

1. `from_config(cls, config)`  
   - Read the backend configuration from `VectorDBBackendConfig` and construct the adapter.
   - For the collection name, `config.name or "context"` is recommended.

2. `_load_existing_collection_if_needed(self)`  
   - Lazily load the handle of an existing collection.
   - If it does not exist, leave `_collection is None`.

3. `_create_backend_collection(self, meta)`  
   - Create the collection from the given schema and return its handle.

---

## Step 3: Add Optional Hooks to Match Backend Capabilities

If the backend differs, you can override:

- `_sanitize_scalar_index_fields(...)`
- `_build_default_index_meta(...)`

If the backend supports server-side full-text recall (BM25 grep), set
`supports_fulltext_grep = True`; the default is `False`. Grep chooses the candidate recall path based on this capability, not on the name of the custom backend.

Content writes are controlled separately by `USE_CONTENT_FIELD`, which defaults
to `False`; the `content` field is then skipped on write. An Adapter that needs to store the body text sets `USE_CONTENT_FIELD = True`;
an Adapter that only queries an existing full-text index can leave writes off.

Override `fulltext_available()` to probe whether the actual service is ready: `True` uses full-text recall,
`False` falls back to the file system; the default returns `None`, which keeps the collection metadata check and cache.

`fulltext_candidate_limit` is the positive integer cap on candidates allowed for a single full-text recall; the default is
`100000`. Grep reads the cap from the current account's Adapter and sets
`candidate_limit_reached` when the effective candidate budget is reached. The existing `prepare_content_for_write()` extension point can
handle the body text and backend byte limits at the write boundary; Grep always reads the original text for regex matching.

Purpose: keep backend-specific differences contained inside the adapter.

---

## Step 4: Register with the Factory

Edit:

- `vibeking/storage/vectordb_adapters/factory.py`

Add a mapping to `_ADAPTER_REGISTRY`, for example:

```python
"thirdparty": ThirdPartyCollectionAdapter
```

With this, `create_collection_adapter(config)` routes to your implementation automatically.

---

## Step 5: Extend the Configuration Model

Make sure the configuration can declare the new backend (such as `backend: thirdparty`) and its specific fields (endpoint/auth/region and so on).

Principles:
- `create_collection` binds the collection using the name from the configuration.
- Later operations use that binding by default; collection_name does not need to be passed each time.

---

## Step 6: Configure ov.conf

An Adapter that is not committed to this repository, or that lives in a third-party repository, can be loaded dynamically by setting `backend` to its full class path.
You can also use the `custom_params` field to pass custom parameters.

Add the following configuration to `ov.conf`:

```json
{
  "storage": {
    "vectordb": {
      "backend": "tests.storage.mock_backend.MockCollectionAdapter",
      "name": "mock_test_collection",
      "custom_params": {
        "custom_param1": "val1",
        "custom_param2": 123
      }
    }
  }
}
```

Notes:
1. `backend`: The full Python path of the Adapter class (for example `my_project.adapters.MyAdapter`).
2. `custom_params`: A dictionary that can hold any custom parameters; the Adapter's `from_config` method can read these values through `config.custom_params`.



---

## 5. Filter and Query Compatibility Rules

- The Adapter must be compatible with the unified filter expression.
- Filter expressions passed from the upper layer reach the backend query through the unified compilation flow.
- If the third-party syntax differs, map it inside the adapter; do not change the upper-layer calling protocol.

Key principles:
- **The backend DSL does not surface in the business layer**.
- **The business layer does not depend on third-party proprietary query syntax**.

---

## 6. Minimal Code Skeleton (Example)

```python
from __future__ import annotations
from typing import Any, Dict

from vibeking.storage.vectordb_adapters.base import CollectionAdapter

class ThirdPartyCollectionAdapter(CollectionAdapter):
    def __init__(self, *, endpoint: str, token: str, collection_name: str):
        super().__init__(collection_name=collection_name)
        self.mode = "thirdparty"
        self._endpoint = endpoint
        self._token = token

    @classmethod
    def from_config(cls, config: Any):
        if not config.thirdparty or not config.thirdparty.endpoint:
            raise ValueError("ThirdParty backend requires endpoint")
        return cls(
            endpoint=config.thirdparty.endpoint,
            token=config.thirdparty.token,
            collection_name=config.name or "context",
        )

    def _load_existing_collection_if_needed(self) -> None:
        if self._collection is not None:
            return
        # TODO: Check whether the remote collection exists; if it does, initialize the handle
        # self._collection = ...
        pass

    def _create_backend_collection(self, meta: Dict[str, Any]):
        # TODO: Call the backend's create collection and return the collection handle
        # return ...
        raise NotImplementedError
```

---

## 7. Testing Requirements (Mandatory)

Cover at least the following scenarios:

1. The backend factory routes correctly (the new adapter can be created).
2. The collection lifecycle works (exists/create/drop).
3. The basic data path works (upsert/get/delete/query).
4. count/aggregate behave correctly.
5. Filter conditions take effect correctly (including combined conditions).

---

## 8. FAQ and Troubleshooting

### Q1: Startup reports that the backend is not supported
- Check that it is registered in the factory.
- Check that the backend string in the configuration matches the registry key.

### Q2: The collection is created successfully but queries return nothing
- Check that the bound collection name is consistent.
- Check that the index was created successfully.
- Check whether the filter mapping wrongly turned the condition into an empty one.

### Q3: count and the number of query results do not match
- Check the aggregate API's field naming and the parsing of its response structure.
- Check that count and query use the same filter.

---

## 9. Acceptance Criteria

Integration is considered complete when the following conditions are met:

- `backend=thirdparty` initializes normally.
- After create, the full upsert/get/query/delete/count flow works.
- It takes part in the `find/search` retrieval pipeline without changes to how the upper-layer business code calls it.
- All backend differences are encapsulated in the adapter layer.
