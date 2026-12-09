# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Tests for the explicit Vibe URI contract."""

import pytest

from vibeking_cli.utils.uri import VibeURI


class TestVibeURIExplicitFormat:
    """VibeURI only accepts explicit ``vibe://`` values."""

    @pytest.mark.parametrize(
        "value",
        [
            "/resources",
            "resources",
            "/user/memories/preferences",
            "user/skills/pdf",
            "/",
        ],
    )
    def test_path_input_is_rejected(self, value: str):
        with pytest.raises(ValueError, match="must start with 'vibe://'"):
            VibeURI(value)

    def test_full_format_unchanged(self):
        uri = VibeURI("vibe://resources/my_project")
        assert uri.uri == "vibe://resources/my_project"

    def test_full_root(self):
        uri = VibeURI("vibe://")
        assert uri.scope == ""

    def test_join(self):
        joined = VibeURI("vibe://resources").join("my_project")
        assert joined.uri == "vibe://resources/my_project"

    def test_parent(self):
        parent = VibeURI("vibe://user/alice/memories/preferences").parent
        assert parent is not None
        assert parent.uri == "vibe://user/alice/memories"

    def test_is_valid_rejects_path_input(self):
        assert not VibeURI.is_valid("/resources")
        assert not VibeURI.is_valid("user/memories")

    def test_invalid_scope_still_rejected(self):
        with pytest.raises(ValueError, match="Invalid scope"):
            VibeURI("vibe://invalid_scope/foo")

    def test_home_alias_is_parsable(self):
        """'vibe://~' should parse with the home alias scope."""
        uri = VibeURI("vibe://~")
        assert uri.uri == "vibe://~"
        assert uri.scope == "~"

    def test_home_alias_with_suffix_is_parsable(self):
        """'vibe://~/notes' keeps the alias scope and its suffix."""
        uri = VibeURI("vibe://~/notes")
        assert uri.uri == "vibe://~/notes"
        assert uri.scope == "~"
        assert uri.full_path == "~/notes"

    def test_system_scope_is_parsable_public_and_listable(self):
        uri = VibeURI("vibe://system/memory")
        assert uri.scope == "system"
        assert VibeURI.build("system", "memory") == uri.uri
        assert "system" in VibeURI.PUBLIC_SCOPES
        assert "system" in VibeURI.LISTABLE_SCOPES

    def test_invalid_scope_error_copy_hides_home_alias(self):
        """The parser's own scope enumeration never advertises the alias."""
        with pytest.raises(ValueError, match="Invalid scope") as exc_info:
            VibeURI("vibe://invalid_scope/foo")
        message = str(exc_info.value)
        assert "Must be one of:" in message
        assert "~" not in message.split("Must be one of:", 1)[1]

    def test_build_rejects_home_alias_scope(self):
        """build() must never mint an alias URI: responses stay canonical."""
        with pytest.raises(ValueError, match="Invalid scope"):
            VibeURI.build("~")
        with pytest.raises(ValueError, match="Invalid scope"):
            VibeURI.build("~", "notes")
        assert VibeURI.build("user", "alice") == "vibe://user/alice"

    @pytest.mark.parametrize(
        "value,scope",
        [
            ("vibe://resources", "resources"),
            ("vibe://user", "user"),
            ("vibe://queue", "queue"),
            ("vibe://temp", "temp"),
        ],
    )
    def test_explicit_scopes(self, value: str, scope: str):
        assert VibeURI(value).scope == scope
