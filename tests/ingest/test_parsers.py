# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Adapter parsing tests against synthetic per-harness fixtures."""

import json

from vibeking.ingest.sources.claude_code import ClaudeCodeSource
from vibeking_cli.utils.config.ingest_config import IngestHarnessConfig


def _write_jsonl(path, records):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w") as f:
        for r in records:
            f.write(json.dumps(r) + "\n")


def _cfg(root, **kw):
    return IngestHarnessConfig(enabled=True, paths=[str(root)], **kw)


def _read_all(source):
    refs = list(source.discover_sessions())
    assert len(refs) == 1
    msgs, cursor = source.read_messages(refs[0], None)
    return refs[0], msgs, cursor


def test_claude_code(tmp_path):
    root = tmp_path / "projects"
    _write_jsonl(
        root / "slug" / "sess-1.jsonl",
        [
            {"type": "queue-operation"},  # dropped (non-message)
            {
                "type": "user",
                "cwd": str(tmp_path),
                "timestamp": "2026-06-01T00:00:00Z",
                "message": {"role": "user", "content": "hello there"},
            },
            {
                "type": "assistant",
                "timestamp": "2026-06-01T00:00:01Z",
                "message": {
                    "role": "assistant",
                    "model": "claude-opus-4-8",
                    "content": [
                        {"type": "text", "text": "hi!"},
                        {"type": "tool_use", "name": "Read"},  # dropped
                    ],
                },
            },
            {  # sub-agent record -> dropped
                "type": "assistant",
                "isSidechain": True,
                "message": {"role": "assistant", "content": [{"type": "text", "text": "side"}]},
            },
        ],
    )
    src = ClaudeCodeSource(_cfg(root), fallback_user="tester")
    ref, msgs, _ = _read_all(src)
    assert ref.native_session_id == "sess-1"
    assert [(m.role, m.text) for m in msgs] == [("user", "hello there"), ("assistant", "hi!")]
    assert msgs[1].peer_id == "claude_code__claude-opus-4-8"
    assert msgs[0].peer_id == "tester"  # no git repo -> configured fallback
