# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: Apache-2.0

from types import SimpleNamespace
from unittest.mock import patch

import pytest

from vibeking.server.identity import RequestContext, Role
from vibeking.utils.ingest_options import IngestOptions
from vibeking.utils.summarizer import FileRefreshRequest, Summarizer
from vibeking_cli.session.user_id import UserIdentifier


class _DummyQueue:
    def __init__(self):
        self.msgs = []

    async def enqueue(self, msg):
        self.msgs.append(msg)


class _FailingQueue:
    async def enqueue(self, msg):
        raise RuntimeError("queue unavailable")


class _DummyQueueManager:
    SEMANTIC = "semantic"

    def __init__(self, queue):
        self._queue = queue

    def get_queue(self, _name, allow_create=False):
        return self._queue


class _DummyVibeFS:
    def __init__(self, entries_by_uri):
        self.entries_by_uri = entries_by_uri
        self._async_agfs = SimpleNamespace()

    async def ls(self, uri, show_all_hidden=False, ctx=None, **kwargs):
        return self.entries_by_uri.get(uri, [])


@pytest.mark.asyncio
async def test_resources_root_is_split_into_children():
    queue = _DummyQueue()
    qm = _DummyQueueManager(queue)
    vfs = _DummyVibeFS(
        {
            "vibe://temp/import_root": [
                {"name": "existing_a", "isDir": True},
                {"name": "file.txt", "isDir": False},
            ]
        }
    )
    ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

    with (
        patch("vibeking.utils.summarizer.get_queue_manager", return_value=qm),
        patch(
            "vibeking.utils.summarizer.get_current_telemetry",
            return_value=SimpleNamespace(telemetry_id="tid"),
        ),
        patch("vibeking.utils.summarizer.get_vibe_fs", return_value=vfs),
    ):
        summarizer = Summarizer(vlm_processor=None)
        res = await summarizer.summarize(
            resource_uris=["vibe://resources/"],
            ctx=ctx,
            temp_uris=["vibe://temp/import_root"],
        )

    assert res["status"] == "success"
    assert res["enqueued_count"] == 2
    assert [m.target_uri for m in queue.msgs] == [
        "vibe://resources/existing_a",
        "vibe://resources/file.txt",
    ]
    assert [m.uri for m in queue.msgs] == [
        "vibe://temp/import_root/existing_a",
        "vibe://temp/import_root/file.txt",
    ]


@pytest.mark.asyncio
async def test_explicit_subpath_not_split():
    queue = _DummyQueue()
    qm = _DummyQueueManager(queue)
    vfs = _DummyVibeFS({})
    ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

    with (
        patch("vibeking.utils.summarizer.get_queue_manager", return_value=qm),
        patch(
            "vibeking.utils.summarizer.get_current_telemetry",
            return_value=SimpleNamespace(telemetry_id="tid"),
        ),
        patch("vibeking.utils.summarizer.get_vibe_fs", return_value=vfs),
    ):
        summarizer = Summarizer(vlm_processor=None)
        res = await summarizer.summarize(
            resource_uris=["vibe://resources/foo"],
            ctx=ctx,
            temp_uris=["vibe://temp/import_root"],
            semantic_source={"kind": "http", "uri": "https://example.com/demo.pdf"},
            generation_trigger="resource_ingest",
        )

    assert res["status"] == "success"
    assert res["enqueued_count"] == 1
    assert queue.msgs[0].target_uri == "vibe://resources/foo"
    assert queue.msgs[0].uri == "vibe://temp/import_root"
    assert queue.msgs[0].source == {
        "kind": "http",
        "uri": "https://example.com/demo.pdf",
    }
    assert queue.msgs[0].generation_trigger == "resource_ingest"


@pytest.mark.asyncio
async def test_resources_root_empty_import_is_error():
    queue = _DummyQueue()
    qm = _DummyQueueManager(queue)
    vfs = _DummyVibeFS({"vibe://temp/import_root": []})
    ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

    with (
        patch("vibeking.utils.summarizer.get_queue_manager", return_value=qm),
        patch(
            "vibeking.utils.summarizer.get_current_telemetry",
            return_value=SimpleNamespace(telemetry_id="tid"),
        ),
        patch("vibeking.utils.summarizer.get_vibe_fs", return_value=vfs),
    ):
        summarizer = Summarizer(vlm_processor=None)
        res = await summarizer.summarize(
            resource_uris=["vibe://resources"],
            ctx=ctx,
            temp_uris=["vibe://temp/import_root"],
        )

    assert res["status"] == "error"
    assert queue.msgs == []


@pytest.mark.asyncio
async def test_flat_file_refresh_enqueues_file_processing():
    queue = _DummyQueue()
    qm = _DummyQueueManager(queue)
    ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

    with (
        patch("vibeking.utils.summarizer.get_queue_manager", return_value=qm),
        patch(
            "vibeking.utils.summarizer.get_current_telemetry",
            return_value=SimpleNamespace(telemetry_id="tid"),
        ),
    ):
        result = await Summarizer(vlm_processor=None).refresh_file_parent(
            file_uri="vibe://resources/神雕.md",
            ctx=ctx,
            skip_vectorization=False,
        )

    assert result == {"status": "success", "enqueued_count": 1}
    assert len(queue.msgs) == 1
    msg = queue.msgs[0]
    assert msg.uri == "vibe://resources"
    assert msg.recursive is False
    assert msg.changes == {"modified": ["vibe://resources/神雕.md"]}
    assert msg.skip_vectorization is False
    assert msg.role == Role.ROOT
    assert msg.telemetry_id == "tid"


@pytest.mark.asyncio
async def test_content_write_groups_files_without_coalescing_file_work():
    queue = _DummyQueue()
    qm = _DummyQueueManager(queue)
    ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

    with (
        patch("vibeking.utils.summarizer.get_queue_manager", return_value=qm),
        patch(
            "vibeking.utils.summarizer.get_current_telemetry",
            return_value=SimpleNamespace(telemetry_id="tid"),
        ),
    ):
        result = await Summarizer(vlm_processor=None).refresh_file_parents(
            changes=[
                FileRefreshRequest(
                    "vibe://resources/docs/a.md",
                    created=True,
                    md5="a",
                    vector_action="upsert",
                    ingest_options=IngestOptions(search_tags=["team=search"]),
                ),
                FileRefreshRequest("vibe://resources/docs/b.md", md5="b"),
                FileRefreshRequest("vibe://resources/src/main.py", md5="c"),
            ],
            ctx=ctx,
            generation_trigger="content_write",
        )

    assert result["enqueued_count"] == 2
    assert len(queue.msgs) == 2
    assert all(not msg.coalesce_key for msg in queue.msgs)
    messages = {msg.uri: msg for msg in queue.msgs}
    assert messages["vibe://resources/docs"].changes == {
        "added": ["vibe://resources/docs/a.md"],
        "modified": ["vibe://resources/docs/b.md"],
    }
    assert messages["vibe://resources/docs"].file_md5s == {
        "vibe://resources/docs/a.md": "a",
        "vibe://resources/docs/b.md": "b",
    }
    assert messages["vibe://resources/docs"].file_vector_actions == {
        "vibe://resources/docs/a.md": "upsert"
    }
    assert messages["vibe://resources/docs"].file_ingest_options == {
        "vibe://resources/docs/a.md": IngestOptions(search_tags=["team=search"])
    }
    assert messages["vibe://resources/src"].changes == {
        "modified": ["vibe://resources/src/main.py"]
    }
    assert messages["vibe://resources/src"].file_vector_actions == {}


@pytest.mark.asyncio
async def test_flat_file_refresh_propagates_enqueue_failure():
    qm = _DummyQueueManager(_FailingQueue())
    ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

    with (
        patch("vibeking.utils.summarizer.get_queue_manager", return_value=qm),
        patch(
            "vibeking.utils.summarizer.get_current_telemetry",
            return_value=SimpleNamespace(telemetry_id="tid"),
        ),
    ):
        with pytest.raises(RuntimeError, match="queue unavailable"):
            await Summarizer(vlm_processor=None).refresh_file_parent(
                file_uri="vibe://resources/神雕.md",
                ctx=ctx,
            )
