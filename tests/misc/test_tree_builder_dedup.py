#!/usr/bin/env python3
# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Tests for TreeBuilder final URI metadata."""

import os
import sys
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


class TestFinalizeFromTemp:
    @staticmethod
    def _make_fs(entries, existing_uris: set[str]):
        fs = MagicMock()

        async def _ls(uri, **kwargs):
            return entries[uri]

        async def _stat(uri, **kwargs):
            if uri in existing_uris:
                return {"name": uri.split("/")[-1], "isDir": True}
            raise FileNotFoundError(f"Not found: {uri}")

        async def _exists(uri, **kwargs):
            return uri in existing_uris

        fs.ls = AsyncMock(side_effect=_ls)
        fs.stat = AsyncMock(side_effect=_stat)
        fs.exists = AsyncMock(side_effect=_exists)
        return fs

    @pytest.mark.asyncio
    async def test_resources_root_to_behaves_like_parent(self):
        from vibeking.parse.tree_builder import TreeBuilder
        from vibeking.server.identity import RequestContext, Role
        from vibeking_cli.session.user_id import UserIdentifier

        entries = {
            "vibe://temp/import": [{"name": "tt_b", "isDir": True}],
        }
        fs = self._make_fs(entries, {"vibe://resources"})
        builder = TreeBuilder()
        ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

        with patch("vibeking.parse.tree_builder.get_vibe_fs", return_value=fs):
            tree = await builder.finalize_from_temp(
                temp_dir_path="vibe://temp/import",
                ctx=ctx,
                scope="resources",
                to_uri="vibe://resources",
            )

        assert tree.root.uri == "vibe://resources/tt_b"
        assert tree.root.temp_uri == "vibe://temp/import/tt_b"
        assert tree._candidate_uri == "vibe://resources/tt_b"

    @pytest.mark.asyncio
    async def test_resources_root_to_with_trailing_slash_uses_child_incremental_target(self):
        from vibeking.parse.tree_builder import TreeBuilder
        from vibeking.server.identity import RequestContext, Role
        from vibeking_cli.session.user_id import UserIdentifier

        entries = {
            "vibe://temp/import": [{"name": "tt_b", "isDir": True}],
        }
        fs = self._make_fs(entries, {"vibe://resources", "vibe://resources/tt_b"})
        builder = TreeBuilder()
        ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

        with patch("vibeking.parse.tree_builder.get_vibe_fs", return_value=fs):
            tree = await builder.finalize_from_temp(
                temp_dir_path="vibe://temp/import",
                ctx=ctx,
                scope="resources",
                to_uri="vibe://resources/",
            )

        assert tree.root.uri == "vibe://resources/tt_b"
        assert tree.root.temp_uri == "vibe://temp/import/tt_b"
        assert tree._candidate_uri == "vibe://resources/tt_b"

    @pytest.mark.asyncio
    async def test_resources_root_to_flattens_single_no_split_file(self):
        from vibeking.parse.tree_builder import TreeBuilder
        from vibeking.server.identity import RequestContext, Role
        from vibeking_cli.session.user_id import UserIdentifier

        entries = {
            "vibe://temp/import": [{"name": "aa", "isDir": True}],
            "vibe://temp/import/aa": [{"name": "aa.md", "isDir": False}],
        }
        fs = self._make_fs(entries, {"vibe://resources"})
        builder = TreeBuilder()
        ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

        with patch("vibeking.parse.tree_builder.get_vibe_fs", return_value=fs):
            tree = await builder.finalize_from_temp(
                temp_dir_path="vibe://temp/import",
                ctx=ctx,
                scope="resources",
                to_uri="vibe://resources",
                flatten_single_file=True,
            )

        assert tree.root.uri == "vibe://resources/aa.md"
        assert tree.root.temp_uri == "vibe://temp/import/aa/aa.md"
        assert tree._candidate_uri == "vibe://resources/aa.md"
        assert tree._root_is_file is True

    @pytest.mark.asyncio
    async def test_explicit_to_is_normalized_for_single_no_split_file(self):
        from vibeking.parse.tree_builder import TreeBuilder
        from vibeking.server.identity import RequestContext, Role
        from vibeking_cli.session.user_id import UserIdentifier

        entries = {
            "vibe://temp/import": [{"name": "aa", "isDir": True}],
            "vibe://temp/import/aa": [{"name": "aa.md", "isDir": False}],
        }
        fs = self._make_fs(entries, {"vibe://resources"})
        ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

        with patch("vibeking.parse.tree_builder.get_vibe_fs", return_value=fs):
            tree = await TreeBuilder().finalize_from_temp(
                temp_dir_path="vibe://temp/import",
                ctx=ctx,
                to_uri="vibe://resources/reports 2026/final draft",
                flatten_single_file=True,
            )

        assert tree.root.uri == "vibe://resources/reports_2026/final_draft"
        assert tree.root.temp_uri == "vibe://temp/import/aa/aa.md"
        assert tree._root_is_file is True

    @pytest.mark.asyncio
    async def test_explicit_directory_to_keeps_single_no_split_wrapper(self):
        from vibeking.parse.tree_builder import TreeBuilder
        from vibeking.server.identity import RequestContext, Role
        from vibeking_cli.session.user_id import UserIdentifier

        entries = {
            "vibe://temp/import": [{"name": "aa", "isDir": True}],
        }
        fs = self._make_fs(entries, {"vibe://resources"})
        ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

        with patch("vibeking.parse.tree_builder.get_vibe_fs", return_value=fs):
            tree = await TreeBuilder().finalize_from_temp(
                temp_dir_path="vibe://temp/import",
                ctx=ctx,
                to_uri="vibe://resources/custom-dir",
                flatten_single_file=False,
            )

        assert tree.root.uri == "vibe://resources/custom-dir"
        assert tree.root.temp_uri == "vibe://temp/import/aa"
        assert tree._root_is_file is False

    @pytest.mark.asyncio
    async def test_multiple_outputs_keep_no_split_wrapper_directory(self):
        from vibeking.parse.tree_builder import TreeBuilder
        from vibeking.server.identity import RequestContext, Role
        from vibeking_cli.session.user_id import UserIdentifier

        entries = {
            "vibe://temp/import": [{"name": "aa", "isDir": True}],
            "vibe://temp/import/aa": [
                {"name": "aa.md", "isDir": False},
                {"name": "cover.png", "isDir": False},
            ],
        }
        fs = self._make_fs(entries, {"vibe://resources"})
        ctx = RequestContext(user=UserIdentifier.the_default_user(), role=Role.ROOT)

        with patch("vibeking.parse.tree_builder.get_vibe_fs", return_value=fs):
            tree = await TreeBuilder().finalize_from_temp(
                temp_dir_path="vibe://temp/import",
                ctx=ctx,
                to_uri="vibe://resources",
                flatten_single_file=True,
            )

        assert tree.root.uri == "vibe://resources/aa"
        assert tree.root.temp_uri == "vibe://temp/import/aa"
        assert tree._root_is_file is False
