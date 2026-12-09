# VibeKing Eval Module

The evaluation module of VibeKing, providing multi-dimensional evaluation of RAG systems.

## Purpose

The Eval module supports comprehensive evaluation of RAG systems:

- **Retrieval quality**: precision, recall, relevance
- **Generation quality**: faithfulness, answer relevance
- **Performance**: retrieval speed, end-to-end latency
- **Framework integration**: supports mainstream evaluation tools such as RAGAS
- **Storage layer evaluation**: record and replay IO operations to compare the performance of different storage backends

## Module Design

```
vibeking/eval/
├── ragas/           # RAGAS framework integration (contains all evaluation code)
│   ├── __init__.py  # Exports the RAGAS evaluator and core types
│   ├── base.py      # Evaluator base class: BaseEvaluator
│   ├── types.py     # Data types: EvalSample, EvalDataset, EvalResult
│   ├── generator.py # Dataset generator
│   ├── pipeline.py  # RAG query pipeline
│   ├── playback.py  # Playback runner
│   ├── record_analysis.py  # Record analyzer
│   ├── rag_eval.py  # CLI evaluation tool
│   ├── play_recorder.py # Playback CLI tool
│   └── analyze_records.py # Record analysis CLI tool
├── recorder/        # IO recorder module
│   ├── __init__.py  # IORecorder
│   ├── wrapper.py   # Storage layer wrapper
│   ├── async_writer.py # Async writer
│   ├── recording_client.py # AGFS client wrapper
│   └── playback.py  # Backward-compatible playback module
└── datasets/        # Example datasets
```

### Core Types

```python
# Evaluation sample
EvalSample(
    query="question",
    context=["retrieved context"],
    response="generated answer",
    ground_truth="reference answer"
)

# Evaluation dataset
EvalDataset(name="dataset", samples=[...])

# Evaluation result
EvalResult(sample=..., scores={"faithfulness": 0.85})
```

### Evaluator Interface

```python
class BaseEvaluator(ABC):
    async def evaluate_sample(self, sample: EvalSample) -> EvalResult
    async def evaluate_dataset(self, dataset: EvalDataset) -> SummaryResult
```

## Installation

```bash
# Basic installation
uv pip install -e . --force-reinstall

# RAGAS evaluation support
pip install ragas datasets
```

## Usage Examples

### Example 1: RAGAS Evaluation

```python
import asyncio
from vibeking.eval import EvalSample, EvalDataset, RagasEvaluator

async def main():
    # Prepare the evaluation data
    samples = [
        EvalSample(
            query="What is VibeKing?",
            context=["VibeKing is a context database..."],
            response="VibeKing is a database for AI Agents",
            ground_truth="VibeKing is an open-source context database"
        ),
    ]
    dataset = EvalDataset(name="eval", samples=samples)
    
    # Run the evaluation (performance parameters are configurable)
    evaluator = RagasEvaluator(
        max_workers=8,      # Concurrency
        batch_size=5,       # Batch size
        timeout=120,        # Timeout (seconds)
        max_retries=2,      # Maximum number of retries
    )
    summary = await evaluator.evaluate_dataset(dataset)
    
    # Print the results
    for metric, score in summary.mean_scores.items():
        print(f"{metric}: {score:.2f}")

asyncio.run(main())
```

### Example 2: Evaluation with the CLI Tool

```bash
# Basic evaluation
# --docs_dir loads the given path into VibeKing before the evaluation
python -m vibeking.eval.ragas.rag_eval \
    --docs_dir ./docs \
    --question_file ./questions.jsonl \
    --config ./ov.conf \
    --output ./results.json

# Evaluate directly without loading a document set
# Enable RAGAS metrics
python -m vibeking.eval.ragas.rag_eval \
    --question_file ./questions.jsonl \
    --ragas \
    --output ./results.json

# Enable IO recording (for storage layer evaluation)
python -m vibeking.eval.ragas.rag_eval \
    --docs_dir ./docs \
    --question_file ./questions.jsonl \
    --recorder \
    --output ./results.json
```

### Example 3: Evaluation Based on This Repository

Run from the root of the VibeKing repository:

```bash
# Evaluate document retrieval quality
python -m vibeking.eval.ragas.rag_eval \
    --docs_dir ./docs \
    --docs_dir ./README.md \
    --question_file ./vibeking/eval/datasets/local_doc_example_glm5.jsonl \
    --output ./eval_results.json
```

## Storage Layer Evaluation

### IO Recorder

The IO Recorder records all IO operations (FS, VectorDB) performed during an evaluation, capturing request parameters, responses, durations, and related information.

```python
from vibeking.eval.recorder import init_recorder, get_recorder

# Initialize the recorder
init_recorder(enabled=True)

# Run the evaluation operations...
# Operations are recorded automatically to ./records/io_recorder_YYYYMMDD.jsonl

# Get statistics
recorder = get_recorder()
stats = recorder.get_stats()
print(f"Total operations: {stats['total_count']}")
print(f"FS operations: {stats['fs_count']}")
print(f"VectorDB operations: {stats['vectordb_count']}")
```

### Record Analysis

Record Analysis analyzes the recorded IO operations and provides comprehensive statistics.

```bash
# Analyze all records
python -m vibeking.eval.ragas.analyze_records \
    --record_file ./records/io_recorder_20260214.jsonl

# Analyze FS operations only
python -m vibeking.eval.ragas.analyze_records \
    --record_file ./records/io_recorder_20260223.jsonl \
    --fs

# Analyze VectorDB operations only
python -m vibeking.eval.ragas.analyze_records \
    --record_file ./records/io_recorder_20260214.jsonl \
    --vectordb

# Filter by a specific operation type
python -m vibeking.eval.ragas.analyze_records \
    --record_file ./records/io_recorder_20260214.jsonl \
    --io-type fs \
    --operation read

# Save the results to a file
python -m vibeking.eval.ragas.analyze_records \
    --record_file ./records/io_recorder_20260214.jsonl \
    --output analysis.json
```

### Playback

Playback replays the recorded IO operations to compare the performance of different storage backends.

```bash
# Replay with a remote configuration
python -m vibeking.eval.ragas.play_recorder \
    --record_file ./records/io_recorder_20260223.jsonl \
    --config_file ./.local/s3/ov-local.conf \
    --output ./records/playback_results.json

# Test FS operations only
python -m vibeking.eval.ragas.play_recorder \
    --record_file ./records/io_recorder_20260214.jsonl \
    --config_file ./ov.conf \
    --fs

# Test VectorDB operations only
python -m vibeking.eval.ragas.play_recorder \
    --record_file ./records/io_recorder_20260214.jsonl \
    --config_file ./ov.conf \
    --vectordb

# Filter by a specific operation type
python -m vibeking.eval.ragas.play_recorder \
    --record_file ./records/io_recorder_20260214.jsonl \
    --config_file ./ov.conf \
    --io-type fs \
    --operation read
```

### Storage Layer Evaluation Workflow

1. **Record**: run the evaluation with the `--recorder` flag to record all IO operations
2. **Analyze**: analyze the recorded operations with `analyze_records`
3. **Replay**: replay with a different configuration file to compare performance
4. **Review the results**: compare the duration of each operation to identify performance bottlenecks

```bash
# Step 1: record with local storage
python -m vibeking.eval.ragas.rag_eval \
    --docs_dir ./docs \
    --question_file ./questions.jsonl \
    --recorder \
    --config ./ov-local.conf

# Step 2: analyze the recorded operations
python -m vibeking.eval.ragas.analyze_records \
    --record_file ./records/io_recorder_20260215.jsonl

# Step 3: replay with remote storage
python -m vibeking.eval.ragas.play_recorder \
    --record_file ./records/io_recorder_20260215.jsonl \
    --config_file ./ov.conf

# Step 4: compare
# The output shows the original duration vs the replay duration for each operation
```

## Evaluation Metrics

### RAGAS Metrics

| Category | Metric | Description |
|------|------|------|
| Retrieval quality | context_precision | Context precision |
| | context_recall | Context recall |
| Generation quality | faithfulness | Answer faithfulness |
| | answer_relevance | Answer relevance |

### Performance Metrics

| Metric | Description |
|------|------|
| retrieval_time | Retrieval time |
| total_latency | End-to-end latency |

### Storage Layer Metrics

| Operation | Description |
|----------|------|
| fs.read | File read |
| fs.write | File write |
| fs.ls | Directory listing |
| fs.stat | File metadata |
| fs.tree | Directory tree traversal |
| vectordb.search | Vector search |
| vectordb.upsert | Vector write |
| vectordb.filter | Scalar filtering |

## RAGAS Performance Configuration

RAGAS evaluation supports the following performance parameters:

| Parameter | Default | Environment variable | Description |
|------|--------|----------|------|
| max_workers | 16 | RAGAS_MAX_WORKERS | Number of concurrent workers |
| batch_size | 10 | RAGAS_BATCH_SIZE | Batch size |
| timeout | 180 | RAGAS_TIMEOUT | Timeout (seconds) |
| max_retries | 3 | RAGAS_MAX_RETRIES | Maximum number of retries |

```bash
# Configure through environment variables
export RAGAS_MAX_WORKERS=8
export RAGAS_BATCH_SIZE=5
export RAGAS_TIMEOUT=120
export RAGAS_MAX_RETRIES=2

python -m vibeking.eval.ragas.rag_eval --docs_dir ./docs --question_file ./questions.jsonl --ragas
```

## Related Files

- CLI tool: [rag_eval.py](./ragas/rag_eval.py)
- RAGAS integration: [ragas/__init__.py](./ragas/__init__.py)
- Evaluator base class: [ragas/base.py](./ragas/base.py)
- Data types: [ragas/types.py](./ragas/types.py)
- Dataset generator: [ragas/generator.py](./ragas/generator.py)
- RAG query pipeline: [ragas/pipeline.py](./ragas/pipeline.py)
- Record analyzer: [ragas/record_analysis.py](./ragas/record_analysis.py)
- Analysis CLI: [ragas/analyze_records.py](./ragas/analyze_records.py)
- Playback runner: [ragas/playback.py](./ragas/playback.py)
- Playback CLI: [ragas/play_recorder.py](./ragas/play_recorder.py)
- IO recorder: [recorder/__init__.py](./recorder/__init__.py)
- Example data: [datasets/local_doc_example_glm5.jsonl](./datasets/local_doc_example_glm5.jsonl)
- Tests: [tests/eval/](../../tests/eval/), [tests/storage/test_recorder.py](../../tests/storage/test_recorder.py)
