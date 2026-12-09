# VikingVectorIndex

A high-performance vector database module for the VibeKing project, designed for AI Agent scenarios. It provides vector storage, retrieval, and aggregation analysis.

## Features

- **Hybrid vector retrieval**: Hybrid search over dense and sparse vectors
- **Multimodal support**: Vectorization and retrieval of text, images, and video
- **Rich search methods**: Vector search, ID search, scalar search, random search, and keyword search
- **Data aggregation analysis**: Total count, grouped count, filtered aggregation, and other analysis operations
- **Flexible storage modes**: In-memory mode (Volatile) and persistent mode (Persistent)
- **Automatic TTL expiration**: Time-to-live management with automatic cleanup of expired data
- **Automatic index rebuild**: Background tasks detect and rebuild indexes automatically
- **High performance**: The core engine is implemented in C++ and bound through a Python abi3 extension
- **Thread safety**: Key data structures support concurrent access

## Architecture

### Overall Architecture

VikingVectorIndex uses a layered architecture:

```
Application Layer (user code/API)
         ↓
Collection Layer (collection management, data operations, index coordination)
         ↓
   ┌─────┴─────┐
   ↓           ↓
Index Layer  Storage Layer
(retrieval)  (three tables)
   ↓           ↓
C++ Engine (abi3 binding)
```

### Three-Table Storage Model

VikingVectorIndex uses three tables to separate responsibilities:

**C Table (Candidate Table)**
- Stores the latest vector and scalar data
- Key: `label` (uint64)
- Value: vector + fields + expiration time

**D Table (Delta Table)**
- Records the data change history (PUT/DELETE)
- Used for incremental index updates and crash recovery
- Key: `timestamp_label`
- Periodic cleanup: keeps the records newer than the oldest index version

**T Table (TTL Table)**
- Sorted by expiration time to speed up TTL cleanup
- Key: `expire_timestamp_label`
- A background task periodically scans for and deletes expired data

### Indexing

**VolatileIndex (in-memory index)**
- All data lives in memory and is lost on restart
- Supports incremental updates, with periodic rebuilds to reclaim space
- Suited to: test environments, temporary data

**PersistentIndex (persistent index)**
- Multi-version snapshots: each persist creates a new version directory
- Crash recovery: load the latest version + apply incremental updates
- Persists periodically in the background and cleans up old versions

Version directory layout:
```
versions/
    1704067200000000000/           # Version snapshot
    1704067200000000000.write_done # Completion marker
```

### Core Data Flow

**Insert flow**:
```
User data → validate → generate label → vectorize
  ↓
Write to C/D/T tables → notify all indexes to update
  ↓
C++ engine updates the vector index and scalar index
```

**Search flow**:
```
Query vector → index retrieval + scalar filtering
  ↓
Return labels and scores → batch-fetch full data from the C table
  ↓
Build and return SearchResult
```

### Performance Optimizations

- **Batch operations**: Fewer I/O round trips
- **Incremental updates**: Avoid full index rebuilds
- **C++ acceleration**: Vector computation is SIMD-optimized
- **Multi-version snapshots**: Writes do not block reads
- **Deferred cleanup**: Space is reclaimed in batches

## Quick Start

### Complete Example: From Scratch

```python
from vibeking.storage.vectordb.collection.local_collection import get_or_create_local_collection
import random

# Step 1: Define the collection metadata
collection_meta_data = {
    "CollectionName": "demo_collection",
    "Fields": [
        {"FieldName": "id", "FieldType": "int64", "IsPrimaryKey": True},
        {"FieldName": "embedding", "FieldType": "vector", "Dim": 128},
        {"FieldName": "text", "FieldType": "text"},
        {"FieldName": "category", "FieldType": "text"},
        {"FieldName": "score", "FieldType": "float32"},
        {"FieldName": "priority", "FieldType": "int64"},
    ],
}

# Step 2: Create the collection (in-memory mode)
collection = get_or_create_local_collection(meta_data=collection_meta_data)
# Or create it in persistent mode
# collection = get_or_create_local_collection(meta_data=collection_meta_data, path="./demo_db/")

# Step 3: Prepare test data
data_list = []
categories = ["tech", "science", "art", "sports", "music"]
for i in range(1, 101):
    data_list.append({
        "id": i,
        "embedding": [random.random() for _ in range(128)],
        "text": f"This is document number {i}",
        "category": categories[i % 5],
        "score": round(random.uniform(0.5, 1.0), 2),
        "priority": random.randint(1, 10)
    })

# Step 4: Insert data
result = collection.upsert_data(data_list)
print(f"Successfully inserted {len(result.ids)} documents")

# Step 5: Create an index
index_meta_data = {
    "IndexName": "demo_index",
    "VectorIndex": {
        "IndexType": "flat",
        "Distance": "ip"
    },
    "ScalarIndex": ["category", "priority"],
}
collection.create_index("demo_index", index_meta_data)
print("Index created successfully")

# Step 6: Vector search
query_vector = [random.random() for _ in range(128)]
search_result = collection.search_by_vector(
    index_name="demo_index",
    dense_vector=query_vector,
    limit=5
)

print("\n=== Search Results ===")
for item in search_result.data:
    print(f"ID: {item.id}, Score: {item.score:.4f}")

# Step 7: Search with a filter
search_result = collection.search_by_vector(
    index_name="demo_index",
    dense_vector=query_vector,
    limit=5,
    filters={"op": "must", "field": "category", "conds": ["tech", "science"]},
    output_fields=["text", "category", "score"]
)

print("\n=== Filtered Search Results (tech or science) ===")
for item in search_result.data:
    print(f"ID: {item.id}, Category: {item.fields.get('category')}, "
          f"Score: {item.score:.4f}, Text: {item.fields.get('text')}")

# Step 8: Clean up resources
collection.close()
```

## Collection API Usage Examples

### 1. Creating and Managing Collections

#### 1.1 Create an In-Memory Collection

```python
from vibeking.storage.vectordb.collection.local_collection import get_or_create_local_collection

# Define the collection metadata
meta_data = {
    "CollectionName": "my_collection",
    "Fields": [
        {"FieldName": "id", "FieldType": "int64", "IsPrimaryKey": True},
        {"FieldName": "vector", "FieldType": "vector", "Dim": 128},
        {"FieldName": "text", "FieldType": "text"},
    ],
}

# Create an in-memory collection (data is lost when the process exits)
collection = get_or_create_local_collection(meta_data=meta_data)
print(f"Collection '{collection.get_meta_data()['CollectionName']}' created in memory")
```

#### 1.2 Create a Persistent Collection

```python
import os

# Create a persistent collection
persist_path = "./vectordb_data/my_persistent_collection"
os.makedirs(persist_path, exist_ok=True)

collection = get_or_create_local_collection(
    meta_data=meta_data,
    path=persist_path
)
print(f"Persistent collection created at: {persist_path}")

# Close the collection
collection.close()

# Reopen the collection (data is restored automatically)
collection = get_or_create_local_collection(path=persist_path)
print("Collection reopened with all data restored")
```

#### 1.3 Configure TTL and Index Maintenance Intervals

```python
# Customize the TTL cleanup and index maintenance intervals
config = {
    "ttl_cleanup_seconds": 10,        # TTL cleanup interval: 10 seconds
    "index_maintenance_seconds": 60   # Index maintenance interval: 60 seconds
}

collection = get_or_create_local_collection(
    meta_data=meta_data,
    path="./vectordb_data/",
    config=config
)
print(f"Collection created with custom config: TTL cleanup every {config['ttl_cleanup_seconds']}s")
```

#### 1.4 Update Collection Metadata

```python
# Add a new field
collection.update(
    fields=[
        {
            "FieldName": "timestamp",
            "FieldType": "int64",
            "DefaultValue": 0
        },
        {
            "FieldName": "tags",
            "FieldType": "text",
            "DefaultValue": ""
        }
    ]
)

# Verify the new field
meta = collection.get_meta_data()
print(f"Collection now has {len(meta['Fields'])} fields")
for field in meta['Fields']:
    print(f"  - {field['FieldName']}: {field['FieldType']}")
```

### 2. Data Operations

#### 2.1 Insert/Update Data (Upsert)

```python
import time

# Prepare data
data_list = [
    {
        "id": 1,
        "vector": [0.1] * 128,
        "text": "First document",
        "timestamp": int(time.time()),
        "tags": "important"
    },
    {
        "id": 2,
        "vector": [0.2] * 128,
        "text": "Second document",
        "timestamp": int(time.time()),
        "tags": "review"
    },
    {
        "id": 3,
        "vector": [0.3] * 128,
        "text": "Third document",
        "timestamp": int(time.time()),
        "tags": "archive"
    }
]

# Insert data
result = collection.upsert_data(data_list)
print(f"Inserted IDs: {result.ids}")

# Update data (same ID)
update_data = [
    {
        "id": 1,
        "vector": [0.15] * 128,
        "text": "Updated first document",
        "timestamp": int(time.time()),
        "tags": "updated"
    }
]
result = collection.upsert_data(update_data)
print(f"Updated IDs: {result.ids}")
```

#### 2.2 Insert Data with a TTL

```python
import time

# Insert data that expires after 5 seconds
ttl_data = [
    {
        "id": 100,
        "vector": [1.0] * 128,
        "text": "Temporary document",
        "timestamp": int(time.time()),
        "tags": "temp"
    }
]

result = collection.upsert_data(ttl_data, ttl=5)
print(f"Inserted temporary data with ID: {result.ids}")

# Fetch the data immediately (succeeds)
fetch_result = collection.fetch_data([100])
print(f"Immediately fetched: {len(fetch_result.items)} items")

# Wait for the TTL to expire
print("Waiting 10 seconds for TTL expiration...")
time.sleep(10)

# Fetch again (fails)
fetch_result = collection.fetch_data([100])
print(f"After TTL expiration: {fetch_result.ids_not_exist}")
```

#### 2.3 Fetch Data in Batches

```python
# Fetch multiple records
primary_keys = [1, 2, 3, 999]  # 999 does not exist
fetch_result = collection.fetch_data(primary_keys)

print(f"Found {len(fetch_result.items)} items")
for item in fetch_result.items:
    print(f"  ID: {item.fields['id']}, Text: {item.fields['text']}")

print(f"Not found IDs: {fetch_result.ids_not_exist}")
```

#### 2.4 Delete Data

```python
# Delete a single record
collection.delete_data(primary_keys=[2])
print("Deleted ID: 2")

# Delete multiple records
collection.delete_data(primary_keys=[3, 100])
print("Deleted IDs: 3, 100")

# Verify the deletion
fetch_result = collection.fetch_data([1, 2, 3])
print(f"Remaining items: {len(fetch_result.items)}")
print(f"Not found: {fetch_result.ids_not_exist}")
```

#### 2.5 Clear All Data

```python
# Delete all data (the collection and index structure are kept)
collection.delete_all_data()
print("All data deleted")

# Verify
fetch_result = collection.fetch_data([1])
print(f"Items after delete_all: {len(fetch_result.items)}")
```

### 3. Index Management

#### 3.1 Create Different Types of Indexes

```python
# Create a basic vector index
basic_index_meta = {
    "IndexName": "basic_index",
    "VectorIndex": {
        "IndexType": "flat",
        "Distance": "ip"
    }
}
collection.create_index("basic_index", basic_index_meta)

# Create a vector index with a scalar index
scalar_index_meta = {
    "IndexName": "scalar_index",
    "VectorIndex": {
        "IndexType": "flat",
        "Distance": "l2"
    },
    "ScalarIndex": ["category", "priority", "timestamp"]
}
collection.create_index("scalar_index", scalar_index_meta)

# Create a hybrid index (dense + sparse vectors)
hybrid_index_meta = {
    "IndexName": "hybrid_index",
    "VectorIndex": {
        "IndexType": "flat_hybrid",
        "Distance": "ip",
        "SearchWithSparseLogitAlpha": 1.0
    }
}
collection.create_index("hybrid_index", hybrid_index_meta)

# List all indexes
indexes = collection.list_indexes()
print(f"Total indexes: {len(indexes)}")
for idx_name in indexes:
    print(f"  - {idx_name}")
```

#### On-Disk Index Format and Cosine Scores

The `VectorIndex` section of the local `index_meta.json` stores the engine's internal representation. When a user sets `"Distance": "cosine"`, it is written to disk as `"Distance": "ip"` plus `"NormalizeVector": true`, meaning inner product over normalized vectors, i.e. **cosine**. Only an IP index with `"NormalizeVector": false` is a plain inner product. Offline inspection, audit, or backup tools must read both fields; they must not conclude from `"Distance": "ip"` alone that the cosine score change does not apply.

`IndexMeta._get_user_meta()` performs the reverse conversion; `collection.get_index_meta_data(index_name)` returns the user-facing `"Distance": "cosine"`. This on-disk format does not record the engine's score scale: starting with v0.4.22, local pure dense cosine scores use `clamp((cosine_similarity + 1) / 2, 0, 1)`, with no need to rebuild existing indexes. Plain IP scores are unchanged and remain the inner product. Scores post-processed by sparse fusion, time decay, rerank, and similar steps cannot use this formula directly.

At runtime, the actual metric and pure dense score scale of the current account's indexes can be queried via [`GET /api/v1/observer/vikingdb?format=json`](../../../docs/en/api/18-observer.md#observer-vikingdb).

#### 3.2 Update an Index

```python
# Update the index's scalar fields and description
collection.update_index(
    index_name="basic_index",
    scalar_index=["text", "tags"],
    description="Updated basic index with text and tags fields"
)

# Get the index metadata
index_meta = collection.get_index_meta_data("basic_index")
print(f"Index: {index_meta['IndexName']}")
print(f"Description: {index_meta.get('Description', 'N/A')}")
print(f"Scalar Index: {index_meta.get('ScalarIndex', [])}")
```

#### 3.3 Drop an Index

```python
# Drop the index (data is not affected)
collection.drop_index("hybrid_index")
print("Index 'hybrid_index' dropped")

# Verify
remaining_indexes = collection.list_indexes()
print(f"Remaining indexes: {remaining_indexes}")
```

### 4. Vector Search

#### 4.1 Basic Vector Search

```python
import random

# Prepare test data
test_data = [
    {"id": i, "vector": [random.random() for _ in range(128)],
     "text": f"Document {i}", "category": ["tech", "science", "art"][i % 3]}
    for i in range(1, 51)
]
collection.upsert_data(test_data)

# Create an index
collection.create_index("test_index", {
    "IndexName": "test_index",
    "VectorIndex": {"IndexType": "flat", "Distance": "ip"},
    "ScalarIndex": ["category"]
})

# Run a vector search
query_vector = [random.random() for _ in range(128)]
result = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    limit=10
)

print("=== Top 10 Similar Documents ===")
for i, item in enumerate(result.data, 1):
    print(f"{i}. ID: {item.id}, Score: {item.score:.4f}")
```

#### 4.2 Vector Search with a Filter

```python
# Filter on a specific category
result = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    limit=5,
    filters={"op": "must", "field": "category", "conds": ["tech"]},
    output_fields=["text", "category"]
)

print("\n=== Tech Category Results ===")
for item in result.data:
    print(f"ID: {item.id}, Category: {item.fields['category']}, "
          f"Text: {item.fields['text']}, Score: {item.score:.4f}")
```

#### 4.3 Range-Filtered Search

```python
# Add data with priorities
priority_data = [
    {"id": i, "vector": [random.random() for _ in range(128)],
     "text": f"Priority doc {i}", "priority": i}
    for i in range(1, 21)
]
collection.upsert_data(priority_data)

# Search for documents with a priority between 5 and 15
result = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    limit=10,
    filters={"op": "range", "field": "priority", "gte": 5, "lte": 15},
    output_fields=["text", "priority"]
)

print("\n=== Priority Range [5, 15] Results ===")
for item in result.data:
    print(f"ID: {item.id}, Priority: {item.fields['priority']}, "
          f"Score: {item.score:.4f}")
```

#### 4.4 Paginated Search

```python
# First page (first 10 results)
page1 = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    limit=10,
    offset=0,
    output_fields=["text"]
)

print("\n=== Page 1 (offset=0, limit=10) ===")
for item in page1.data:
    print(f"ID: {item.id}, Text: {item.fields['text']}")

# Second page (results 10-20)
page2 = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    limit=10,
    offset=10,
    output_fields=["text"]
)

print("\n=== Page 2 (offset=10, limit=10) ===")
for item in page2.data:
    print(f"ID: {item.id}, Text: {item.fields['text']}")
```

### 5. Other Search Methods

#### 5.1 Search for Similar Documents by ID

```python
# Use the vector of ID=5 to search for similar documents
result = collection.search_by_id(
    index_name="test_index",
    id=5,
    limit=5,
    output_fields=["text"]
)

print("\n=== Similar to Document ID=5 ===")
for item in result.data:
    print(f"ID: {item.id}, Text: {item.fields['text']}, Score: {item.score:.4f}")
```

#### 5.2 Random Search

```python
# Fetch 10 random documents
result = collection.search_by_random(
    index_name="test_index",
    limit=10,
    output_fields=["text", "category"]
)

print("\n=== Random 10 Documents ===")
for item in result.data:
    print(f"ID: {item.id}, Category: {item.fields.get('category')}, "
          f"Text: {item.fields['text']}")

# Random search with a filter
result = collection.search_by_random(
    index_name="test_index",
    limit=5,
    filters={"op": "must", "field": "category", "conds": ["science"]},
    output_fields=["text"]
)

print("\n=== Random 5 Science Documents ===")
for item in result.data:
    print(f"ID: {item.id}, Text: {item.fields['text']}")
```

#### 5.3 Search Sorted by a Scalar Field

```python
# Sort by priority in descending order
result = collection.search_by_scalar(
    index_name="test_index",
    field="priority",
    order="desc",
    limit=5,
    output_fields=["text", "priority"]
)

print("\n=== Top 5 by Priority (Descending) ===")
for item in result.data:
    print(f"ID: {item.id}, Priority: {item.fields['priority']}, "
          f"Score: {item.score}")

# Sort by priority in ascending order, with a filter
result = collection.search_by_scalar(
    index_name="test_index",
    field="priority",
    order="asc",
    limit=5,
    filters={"op": "range", "field": "priority", "gte": 5},
    output_fields=["text", "priority"]
)

print("\n=== Top 5 by Priority (Ascending, priority >= 5) ===")
for item in result.data:
    print(f"ID: {item.id}, Priority: {item.fields['priority']}, "
          f"Score: {item.score}")
```

### 6. Data Aggregation Analysis

#### 6.1 Total Count

```python
# Get the total number of documents in the index
agg_result = collection.aggregate_data(
    index_name="test_index",
    op="count"
)

print(f"\n=== Total Document Count ===")
print(f"Total: {agg_result.total_count}")
```

#### 6.2 Grouped Count

```python
# Count grouped by category
agg_result = collection.aggregate_data(
    index_name="test_index",
    op="count",
    field="category"
)

print("\n=== Count by Category ===")
for group in agg_result.groups:
    print(f"{group['value']}: {group['count']}")
```

#### 6.3 Aggregation with a Filter

```python
# Count documents with priority >= 10, grouped by category
agg_result = collection.aggregate_data(
    index_name="test_index",
    op="count",
    field="category",
    filters={"op": "range", "field": "priority", "gte": 10}
)

print("\n=== Count by Category (priority >= 10) ===")
for group in agg_result.groups:
    print(f"{group['value']}: {group['count']}")
```

#### 6.4 Filtering After Aggregation

```python
# Count the documents in each category, returning only categories with a count >= 5
agg_result = collection.aggregate_data(
    index_name="test_index",
    op="count",
    field="category",
    cond={"gt": 5}
)

print("\n=== Categories with Count > 5 ===")
for group in agg_result.groups:
    print(f"{group['value']}: {group['count']}")
```

### 7. Advanced Features

#### 7.1 Automatic ID Generation

```python
# A collection without a primary key (uses an auto-generated AUTO_ID)
auto_id_meta = {
    "CollectionName": "auto_id_collection",
    "Fields": [
        {"FieldName": "content", "FieldType": "text"},
        {"FieldName": "embedding", "FieldType": "vector", "Dim": 64},
    ]
}

auto_collection = get_or_create_local_collection(meta_data=auto_id_meta)

# Insert data (no ID needed)
data = [
    {"content": "Document A", "embedding": [random.random() for _ in range(64)]},
    {"content": "Document B", "embedding": [random.random() for _ in range(64)]},
    {"content": "Document C", "embedding": [random.random() for _ in range(64)]}
]

result = auto_collection.upsert_data(data)
auto_ids = result.ids
print(f"Auto-generated IDs: {auto_ids}")

# Fetch data using the auto-generated IDs
fetch_result = auto_collection.fetch_data(auto_ids[:2])
print(f"\nFetched {len(fetch_result.items)} items using auto-generated IDs")
for item in fetch_result.items:
    print(f"  Content: {item.fields['content']}")

auto_collection.close()
```

#### 7.2 Vector Normalization

```python
import math

# Create a collection with vector normalization
normalized_meta = {
    "CollectionName": "normalized_vectors",
    "Fields": [
        {"FieldName": "id", "FieldType": "int64", "IsPrimaryKey": True},
        {"FieldName": "vector", "FieldType": "vector", "Dim": 128},
    ],
    "VectorIndex": {
        "NormalizeVector": True  # Enable vector normalization
    }
}

norm_collection = get_or_create_local_collection(meta_data=normalized_meta)

# Insert non-normalized vectors (the system normalizes them automatically)
raw_vector = [i * 0.1 for i in range(128)]
norm_collection.upsert_data([{"id": 1, "vector": raw_vector}])

# Create an index
norm_collection.create_index("norm_index", {
    "IndexName": "norm_index",
    "VectorIndex": {"IndexType": "flat", "Distance": "ip"}
})

# Query vectors are also normalized automatically at search time
query = [i * 0.05 for i in range(128)]
result = norm_collection.search_by_vector(
    index_name="norm_index",
    dense_vector=query,
    limit=1
)

print("Vector normalization enabled")
print(f"Search result score: {result.data[0].score:.4f}")

norm_collection.close()
```

## Filter Conditions in Detail

### Supported Operators

#### 1. `must` - Value Must Be in the List

```python
# Single value
filters = {"op": "must", "field": "category", "conds": ["tech"]}

# Multiple values (OR relationship)
filters = {"op": "must", "field": "status", "conds": ["active", "pending", "review"]}
```

#### 2. `range` - Range Query

```python
# Greater than or equal to
filters = {"op": "range", "field": "score", "gte": 0.5}

# Less than or equal to
filters = {"op": "range", "field": "priority", "lte": 10}

# Range (closed interval)
filters = {"op": "range", "field": "age", "gte": 18, "lte": 65}

# Greater than
filters = {"op": "range", "field": "price", "gt": 100}

# Less than
filters = {"op": "range", "field": "discount", "lt": 0.5}
```

#### 3. `time_range` - Time Range Query (date_time)

`date_time` fields use the `datetime.isoformat()` format, for example `2026-02-06T12:34:56.123456`.
Times without a time zone are parsed in the **local time zone**.

```python
# Greater than or equal to (ISO time string)
filters = {
    "op": "time_range",
    "field": "created_at",
    "gte": "2026-02-01T00:00:00"
}

# Time range (closed interval)
filters = {
    "op": "time_range",
    "field": "created_at",
    "gte": "2026-02-01T00:00:00",
    "lte": "2026-02-07T23:59:59"
}
```

#### 4. `geo_range` - Geographic Range Query (geo_point)

`geo_point` fields are written in the format `"longitude,latitude"`, where:
- `longitude` ∈ (-180, 180)
- `latitude` ∈ (-90, 90)

`radius` supports the units `m` and `km`.

```python
filters = {
    "op": "geo_range",
    "field": "f_geo_point",
    "center": "116.412138,39.914912",
    "radius": "10km"
}
```

### Complex Filter Examples

```python
# Example 1: Find high-priority documents in a specific category
result = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    filters={
        "op": "must",
        "field": "category",
        "conds": ["tech", "science"]
    },
    limit=10
)

# Example 2: Find documents within a specific score range
result = collection.search_by_vector(
    index_name="test_index",
    dense_vector=query_vector,
    filters={
        "op": "range",
        "field": "score",
        "gte": 0.7,
        "lte": 0.95
    },
    limit=10
)
```

## Best Practices

### 1. Choose the Right Storage Mode

- **In-memory mode**: Suited to temporary data, test environments, and performance-sensitive scenarios
- **Persistent mode**: Suited to production environments and data that must be kept durably

### 2. Index Design

- Create scalar indexes on frequently filtered fields
- Choose a distance metric that fits the vector type (IP or L2)
- Use IP distance with normalized vectors

### 3. Performance Optimization

- Use batch operations to reduce I/O round trips
- Set limit and offset sensibly for pagination
- Avoid frequent delete_all operations
- For large datasets, use filters to narrow the search scope

### 4. Resource Management

- The Adapter or Project that owns a Collection must call `collection.close()` explicitly to release its resources; the close must complete before the same path is reopened. Object destruction does not close the collection.
- Set TTLs sensibly so that expired data is cleaned up automatically
- Monitor index size and memory usage regularly

## API Reference

### Collection Methods

| Method | Description | Returns |
|------|------|--------|
| `create_index(name, meta)` | Create an index | Index |
| `drop_index(name)` | Drop an index | None |
| `list_indexes()` | List all indexes | List[str] |
| `get_index_meta_data(name)` | Get index metadata | Dict |
| `update_index(name, scalar_index, description)` | Update an index | None |
| `upsert_data(data_list, ttl)` | Insert/update data | UpsertResult |
| `fetch_data(primary_keys)` | Fetch data | FetchResult |
| `delete_data(primary_keys)` | Delete data | None |
| `delete_all_data()` | Delete all data | None |
| `search_by_vector(...)` | Vector search | SearchResult |
| `search_by_id(...)` | ID search | SearchResult |
| `search_by_random(...)` | Random search | SearchResult |
| `search_by_scalar(...)` | Scalar-sorted search | SearchResult |
| `search_by_keywords(...)` | Keyword search | SearchResult |
| `search_by_multimodal(...)` | Multimodal search | SearchResult |
| `aggregate_data(...)` | Data aggregation | AggregateResult |
| `get_meta_data()` | Get collection metadata | Dict |
| `update(fields)` | Update collection fields | None |
| `close()` | Close the collection | None |
| `drop()` | Drop the collection | None |

## Contributing

Issues and Pull Requests are welcome!

## License

This project is released under the license of the VibeKing project.
