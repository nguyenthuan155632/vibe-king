# VibeKing Context for hook hosts

This directory is the VibeKing context plugin for the two hosts that run its hook scripts: Claude Code and Cursor. Both run the same flow from `lib/flow/`: recall on each prompt, profile and skill catalog at session start, capture at turn end, commit at a compaction and at session end, with an offline queue for writes the server did not take. A host contributes only a small module that describes its events, payloads and output. The design is in [DESIGN.md](DESIGN.md).

## Install

Everything is local: the plugin runs from a checkout of this repository against a VibeKing server on your machine (`http://127.0.0.1:1933` by default). Nothing is downloaded. Both hosts need Node.js 18+ on `PATH`.

Name the server once, for both hosts, in `~/.vibeking/ovcli.conf`; until this file (or `VIBEKING_URL`) exists the hooks do nothing:

```bash
mkdir -p ~/.vibeking
[ -f ~/.vibeking/ovcli.conf ] || echo '{"url": "http://127.0.0.1:1933"}' > ~/.vibeking/ovcli.conf
chmod 600 ~/.vibeking/ovcli.conf
```

Add `"api_key"` when the server asks for one.

### Claude Code

From the repository root:

```bash
claude plugin marketplace add "$(pwd)/examples/agent-hook-plugin"
claude plugin install vibeking-memory@vibeking
```

For one session without installing: `claude --plugin-dir "$(pwd)/examples/agent-hook-plugin"`. Updating, the statusline and the rest are in the [Claude Code README](hosts/claude-code/README.md).

### Cursor

Cursor has no plugin loader for this directory, so `scripts/install.mjs` puts the files in place (macOS and Linux; plain Node, no dependencies):

```bash
node examples/agent-hook-plugin/scripts/install.mjs --dry-run   # list what would change
node examples/agent-hook-plugin/scripts/install.mjs             # install, then restart Cursor
```

It writes only under `~/.cursor` and `~/.vibeking/agent-integrations/cursor`:

| Path | What |
|------|------|
| `~/.vibeking/agent-integrations/cursor/` | A copy of the runtime (`lib/`, `scripts/`, `servers/`, `hosts/cursor/`) and `integration.json` |
| `~/.cursor/hooks.json` | The hooks of `hosts/cursor/hooks.json`, pointed at that copy and added beside your own |
| `~/.cursor/mcp.json` | The `vibeking` MCP server; other servers are kept, and so is a `vibeking` server it did not write |
| `~/.cursor/rules/vibeking-memory.mdc` | The rule |
| `~/.cursor/skills/<skill>/` | The five skills; a same-named directory it did not write is kept |

A `hooks.json` or `mcp.json` it changes is first copied to `<file>.bak`, and one that is not valid JSON stops the install before anything is written. Running it again is safe and is how you update after pulling new commits. `--uninstall` removes what it wrote and leaves the rest.

## Layout

```text
agent-hook-plugin/
├── .claude-plugin/              Claude Code manifest and local marketplace
├── hooks/hooks.json             Claude Code hooks
├── .mcp.json                    Claude Code MCP server
├── mods/  commands/             Claude Code mods and slash commands
├── lib/                         shared library
│   └── flow/                    the flow both hosts run
├── scripts/
│   ├── install.mjs              local install for Cursor
│   ├── hook.mjs                 hook entry: hook.mjs <event> <host>
│   ├── uri-guard.mjs            vibe:// guard: uri-guard.mjs <host>
│   ├── statusline.mjs           Claude Code statusline
│   └── ov-memory-doctor.mjs     doctor
├── servers/mcp-proxy.mjs        MCP proxy
├── skills/                      the skills
└── hosts/<host>/                host.mjs, decode.mjs, registration files, fixtures/
```

## Hosts

| Host | Directory | Notes |
|------|-----------|-------|
| Claude Code | `hosts/claude-code/` | [README](hosts/claude-code/README.md); loaded as a plugin from the files at this directory's root |
| Cursor | `hosts/cursor/` | `hooks.json`, `.mcp.json` and `rules/` are the templates `scripts/install.mjs` writes into `~/.cursor/` |

## Diagnostics

```bash
node ~/.vibeking/agent-integrations/cursor/scripts/ov-memory-doctor.mjs --offline          # Cursor
node examples/agent-hook-plugin/scripts/ov-memory-doctor.mjs claude-code --offline          # Claude Code
```

Drop `--offline` to probe the server as well, and add `--json` for a machine-readable report. In a session, the `ov-memory-doctor` skill runs the doctor for the host it runs in. For Claude Code, `scripts/ov-memory-doctor.mjs` hands over to `hosts/claude-code/ov-memory-doctor.mjs`, taking the host from its argument (`claude-code`) or the environment.

## Tests

```bash
node --test $(git ls-files 'examples/agent-hook-plugin/**/*.test.mjs')
```
