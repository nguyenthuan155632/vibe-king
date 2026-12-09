# Code Parsing Design (Code Parser)

VibeKing parses and understands whole code repositories through the **Code Parser** module. Unlike ordinary documents, which are broken into pieces, code is parsed with a whole-repository mapping strategy based on the directory structure, so that the full context of the code project is preserved.

## Overview

| Feature | Strategy | Description |
|------|------|------|
| **Parsing granularity** | File level | No chunking; each file is kept intact |
| **Directory mapping** | 1:1 mapping | The local directory structure maps directly to Viking URI paths |
| **Processing mode** | Asynchronous | The Parser moves the files, the SemanticProcessor does the understanding |
| **Metadata** | Extracted automatically | Extracts basic information such as language, dependencies, and symbol definitions |

## Core Design Considerations

A code repository is a special type of resource with the following notable characteristics, which directly shape the technical design:

1.  **Moderate file size**: most code files (KB scale) fit within the context window of a large model (<10k tokens), so they do not need to be physically split the way long documents do.
2.  **Structure is semantics**: the directory structure of the code itself carries important architectural information such as module boundaries and layered dependencies, and must be preserved strictly.
3.  **Frequent iteration**: code changes often, so the system needs to support incremental updates and avoid re-indexing files that have not changed.
4.  **Rich metadata**: comments, docstrings, import statements, and similar elements in the code carry dense semantic information.

## Context Mapping

Code repositories are mapped onto VibeKing's standard layered description system.

### 1. Viking URI Mapping

Suppose the user imports the `VibeKing` repository:

```python
client.add_resource(
    "https://git.vibeking.invalid/vibe-king",
    to="viking://resources/github/example-org/example-repo"
)
```

The system generates the following normalized directory tree, which fully reflects deeply nested file paths:

```text
viking://resources/github/example-org/example-repo/
├── .abstract.md        # L0: project-level abstract
├── .overview.md        # L1: project-level overview
├── docs/
│   ├── .abstract.md
│   ├── .overview.md
│   ├── zh/...
│   └── en/...
├── src/
│   ├── .abstract.md
│   ├── .overview.md
│   └── index/          # Deep directory structure
│       ├── .abstract.md
│       ├── .overview.md
│       └── index/      # Deeper submodule
│           ├── .abstract.md
│           ├── .overview.md
│           ├── index_engine.cpp    # L2: actual code file (C++)
│           └── ...
└── vibeking/
    ├── .abstract.md
    ├── .overview.md
    └── ...
```

In this directory tree, every directory level has an `.abstract.md` file and an `.overview.md` file:
*   `.abstract.md`: the abstract of the directory, describing what the directory does and its role in the project.
*   `.overview.md`: the overview of the directory, describing its file structure, the location of key entities, and so on.

### 2. Semantic Levels (Context Layers)

*   **L0 (Abstract)**: a short functional description of the directory, used for fast retrieval.
*   **L1 (Overview)**: a detailed overview of the directory, including a file structure analysis and an index of key classes/functions.
*   **L2 (Detail)**: the original content of the code file. Code files are **not split**; the full content is stored as is.

## Data Processing Principles

1. This design applies to code repositories in any programming language. It should not special-case the differences of any particular language; the strategy needs to be generic enough.
2. For documents in a code repository, apart from images, do not let the large model process content in modalities other than text, such as video or audio.
   - **Note**: plain-text document files such as ".md", ".txt", and ".rst" **are processed**, because they count as "text content"
   - **Excluded**: non-text formats such as video (.mp4, .mov, .avi, etc.) and audio (.mp3, .wav, .m4a, etc.) **are not processed**
3. Hidden files in the repository can be ignored, such as the contents of the .git folder and of __pycache__ folders; `.gitignore` rules are also followed.
4. Symbolic links in the repository should be ignored and their target paths recorded, rather than resolving the links directly.
5. Subdirectories in the repository should be processed recursively, so that every directory containing code is mapped correctly to a Viking URI path.

## Technical Implementation

### 1. Repository Detection and Fetching

`URLTypeDetector` is extended to recognize code repositories:

*   **Detection logic**: check whether the URL is a top-level GitHub/GitLab repository address (such as `https://github.com/org/repo` or `*.git`).
*   **Fetch strategy**:
    *   **Git Clone**: prefer a shallow clone with `git clone --depth 1`, which is the fastest.
    *   **Zip Download**: as a fallback, download `main.zip` or `master.zip`.
*   **Filtering**: built-in filter rules automatically ignore non-code resources such as `.git`, `.idea`, `__pycache__`, and `node_modules`.

### 2. Parsing Flow (CodeRepositoryParser)

The parser follows the V5.0 asynchronous processing architecture:

1.  **Physical transfer (Parser Phase)**:
    *   Upload the fetched repository (after filtering) in full to the `viking://temp/{uuid}/` temporary directory.
    *   **No** LLM calls are made in this phase, so that the `add_resource` API can return quickly.
    *   Only basic static analysis is performed (such as file type detection).

2.  **Asynchronous understanding (Semantic Phase)**:
    *   `TreeBuilder` moves the temporary directory to its final path (such as `viking://resources/...`).
    *   The system automatically generates a `SemanticMsg` and pushes it to the `SemanticQueue`.
    *   The background `SemanticProcessor` consumes the message, walks the directory tree, and asynchronously generates `.abstract.md` and `.overview.md` for each directory level.

### 3. Usage Example

```python
# Import a code repository
client.add_resource(
    "https://git.vibeking.invalid/vibe-king",
    to="viking://resources/github/example-org/example-repo",
    reason="Import the VibeKing source code as a reference"
)

# Search the code logic
results = client.find(
    "What is the relationship between VibeKing and VikingDB?",
    target_uri="viking://resources/github/example-org/example-repo/VibeKing/docs/en/"
)
```

> Since performance is currently poor, you can test with a smaller repository: https://github.com/msgpack/msgpack-python

## Implementation Details

### File Filtering Rules

The code parser implements the following filtering rules:

1. **Hidden directories ignored**: non-code directories such as `.git`, `.idea`, `__pycache__`, and `node_modules` are ignored automatically
2. **Binary files ignored**: compiled files such as `.pyc`, `.so`, `.dll`, `.exe`, and `.bin` are skipped
3. **Media files ignored**: non-text content such as video (.mp4, .mov, .avi, etc.) and audio (.mp3, .wav, .m4a, etc.) is not processed
4. **Document files processed**: plain-text document files such as `.md`, `.txt`, and `.rst` **are processed**, because they count as "text content"
5. **Symbolic link handling**: symbolic links are detected and skipped; the target path is recorded but the content is not parsed
6. **File size limit**: files larger than 10MB and zero-byte files are skipped

### Test Verification

`tests/parse/test_code_local_artifact.py` verifies the repository import artifacts, file filtering, and cleanup after a write failure.

### Optimization TODO
- Support using a lighter model for file summaries to speed up processing
- Design a tracking mechanism for long-running tasks to help observe which tasks in the queue belong to what, and provide statistics on task processing
- Support incremental parsing that only parses new or changed files, to avoid re-parsing files that have already been processed
- Substantially improve end-to-end processing performance!

## Related Documentation

*   [Context Types](docs/en/concepts/context-types.md)
*   [Viking URI](docs/en/concepts/viking-uri.md)
*   [Context Layers](docs/en/concepts/context-layers.md)
