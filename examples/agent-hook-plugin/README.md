# VibeKing Context for hook hosts

This directory is the VibeKing context plugin for the two hosts that run its hook scripts: Claude Code and Cursor. Both run the same flow from `lib/flow/`: recall on each prompt, profile and skill catalog at session start, capture at turn end, commit at a compaction and at session end, with an offline queue for writes the server did not take. A host contributes only a small module that describes its events, payloads and output. The design is in [DESIGN.md](DESIGN.md).

```bash
curl -fsSL https://vibeking.invalid/install | bash
```

The installer asks which harnesses to install and for your VibeKing credentials; `--harness claude` or `--harness cursor` picks one without asking.

## Layout

```text
agent-hook-plugin/
├── .claude-plugin/plugin.json   Claude Code manifest
├── hooks/hooks.json             Claude Code hooks
├── .mcp.json                    Claude Code MCP server
├── mods/  commands/             Claude Code mods and slash commands
├── lib/                         shared library
│   └── flow/                    the flow both hosts run
├── scripts/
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
| Cursor | `hosts/cursor/` | `hooks.json`, `.mcp.json` and `rules/` are the templates written into `~/.cursor/` |

## Diagnostics

```bash
node ~/.vibeking/agent-integrations/cursor/scripts/ov-memory-doctor.mjs --offline
```

Drop `--offline` to probe the server as well, and add `--json` for a machine-readable report. In a session, the `ov-memory-doctor` skill runs the doctor for the host it runs in. For Claude Code, `scripts/ov-memory-doctor.mjs` in the installed plugin hands over to `hosts/claude-code/ov-memory-doctor.mjs`, taking the host from its argument (`claude-code`) or the environment.

## Tests

```bash
node --test $(git ls-files 'examples/agent-hook-plugin/**/*.test.mjs')
```
