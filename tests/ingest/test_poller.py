# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""A failed session append must leave other logs free to advance."""

from contextlib import closing

from vibeking.ingest.cursor_store import CursorStore
from vibeking.ingest.poller import IngestPoller
from vibeking.ingest.replay import ConversationReplayClient, SessionReplayer
from vibeking.ingest.sources.claude_code import ClaudeCodeSource
from vibeking_cli.utils.config.ingest_config import IngestHarnessConfig
from tests.ingest.test_replay import _FakeSDK


async def test_tick_keeps_polling_other_sessions_when_one_fails(tmp_path, monkeypatch):
    logs = tmp_path / "projects" / "slug"
    logs.mkdir(parents=True)
    for name in ("bad", "good"):
        (logs / f"{name}.jsonl").write_text(
            f'{{"type": "user", "message": {{"role": "user", "content": "{name} message"}}}}\n'
        )
    config = IngestHarnessConfig(enabled=True, paths=[str(tmp_path / "projects")])
    source = ClaudeCodeSource(config, fallback_user="tester")
    sdk = _FakeSDK()
    append = sdk.batch_add_messages
    failures = {"import__claude_code__bad", "import__claude_code__good"}
    attempted = []

    async def flaky_append(session_id, messages):
        attempted.append(session_id)
        if session_id in failures:
            raise ConnectionError("session backend unavailable")
        return await append(session_id, messages)

    monkeypatch.setattr(sdk, "batch_add_messages", flaky_append)
    with closing(CursorStore(tmp_path / "state")) as store:
        replayer = SessionReplayer(ConversationReplayClient(sdk), store)
        poller = IngestPoller([("claude_code", config, source)], replayer)
        await poller._tick()
        assert set(attempted) == failures
        assert sdk.batches == []
        for name in ("bad", "good"):
            item = store.get("claude_code", name)
            assert item is not None
            assert item.cursor.offset == 0
            assert item.pending_count == 1
            assert not item.needs_commit

        failures.remove("import__claude_code__good")
        await poller._tick()
        [(session_id, messages)] = sdk.batches
        assert session_id == "import__claude_code__good"
        assert [message["parts"][0]["text"] for message in messages] == ["good message"]
        good = store.get("claude_code", "good")
        bad = store.get("claude_code", "bad")
        assert good is not None and bad is not None
        assert good.cursor.offset == (logs / "good.jsonl").stat().st_size
        assert good.pending_count == 0
        assert good.needs_commit
        assert bad.cursor.offset == 0
        assert bad.pending_count == 1
