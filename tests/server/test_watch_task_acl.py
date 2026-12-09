# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0

"""Regression tests for watch-task control file access boundaries."""

import contextvars
from types import SimpleNamespace

import pytest

from vibeking.resource.watch_storage import (
    WATCH_TASK_CONTROL_URIS,
)
from vibeking.server.identity import RequestContext, Role
from vibeking.storage.content_write import ContentWriteCoordinator
from vibeking.storage.vibe_fs import VibeFS
from vibeking_cli.exceptions import InvalidArgumentError, PermissionDeniedError
from vibeking_cli.session.user_id import UserIdentifier


@pytest.fixture
def root_ctx() -> RequestContext:
    return RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)


@pytest.fixture
def user_ctx() -> RequestContext:
    return RequestContext(user=UserIdentifier("default", "alice"), role=Role.USER)


@pytest.fixture
def bare_vibe_fs() -> VibeFS:
    fs = object.__new__(VibeFS)
    fs.acl_manager = None
    fs._bound_ctx = contextvars.ContextVar("vibefs_bound_ctx", default=None)
    return fs


class _NoWriteVibeFS:
    async def _ensure_access(self, uri, ctx, *, action):
        raise AssertionError(f"write access should not be reached for {uri}")


@pytest.mark.parametrize(
    "uri",
    sorted(WATCH_TASK_CONTROL_URIS),
)
@pytest.mark.asyncio
async def test_watch_task_control_files_are_root_only(bare_vibe_fs, root_ctx, user_ctx, uri):
    async def acl_enabled(_account_id):
        return True

    bare_vibe_fs.acl_manager = SimpleNamespace(is_enabled=acl_enabled)
    await bare_vibe_fs._ensure_access(uri, root_ctx)
    with pytest.raises(PermissionDeniedError):
        await bare_vibe_fs._ensure_access(uri, user_ctx)


@pytest.mark.asyncio
async def test_hidden_listing_filters_watch_task_control_files_for_non_root(
    bare_vibe_fs, root_ctx, user_ctx
):
    async def ls_entries(path, **_kwargs):
        return [
            {
                "name": uri.rsplit("/", 1)[-1],
                "isDir": False,
                "size": 10,
                "modTime": "2026-01-01T00:00:00+00:00",
            }
            for uri in WATCH_TASK_CONTROL_URIS
        ] + [
            {
                "name": "public.txt",
                "isDir": False,
                "size": 5,
                "modTime": "2026-01-01T00:00:00+00:00",
            },
        ]

    bare_vibe_fs._uri_to_path = lambda uri, ctx=None: "/fake/resources"
    bare_vibe_fs._ctx_or_default = lambda ctx=None: ctx
    bare_vibe_fs._ls_entries = ls_entries
    bare_vibe_fs._path_to_uri = lambda path, ctx=None: f"vibe://resources/{path.split('/')[-1]}"

    root_entries = await bare_vibe_fs._ls_original(
        "vibe://resources",
        show_all_hidden=True,
        ctx=root_ctx,
    )
    root_uris = {entry["uri"] for entry in root_entries}
    assert root_uris >= WATCH_TASK_CONTROL_URIS | {"vibe://resources/public.txt"}

    user_entries = await bare_vibe_fs._ls_original(
        "vibe://resources",
        show_all_hidden=True,
        ctx=user_ctx,
    )
    user_uris = {entry["uri"] for entry in user_entries}
    assert "vibe://resources/public.txt" in user_uris
    assert user_uris.isdisjoint(WATCH_TASK_CONTROL_URIS)


@pytest.mark.parametrize(
    "uri",
    sorted(WATCH_TASK_CONTROL_URIS),
)
async def test_content_write_rejects_watch_task_control_files(user_ctx, uri):
    coordinator = ContentWriteCoordinator(_NoWriteVibeFS())

    with pytest.raises(InvalidArgumentError, match="watch task control file"):
        await coordinator.write(uri=uri, content="x", ctx=user_ctx)


@pytest.mark.parametrize(
    ("path", "mode"),
    [
        (".path.ovlock", "replace"),
        (".exact.ovlock.", "replace"),
        (".exact.ovlock.probe.md", "replace"),
        (".exact.ovlock.notes.md.0123abcd", "replace"),
        (".redirect.json", "replace"),
        (".sync_log.json", "replace"),
        (".path.ovlock/child.md", "create"),
        (".exact.ovlock.probe.md/nested/child.md", "append"),
    ],
)
async def test_content_write_rejects_storage_internal_files(user_ctx, path, mode):
    coordinator = ContentWriteCoordinator(_NoWriteVibeFS())
    uri = f"vibe://resources/project/{path}"

    with pytest.raises(InvalidArgumentError, match="storage internal file"):
        await coordinator.write(uri=uri, content="x", mode=mode, ctx=user_ctx)


async def test_batch_write_rejects_storage_internal_parent_before_writing(user_ctx):
    from unittest.mock import AsyncMock

    coordinator = ContentWriteCoordinator(_NoWriteVibeFS())
    coordinator._validate_batch_root = AsyncMock()
    with pytest.raises(InvalidArgumentError, match="storage internal file"):
        await coordinator.batch_write(
            root_uri="vibe://resources/project",
            operations=[
                {
                    "uri": "vibe://resources/project/.exact.ovlock.probe.md/child.md",
                    "content": "x",
                    "mode": "create",
                }
            ],
            ctx=user_ctx,
        )


@pytest.mark.parametrize("name", ["tasks", "_system", ".exact.ovlock", "x.exact.ovlock.foo"])
def test_storage_name_policy_allows_user_directories(name):
    from vibeking.service.fs_service import FSService

    uri = f"vibe://resources/project/{name}/notes.md"
    FSService._reject_storage_internal_target(uri)
    ContentWriteCoordinator(_NoWriteVibeFS())._ensure_content_write_policy(uri)


@pytest.mark.parametrize(
    "uri",
    [uri.replace("resources/", "resources///") + "/" for uri in sorted(WATCH_TASK_CONTROL_URIS)],
)
async def test_redundant_separator_aliases_cannot_bypass_watch_task_acl(
    bare_vibe_fs, user_ctx, uri
):
    assert bare_vibe_fs._is_accessible(uri, user_ctx) is False

    coordinator = ContentWriteCoordinator(_NoWriteVibeFS())
    with pytest.raises(InvalidArgumentError, match="watch task control file"):
        await coordinator.write(uri=uri, content="x", ctx=user_ctx)
