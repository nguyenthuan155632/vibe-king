# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Regression tests for traversal-style URI rejection in VibeFS."""

import contextvars
from unittest.mock import AsyncMock, MagicMock

import pytest

from vibeking.pyagfs.exceptions import AGFSInvalidOperationError
from vibeking.server.identity import RequestContext, Role
from vibeking.storage.vibe_fs import VibeFS
from vibeking_cli.exceptions import PermissionDeniedError
from vibeking_cli.session.user_id import UserIdentifier


def _make_vibe_fs(*, with_vector_store: bool = False) -> VibeFS:
    """Create a VibeFS instance with a mocked AGFS backend."""
    fs = VibeFS.__new__(VibeFS)
    fs.agfs = AsyncMock()
    fs._async_agfs = fs.agfs
    fs.query_embedder = None
    fs.rerank_config = None
    fs.grep_config = None
    fs.vector_store = (
        MagicMock(spec_set=["delete_uris"], delete_uris=AsyncMock(return_value=0))
        if with_vector_store
        else None
    )
    fs.acl_manager = None
    fs._encryptor = None
    fs._bound_ctx = contextvars.ContextVar("vibefs_bound_ctx_test", default=None)
    return fs


def _user_ctx(
    account_id: str = "acct1",
    user_id: str = "alice",
    role: Role = Role.USER,
) -> RequestContext:
    return RequestContext(
        user=UserIdentifier(account_id=account_id, user_id=user_id),
        role=role,
    )


class TestVibeFSURITraversalGuard:
    """Traversal-style URI components should be rejected before any AGFS I/O."""

    @pytest.mark.parametrize(
        ("base_path", "match_file", "expected"),
        [
            ("/local/default/resources/docs", ".", "/local/default/resources/docs"),
            (
                "/local/default/resources/docs",
                "sub/a.md",
                "/local/default/resources/docs/sub/a.md",
            ),
        ],
    )
    def test_resolve_grep_match_agfs_path(
        self, base_path: str, match_file: str, expected: str
    ) -> None:
        fs = _make_vibe_fs()

        assert fs._resolve_grep_match_agfs_path(base_path, match_file) == expected

    @pytest.mark.parametrize(
        "uri",
        [
            "vibe://resources/../_system/users.json",
            "vibe://resources/../../_system/accounts.json",
            "vibe://resources/..\\..\\_system\\users.json",
            "vibe://resources/C:\\Windows\\System32",
        ],
    )
    def test_rejects_unsafe_uri_components(self, uri: str) -> None:
        fs = _make_vibe_fs()

        with pytest.raises(PermissionDeniedError, match="Unsafe URI"):
            fs._uri_to_path(uri)

    @pytest.mark.asyncio
    async def test_read_file_rejects_traversal_before_agfs_read(self) -> None:
        fs = _make_vibe_fs()

        with pytest.raises(PermissionDeniedError, match="Unsafe URI"):
            await fs.read_file("vibe://resources/../_system/users.json")

        fs.agfs.read.assert_not_called()

    @pytest.mark.asyncio
    async def test_write_rejects_unauthorized_paths_before_agfs_write(self) -> None:
        fs = _make_vibe_fs()

        with pytest.raises(PermissionDeniedError, match="Unsafe URI"):
            await fs.write("vibe://resources/../../_system/accounts.json", "pwned")
        with pytest.raises(PermissionDeniedError, match="requires an administrator"):
            await fs.write("vibe://", "pwned", ctx=_user_ctx())

        fs.agfs.write.assert_not_called()

    @pytest.mark.asyncio
    async def test_rm_rejects_traversal_before_side_effects(self) -> None:
        fs = _make_vibe_fs(with_vector_store=True)

        with pytest.raises(PermissionDeniedError, match="Unsafe URI"):
            await fs.rm("vibe://resources/../../other_account/_system/users.json")

        fs.agfs.ls.assert_not_called()
        fs.vector_store.delete_uris.assert_not_called()
        fs.agfs.rm.assert_not_called()

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "uri",
        [
            "vibe://",
            "vibe://user",
            "vibe://user/",
            "vibe://agent",
            "vibe://agent/",
        ],
    )
    async def test_rm_rejects_protected_namespace_roots_before_side_effects(self, uri: str) -> None:
        fs = _make_vibe_fs(with_vector_store=True)

        with pytest.raises(PermissionDeniedError, match="Deleting vibe://"):
            await fs.rm(uri, recursive=True)

        fs.agfs.ls.assert_not_called()
        fs.vector_store.delete_uris.assert_not_called()
        fs.agfs.stat.assert_not_called()
        fs.agfs.rm.assert_not_called()

    @pytest.mark.parametrize(
        "uri",
        [
            "vibe://user/alice",
            "vibe://user/alice/",
            "vibe://resources",
            "vibe://resources/",
        ],
    )
    @pytest.mark.parametrize("role", [Role.USER, Role.ADMIN])
    @pytest.mark.asyncio
    async def test_rm_rejects_non_root_namespace_roots_before_side_effects(
        self, uri: str, role: Role
    ) -> None:
        fs = _make_vibe_fs(with_vector_store=True)

        with pytest.raises(PermissionDeniedError, match="namespace root"):
            await fs.rm(uri, recursive=True, ctx=_user_ctx(role=role))

        fs.agfs.ls.assert_not_called()
        fs.vector_store.delete_uris.assert_not_called()
        fs.agfs.stat.assert_not_called()
        fs.agfs.rm.assert_not_called()

    @pytest.mark.parametrize("uri", ["vibe://user/alice", "vibe://resources"])
    @pytest.mark.asyncio
    async def test_rm_allows_maintenance_scope_roots_for_root(self, uri: str) -> None:
        fs = _make_vibe_fs()
        fs.agfs.stat = AsyncMock(side_effect=RuntimeError("sentinel"))

        with pytest.raises(RuntimeError, match="sentinel"):
            await fs.rm(uri, recursive=True)

        fs.agfs.stat.assert_called_once()

    @pytest.mark.parametrize(
        "uri",
        [
            "vibe://user/alice/memories",
            "vibe://resources/project",
        ],
    )
    @pytest.mark.asyncio
    async def test_rm_allows_non_root_namespace_descendants(self, uri: str) -> None:
        fs = _make_vibe_fs()
        fs.agfs.stat = AsyncMock(side_effect=RuntimeError("sentinel"))

        with pytest.raises(RuntimeError, match="sentinel"):
            await fs.rm(uri, recursive=True, ctx=_user_ctx())

        fs.agfs.stat.assert_called_once()

    @pytest.mark.asyncio
    async def test_rm_session_root_is_scoped_to_current_user_before_agfs(self) -> None:
        fs = _make_vibe_fs()
        fs.agfs.stat = AsyncMock(side_effect=RuntimeError("sentinel"))

        with pytest.raises(RuntimeError, match="sentinel"):
            await fs.rm("vibe://user/alice/sessions", recursive=True, ctx=_user_ctx())

        fs.agfs.stat.assert_called_once_with("/local/acct1/user/alice/sessions")

    @pytest.mark.asyncio
    async def test_rm_rejects_temp_root_for_non_root_before_side_effects(self) -> None:
        fs = _make_vibe_fs(with_vector_store=True)

        with pytest.raises(PermissionDeniedError, match="Temp root is read-only"):
            await fs.rm("vibe://temp", recursive=True, ctx=_user_ctx())

        fs.agfs.ls.assert_not_called()
        fs.vector_store.delete_uris.assert_not_called()
        fs.agfs.stat.assert_not_called()
        fs.agfs.rm.assert_not_called()

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        ("old_uri", "new_uri"),
        [
            ("vibe://resources/../_system/users.json", "vibe://resources/safe.txt"),
            ("vibe://resources/safe.txt", "vibe://resources/../../victim/_system/users.json"),
        ],
    )
    async def test_mv_rejects_traversal_in_source_or_target(
        self, old_uri: str, new_uri: str
    ) -> None:
        fs = _make_vibe_fs()
        fs._update_vector_store_uris = AsyncMock()
        fs._delete_from_vector_store = AsyncMock()

        with pytest.raises(PermissionDeniedError, match="Unsafe URI"):
            await fs.mv(old_uri, new_uri)

        fs.agfs.ls.assert_not_called()
        fs._update_vector_store_uris.assert_not_called()
        fs._delete_from_vector_store.assert_not_called()
        fs.agfs.mv.assert_not_called()

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        ("source_uri", "match"),
        [
            # Account root: rm() rejects it (#2873), and mv() must not let it
            # through to the recursive source delete.
            ("vibe://", "Deleting vibe://"),
            # vibe://user is already blocked by the write guard; assert mv still
            # refuses it (parity with rm) regardless of which guard fires first.
            ("vibe://user", "vibe://user is not supported"),
            ("vibe://user/", "vibe://user is not supported"),
        ],
    )
    async def test_mv_rejects_protected_namespace_roots_in_source_before_side_effects(
        self, source_uri: str, match: str
    ) -> None:
        fs = _make_vibe_fs()
        fs._update_vector_store_uris = AsyncMock()
        fs._delete_from_vector_store = AsyncMock()

        with pytest.raises(PermissionDeniedError, match=match):
            await fs.mv(source_uri, "vibe://temp/dst")

        fs.agfs.ls.assert_not_called()
        fs._update_vector_store_uris.assert_not_called()
        fs._delete_from_vector_store.assert_not_called()
        fs.agfs.stat.assert_not_called()
        fs.agfs.rm.assert_not_called()
        fs.agfs.mv.assert_not_called()

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "source_uri",
        ["vibe://user/alice", "vibe://resources"],
    )
    async def test_mv_rejects_non_root_namespace_roots_in_source_before_side_effects(
        self, source_uri: str
    ) -> None:
        fs = _make_vibe_fs()
        fs._update_vector_store_uris = AsyncMock()
        fs._delete_from_vector_store = AsyncMock()

        with pytest.raises(PermissionDeniedError, match="namespace root"):
            await fs.mv(
                source_uri,
                "vibe://resources/dst",
                ctx=_user_ctx(),
            )

        fs.agfs.ls.assert_not_called()
        fs._update_vector_store_uris.assert_not_called()
        fs._delete_from_vector_store.assert_not_called()
        fs.agfs.stat.assert_not_called()
        fs.agfs.rm.assert_not_called()
        fs.agfs.mv.assert_not_called()

    @pytest.mark.asyncio
    async def test_read_file_keeps_valid_uri_behavior(self) -> None:
        fs = _make_vibe_fs()
        fs.agfs.stat = AsyncMock(return_value=MagicMock())
        fs.agfs.read = AsyncMock(return_value=b"hello")

        content = await fs.read_file("vibe://resources/docs/guide.md")
        assert content == "hello"
        fs.agfs.stat.assert_called_once_with("/local/default/resources/docs/guide.md")
        fs.agfs.read.assert_called_once_with("/local/default/resources/docs/guide.md")

    @pytest.mark.asyncio
    async def test_grep_propagates_agfs_errors_instead_of_falling_back(self) -> None:
        fs = _make_vibe_fs()
        fs._encryptor = None
        fs._ensure_access = AsyncMock()
        fs._grep_with_agfs = AsyncMock(side_effect=AGFSInvalidOperationError("invalid regex"))
        fs._grep_encrypted = AsyncMock(
            return_value={"matches": [], "count": 0, "match_count": 0, "files_scanned": 0}
        )

        with pytest.raises(AGFSInvalidOperationError, match="invalid regex"):
            await fs.grep("vibe://resources/docs", "(")

        fs._grep_with_agfs.assert_awaited_once()
        fs._grep_encrypted.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_grep_with_agfs_maps_query_root_relative_match_to_uri(self) -> None:
        """Query-root-relative grep matches should be reconstructed into the final Vibe URI."""
        fs = _make_vibe_fs()
        fs._encryptor = None
        fs._ensure_access = AsyncMock()
        fs.agfs.grep = AsyncMock(
            return_value={
                "matches": [
                    {
                        "file": "sub/a.txt",
                        "line_number": 3,
                        "content": "act",
                    }
                ],
                "count": 1,
            }
        )

        result = await fs._grep_with_agfs("vibe://resources/test-root", "act")

        assert result["count"] == 1
        assert result["matches"][0]["uri"] == "vibe://resources/test-root/sub/a.txt"
        assert result["matches"][0]["line"] == 3
        assert result["matches"][0]["content"] == "act"

    @pytest.mark.asyncio
    async def test_grep_with_agfs_maps_dot_match_to_query_root_uri(self) -> None:
        """A '.' grep match should resolve back to the queried Vibe URI itself."""
        fs = _make_vibe_fs()
        fs._encryptor = None
        fs._ensure_access = AsyncMock()
        fs.agfs.grep = AsyncMock(
            return_value={
                "matches": [
                    {
                        "file": ".",
                        "line_number": 1,
                        "content": "act",
                    }
                ],
                "count": 1,
            }
        )

        result = await fs._grep_with_agfs("vibe://resources/test-root", "act")

        assert result["count"] == 1
        assert result["matches"][0]["uri"] == "vibe://resources/test-root"
        assert result["matches"][0]["line"] == 1
        assert result["matches"][0]["content"] == "act"

    @pytest.mark.asyncio
    async def test_ls_entries_filters_account_root_to_listable_scopes(self) -> None:
        fs = _make_vibe_fs()
        fs.agfs.ls.return_value = [
            {"name": "resources", "isDir": True},
            {"name": "tasks", "isDir": True},
            {"name": "_system", "isDir": True},
        ]

        entries = await fs._ls_entries("/local/default")

        assert [entry["name"] for entry in entries] == ["resources"]

    @pytest.mark.asyncio
    async def test_ls_entries_below_root_keeps_reserved_root_names(self) -> None:
        """A directory a user created and can stat must also show up in ls."""
        fs = _make_vibe_fs()
        fs.agfs.ls.return_value = [
            {"name": "tasks", "isDir": True},
            {"name": "_system", "isDir": True},
            {"name": "notes.md", "isDir": False},
            {"name": ".path.ovlock", "isDir": False},
            {"name": ".exact.ovlock.notes.md.0123abcd", "isDir": False},
            {"name": ".redirect.json", "isDir": False},
            {"name": ".sync_log.json", "isDir": False},
        ]

        entries = await fs._ls_entries("/local/default/resources/project")

        assert [entry["name"] for entry in entries] == ["tasks", "_system", "notes.md"]
