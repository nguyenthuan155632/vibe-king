from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from vibeking.storage.queuefs.semantic_msg import SemanticMsg
from vibeking.storage.queuefs.semantic_processor import SemanticProcessor
from vibeking.storage.vibe_fs import SyncDiff


def _processor(**kwargs):
    resolver = SimpleNamespace(get_vlm=AsyncMock(return_value=SimpleNamespace()))
    return SemanticProcessor(vlm_resolver=resolver, **kwargs)


class _FakeVibeFS:
    _async_agfs = None

    async def exists(self, uri, ctx=None):
        return True


class _SyncWrapperVibeFS:
    """Fake FS that verifies the wrapper calls sync_tree and post-processes correctly."""

    def __init__(self, target_exists=True):
        self.target_exists = target_exists
        self.sync_tree_calls = []
        self.deleted_temp = []
        self.mutation_leases = []
        self.sidecar_rewrite_calls = []

    async def exists(self, uri, ctx=None):
        if uri.startswith("vibe://resources/root"):
            return self.target_exists
        return True

    async def sync_tree(
        self,
        root_uri,
        target_uri,
        *,
        ctx=None,
        file_change_status=None,
        lease_ref=None,
        delete_temp_after=False,
    ):
        self.sync_tree_calls.append(
            (root_uri, target_uri, file_change_status, lease_ref, delete_temp_after)
        )
        self.mutation_leases.append(("sync_tree", root_uri, target_uri, lease_ref))
        return SyncDiff(updated_files=["vibe://resources/root/a.md"])

    async def delete_temp(self, uri, ctx=None):
        self.mutation_leases.append(("delete_temp", uri, None))
        self.deleted_temp.append(uri)

    async def read_file(self, uri, ctx=None):
        return "{}"

    async def stat(self, uri, ctx=None):
        raise FileNotFoundError(uri)

    async def write_file(self, uri, content, ctx=None, lease_ref=None):
        self.mutation_leases.append(("write_file", uri, lease_ref))

    async def glob(self, pattern, uri=None, ctx=None):
        return {"matches": []}


class _FakeTreeExecutor:
    calls = []
    runs = []

    def __init__(self, **kwargs):
        self.kwargs = kwargs
        self.stale = False
        _FakeTreeExecutor.calls.append(kwargs)

    async def run(self, root_uri):
        self.root_uri = root_uri
        _FakeTreeExecutor.runs.append(root_uri)

    def get_stats(self):
        from vibeking.storage.queuefs.semantic_executor import SemanticTreeStats

        return SemanticTreeStats()


@pytest.mark.asyncio
async def test_vectorize_directory_returns_enqueued_levels(monkeypatch):
    vectorize = AsyncMock(return_value={0, 1})
    monkeypatch.setattr("vibeking.utils.embedding_utils.vectorize_directory_meta", vectorize)
    processor = SemanticProcessor()

    result = await processor._vectorize_directory(
        "vibe://resources/root",
        "resource",
        "abstract",
        "overview",
    )

    assert result == {0, 1}


@pytest.mark.asyncio
async def test_target_source_syncs_before_semantic_executor(monkeypatch):
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.get_vibe_fs",
        lambda: _FakeVibeFS(),
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.SemanticTreeExecutor",
        _FakeTreeExecutor,
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.SemanticLockScope.resolve",
        AsyncMock(return_value=SimpleNamespace(lock=None, close=AsyncMock())),
    )

    _FakeTreeExecutor.calls = []
    _FakeTreeExecutor.runs = []
    processor = _processor()
    processor._enqueue_parent_refresh = AsyncMock()
    processor._sync_topdown_recursive = AsyncMock(
        return_value=SyncDiff(
            updated_files=["vibe://resources/org/repo/a.md"],
        )
    )
    msg = SemanticMsg(
        uri="vibe://temp/import_root/repository",
        target_uri="vibe://resources/org/repo",
        context_type="resource",
    )

    await processor.on_dequeue(msg.to_dict())

    assert _FakeTreeExecutor.calls[0]["incremental_update"] is True
    assert _FakeTreeExecutor.calls[0]["target_uri"] == "vibe://resources/org/repo"
    assert _FakeTreeExecutor.calls[0]["changes"] == {
        "added": [],
        "modified": ["vibe://resources/org/repo/a.md"],
        "deleted": [],
    }
    assert _FakeTreeExecutor.runs == ["vibe://resources/org/repo"]


@pytest.mark.asyncio
async def test_stale_content_write_keeps_file_work_without_directory_aggregation(monkeypatch):
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.get_vibe_fs",
        lambda: _FakeVibeFS(),
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.SemanticTreeExecutor",
        _FakeTreeExecutor,
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.SemanticLockScope.resolve",
        AsyncMock(return_value=SimpleNamespace(lock=None, close=AsyncMock())),
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.is_semantic_msg_stale",
        AsyncMock(side_effect=lambda msg, **kwargs: bool(msg.coalesce_key)),
    )

    _FakeTreeExecutor.calls = []
    _FakeTreeExecutor.runs = []
    processor = _processor()
    processor._enqueue_parent_refresh = AsyncMock()
    changed = "vibe://resources/wiki/changed.md"
    msg = SemanticMsg(
        uri="vibe://resources/wiki",
        context_type="resource",
        recursive=False,
        coalesce_key="resource|wiki",
        coalesce_version=1,
        changes={"modified": [changed], "deleted": ["vibe://resources/wiki/old.md"]},
        generation_trigger="content_write",
    )

    await processor.on_dequeue(msg.to_dict())

    assert _FakeTreeExecutor.calls[0]["aggregate_directory"] is False
    assert _FakeTreeExecutor.calls[0]["changes"] == {"modified": [changed]}
    assert _FakeTreeExecutor.calls[0]["coalesce_key"] == ""
    assert _FakeTreeExecutor.runs == ["vibe://resources/wiki"]
    processor._enqueue_parent_refresh.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("recursive", [False, True])
async def test_memory_reindex_uses_semantic_executor(monkeypatch, recursive):
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.get_vibe_fs",
        lambda: _FakeVibeFS(),
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.SemanticTreeExecutor",
        _FakeTreeExecutor,
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.SemanticLockScope.resolve",
        AsyncMock(return_value=SimpleNamespace(lock=None, close=AsyncMock())),
    )

    _FakeTreeExecutor.calls = []
    _FakeTreeExecutor.runs = []
    processor = _processor()
    msg = SemanticMsg(
        uri="vibe://user/alice/memories/preferences",
        context_type="memory",
        recursive=recursive,
        generation_trigger="reindex",
    )

    await processor.on_dequeue(msg.to_dict())

    assert _FakeTreeExecutor.calls[0]["context_type"] == "memory"
    assert _FakeTreeExecutor.calls[0]["recursive"] is recursive
    assert _FakeTreeExecutor.runs == [msg.uri]


@pytest.mark.asyncio
async def test_content_copy_does_not_enqueue_ancestor_refresh(monkeypatch):
    processor = _processor()
    enqueue_refresh = AsyncMock()
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.enqueue_directory_refresh",
        enqueue_refresh,
    )
    msg = SemanticMsg(
        uri="vibe://resources/archive",
        context_type="resource",
        generation_trigger="content_copy",
    )

    await processor._enqueue_parent_refresh(
        msg,
        "vibe://resources/archive/copied.jpg",
        l0_body_changed=True,
    )

    enqueue_refresh.assert_not_awaited()


@pytest.mark.asyncio
async def test_sync_wrapper_delegates_to_sync_tree_and_cleans_temp(monkeypatch):
    """The wrapper calls vibe_fs.sync_tree and then deletes the temp tree."""
    fake_fs = _SyncWrapperVibeFS(target_exists=True)
    lease = {
        "lease_ref": "outer-tree-ref",
        "owner_id": "outer-tree-owner",
        "owned": False,
    }
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.get_vibe_fs",
        lambda: fake_fs,
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.rewrite_image_uris",
        AsyncMock(),
    )

    diff = await _processor()._sync_topdown_recursive(
        "vibe://temp/import",
        "vibe://resources/root",
        lock=lease,
    )

    assert len(fake_fs.sync_tree_calls) == 1
    root_uri, target_uri, fcs, lr, dta = fake_fs.sync_tree_calls[0]
    assert root_uri == "vibe://temp/import"
    assert target_uri == "vibe://resources/root"
    assert lr is lease
    assert dta is False
    assert diff.to_changes() == {
        "added": [],
        "modified": ["vibe://resources/root/a.md"],
        "deleted": [],
    }
    assert fake_fs.deleted_temp == ["vibe://temp/import"]


@pytest.mark.asyncio
async def test_sync_wrapper_whole_tree_mv_for_new_target(monkeypatch):
    """When the target does not exist, sync_tree does a full mv and the wrapper does not delete (source is gone)."""
    fake_fs = _SyncWrapperVibeFS(target_exists=False)
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.get_vibe_fs",
        lambda: fake_fs,
    )
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.rewrite_image_uris",
        AsyncMock(),
    )

    await _processor()._sync_topdown_recursive(
        "vibe://temp/import",
        "vibe://resources/root",
        lock=None,
    )

    assert len(fake_fs.sync_tree_calls) == 1
    assert fake_fs.deleted_temp == []  # whole-tree mv already consumed the source


@pytest.mark.asyncio
async def test_sync_missing_source_never_touches_target(monkeypatch):
    fake_fs = AsyncMock()
    fake_fs.exists.return_value = False
    monkeypatch.setattr(
        "vibeking.storage.queuefs.semantic_processor.get_vibe_fs",
        lambda: fake_fs,
    )

    with pytest.raises(FileNotFoundError, match="refusing to sync"):
        await _processor()._sync_topdown_recursive(
            "vibe://temp/missing",
            "vibe://resources/root",
            lock=None,
        )

    fake_fs.sync_tree.assert_not_awaited()
    fake_fs.rm.assert_not_awaited()
