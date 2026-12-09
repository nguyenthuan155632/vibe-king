# VikingDB FastAPI Server

The refactored VikingDB Collection Server, using FastAPI in place of Flask.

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
- `VIKINGDB_PERSIST_PATH`: Data persistence path, defaults to `./vikingdb_data/`
  - Set to an empty string to use volatile mode (in-memory)
  - Set to a path to use persistent mode

Example:
```bash
export VIKINGDB_PERSIST_PATH="./my_data_path/"
python server_fastapi.py
```

## API Documentation

FastAPI generates interactive API documentation automatically:

- **Swagger UI**: http://localhost:5000/docs
- **ReDoc**: http://localhost:5000/redoc

## API Endpoints

### Collection APIs
- `POST /CreateVikingdbCollection` - Create a Collection
- `POST /UpdateVikingdbCollection` - Update a Collection
- `GET /GetVikingdbCollection` - Get Collection information
- `GET /ListVikingdbCollection` - List all Collections
- `POST /DeleteVikingdbCollection` - Delete a Collection

### Data APIs
- `POST /api/vikingdb/data/upsert` - Write/update data
- `GET /api/vikingdb/data/fetch_in_collection` - Fetch data
- `POST /api/vikingdb/data/delete` - Delete data

### Index APIs
- `POST /CreateVikingdbIndex` - Create an index
- `POST /UpdateVikingdbIndex` - Update an index
- `GET /GetVikingdbIndex` - Get index information
- `GET /ListVikingdbIndex` - List all indexes
- `POST /DeleteVikingdbIndex` - Delete an index

### Search APIs
- `POST /api/vikingdb/data/search/vector` - Vector search
- `POST /api/vikingdb/data/search/id` - Search by ID
- `POST /api/vikingdb/data/search/multi_modal` - Multimodal search
- `POST /api/vikingdb/data/search/scalar` - Scalar field search
- `POST /api/vikingdb/data/search/random` - Random search
- `POST /api/vikingdb/data/search/keywords` - Keyword search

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
curl -X POST "http://localhost:5000/CreateVikingdbCollection" \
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
    "http://localhost:5000/CreateVikingdbCollection",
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
