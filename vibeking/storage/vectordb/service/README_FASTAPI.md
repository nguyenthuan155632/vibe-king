# VectorDB FastAPI Server

The refactored VectorDB Collection Server, using FastAPI in place of Flask.

## Files

- **app_models.py**: Pydantic data model definitions (replaces Flask-RESTful's reqparse)
- **api_fastapi.py**: FastAPI routes and API endpoints (replaces Flask-RESTful's Resource classes)
- **server_fastapi.py**: Main FastAPI server file (replaces the Flask application)

## Install Dependencies

```bash
pip install fastapi uvicorn pydantic
```

## Run the Service

### Option 1: Run Directly
```bash
cd vibeking/storage/vectordb/service
python server_fastapi.py
```

### Option 2: Run with uvicorn
```bash
cd vibeking/storage/vectordb/service
uvicorn server_fastapi:app --host 0.0.0.0 --port 5000 --reload
```

## Configuration

### Environment Variables
- `VECTORDB_PERSIST_PATH`: Data persistence path, defaults to `./vectordb_data/`
  - Set to an empty string to use volatile mode (in-memory)
  - Set to a path to use persistent mode

Example:
```bash
export VECTORDB_PERSIST_PATH="./my_data_path/"
python server_fastapi.py
```

## API Documentation

FastAPI generates interactive API documentation automatically:

- **Swagger UI**: http://localhost:5000/docs
- **ReDoc**: http://localhost:5000/redoc

## API Endpoints

### Collection APIs
- `POST /CreateVectordbCollection` - Create a Collection
- `POST /UpdateVectordbCollection` - Update a Collection
- `GET /GetVectordbCollection` - Get Collection information
- `GET /ListVectordbCollection` - List all Collections
- `POST /DeleteVectordbCollection` - Delete a Collection

### Data APIs
- `POST /api/vectordb/data/upsert` - Write/update data
- `GET /api/vectordb/data/fetch_in_collection` - Fetch data
- `POST /api/vectordb/data/delete` - Delete data

### Index APIs
- `POST /CreateVectordbIndex` - Create an index
- `POST /UpdateVectordbIndex` - Update an index
- `GET /GetVectordbIndex` - Get index information
- `GET /ListVectordbIndex` - List all indexes
- `POST /DeleteVectordbIndex` - Delete an index

### Search APIs
- `POST /api/vectordb/data/search/vector` - Vector search
- `POST /api/vectordb/data/search/id` - Search by ID
- `POST /api/vectordb/data/search/multi_modal` - Multimodal search
- `POST /api/vectordb/data/search/scalar` - Scalar field search
- `POST /api/vectordb/data/search/random` - Random search
- `POST /api/vectordb/data/search/keywords` - Keyword search

### Health Checks
- `GET /` - Root endpoint
- `GET /health` - Health check endpoint

## Key Improvements

### 1. Modern Framework
- Uses FastAPI in place of Flask, with better performance
- Supports asynchronous operations
- Generates OpenAPI documentation automatically

### 2. Type Safety
- Uses Pydantic models for request validation
- Automatic type checking and data validation
- Better IDE support

### 3. Better Developer Experience
- Automatic interactive API documentation (Swagger UI)
- Automatic validation of requests and responses
- Clearer error messages

### 4. Performance Gains
- FastAPI is built on Starlette and Pydantic and outperforms Flask
- Supports asynchronous processing
- More efficient request handling

## Compatibility with the Original Flask Version

The API endpoint paths and request/response formats are fully compatible with the original Flask version, so you can switch over seamlessly.

## Testing

Test with curl:

```bash
# Create a Collection
curl -X POST "http://localhost:5000/CreateVectordbCollection" \
  -H "Content-Type: application/json" \
  -d '{
    "CollectionName": "test_collection",
    "ProjectName": "default",
    "Description": "Test collection",
    "Fields": "[{\"FieldName\":\"id\",\"FieldType\":\"int64\",\"IsPrimaryKey\":true},{\"FieldName\":\"text\",\"FieldType\":\"string\"}]"
  }'

# Check health status
curl "http://localhost:5000/health"
```

With Python requests:

```python
import requests
import json

# Create a Collection
response = requests.post(
    "http://localhost:5000/CreateVectordbCollection",
    json={
        "CollectionName": "test_collection",
        "ProjectName": "default",
        "Description": "Test collection",
        "Fields": json.dumps([
            {
                "FieldName": "id",
                "FieldType": "int64",
                "IsPrimaryKey": True
            },
            {
                "FieldName": "text",
                "FieldType": "string"
            }
        ])
    }
)
print(response.json())
```
