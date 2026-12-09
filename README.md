# vibe-king

A local context database for AI agents. It keeps knowledge, memory and skills in
one virtual filesystem under `vibe://`, with summaries and semantic search (RAG).

The code is Python, Rust, C++ and TypeScript. The Python package is `vibeking`.

## What is inside

| Path | What it is |
|---|---|
| `vibeking/` | Core server: filesystem, memory, skills, sessions, parsing, retrieval, storage |
| `vibeking_cli/` | Python start-up code for `vibeking-server` and the `ov` wrapper |
| `vibeking_sdk/` | Python HTTP client used by the server and tests |
| `crates/ov_cli` | The `ov` command line tool (Rust) |
| `crates/ragfs`, `crates/ragfs-python` | Content storage filesystem (Rust) and its Python binding |
| `src/`, `third_party/` | Vector index engine (C++) |
| `web-studio/` | Browser UI to look at files and memories |
| `examples/agent-hook-plugin/` | Hook plugin for Claude Code and Cursor |
| `agent-plugins/` | Skills + MCP proxy package (works in Cursor and other MCP clients) |
| `tests/` | Tests for the core |

## What is not included

- No chat bot and no LLM gateway.
- Agent plugins only for Claude Code and Cursor.
- No shell scripts, Docker, Helm or CI files.

Links to `*.vibeking.invalid` are placeholders and do not resolve.

## Build

Needs Python 3.10+, uv, Rust 1.91.1+, CMake 3.15+, a C++ compiler, and Node.js
(only for Web Studio).

```bash
uv venv .venv
uv pip install --python .venv/bin/python -e .
```

Set `OV_SKIP_STUDIO_BUILD=1` to skip the Web Studio build.

## Run

One process, on this machine only. Data goes to SQLite and local files under
`~/.vibeking`. No Docker, Redis, Postgres or MySQL is needed.

```bash
.venv/bin/vibeking-server init   # choose the embedding model and VLM
.venv/bin/vibeking-server        # serves http://127.0.0.1:1933
.venv/bin/ov status
```

## Use it from Claude Code or Cursor

The hook plugin is in `examples/agent-hook-plugin/`. It recalls context before a
prompt and saves each turn as memory. See its `README.md`, and
`hosts/claude-code/` and `hosts/cursor/` for the per-client files.

## Add a project

[docs/add-a-project.md](docs/add-a-project.md) walks through importing a code
repository, watching progress and cost, connecting Claude Code or Cursor, and
making imports faster.

## Things to know

- Adding a Git repository or a web page as a resource runs `git` or fetches the
  URL from the server process.
- The server calls your model provider for embeddings and summaries.

## License

AGPL-3.0. See `LICENSE` and `LICENSING.md`.
