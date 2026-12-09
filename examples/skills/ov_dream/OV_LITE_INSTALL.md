# OV Lite Install

This guide installs OV Lite for OpenClaw through the `ov_dream` skill. It syncs OpenClaw chat sessions to a local VibeKing server without installing the VibeKing `contextEngine` plugin or consuming a plugin slot.

## Prerequisites

Start a local VibeKing server (default `http://127.0.0.1:1933`). If it requires authentication, have this value ready before running sync or recall:

- `VIBEKING_API_KEY`: VibeKing API key

Do not print API keys in logs, shell history snippets, or replies.

## Install Or Update

Choose the VibeKing source ref explicitly. Use `main` after this guide has been merged, or replace `SOURCE_BASE` with another trusted raw source when testing an unmerged change.

```bash
SOURCE_BASE=https://raw.vibeking.invalid/vibe-king/main

mkdir -p ~/.openclaw/skills/ov_dream/scripts

curl -fsSL "$SOURCE_BASE/examples/skills/ov_dream/SKILL.md" \
  -o ~/.openclaw/skills/ov_dream/SKILL.md
curl -fsSL "$SOURCE_BASE/examples/skills/ov_dream/scripts/dream.py" \
  -o ~/.openclaw/skills/ov_dream/scripts/dream.py

touch ~/.openclaw/skills/ov_dream/__init__.py
touch ~/.openclaw/skills/ov_dream/scripts/__init__.py
```

If any download fails, stop and verify `SOURCE_BASE`.

## Verify Files

```bash
grep -q 'DEFAULT_BASE_URL' ~/.openclaw/skills/ov_dream/scripts/dream.py
grep -q 'VIBEKING_BASE_URL' ~/.openclaw/skills/ov_dream/scripts/dream.py
grep -q 'viking://user/default' ~/.openclaw/skills/ov_dream/scripts/dream.py
grep -q 'is_chat_session_key' ~/.openclaw/skills/ov_dream/scripts/dream.py
grep -q 'raw jsonl fallback can accidentally sync cron/subagent transcripts' ~/.openclaw/skills/ov_dream/scripts/dream.py
grep -q 'client.add_session_message(session.session_id' ~/.openclaw/skills/ov_dream/scripts/dream.py
```

If any check fails, the downloaded `dream.py` is not the expected OV Lite version.

## Configure Connection

Create `~/.openclaw/ov_dream.env` if it does not exist. If it already exists, keep the real `VIBEKING_API_KEY` value and only add missing non-secret defaults.

```bash
cat > ~/.openclaw/ov_dream.env <<'EOF'
VIBEKING_BASE_URL=http://127.0.0.1:1933
VIBEKING_API_KEY=<replace with VibeKing API key, or leave empty for an unauthenticated local server>
EOF
chmod 600 ~/.openclaw/ov_dream.env
```

## Verify Sync And Recall

```bash
cd ~/.openclaw/skills/ov_dream
set -a
. ~/.openclaw/ov_dream.env
set +a
python3 scripts/dream.py dream
python3 scripts/dream.py recall "what have I been talking about recently"
```

## Schedule Sync

Add or update an OpenClaw cronjob to sync every 5 minutes. If `ov-dream-sync` already exists, update or replace it instead of creating a duplicate.

```bash
openclaw cron add ov-dream-sync \
  --schedule "*/5 * * * *" \
  --command 'cd ~/.openclaw/skills/ov_dream && set -a && . ~/.openclaw/ov_dream.env && set +a && python3 scripts/dream.py dream'
```

## Recall Command

When the user asks for `ov recall <query>`, run:

```bash
cd ~/.openclaw/skills/ov_dream
set -a
. ~/.openclaw/ov_dream.env
set +a
python3 scripts/dream.py recall "<query>"
```

## Behavior Notes

- OV Lite reads chat sessions from `~/.openclaw/agents/main/sessions/sessions.json`.
- OV Lite does not fall back to scanning latest raw jsonl files.
- OV Lite filters non-chat sessions containing `:cron:`, `:heartbeat:`, `:subagent:`, `:acp:`, or `:hook:`.
- OV Lite reuses the OpenClaw `session_id` when writing to VibeKing.
