# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0

"""Tests for common Vibe URI boundary validation."""

import pytest

from vibeking.core.uri_validation import validate_vibe_uri
from vibeking_cli.exceptions import InvalidURIError


@pytest.mark.parametrize(
    "uri",
    [
        "vibe://resources/docs",
        "vibe://agent/skills/demo/SKILL.md",
        "vibe://system/memory",
        "vibe://",
        "vibe://~",
        "vibe://~/memories/x",
    ],
)
def test_validate_vibe_uri_accepts_supported_forms(uri: str):
    assert validate_vibe_uri(uri) == uri.strip()


@pytest.mark.parametrize(
    "uri",
    [
        "",
        "   ",
        "vibe:/resources/docs",
        "resources/docs",
        "/resources/docs",
        "s3://bucket/key",
        "https://example.com/doc.md",
        "vibe://unsupported/doc.md",
        "vibe://temp/generated",
        "vibe://queue/tasks",
    ],
)
def test_validate_vibe_uri_rejects_invalid_or_unsupported_forms(uri: str):
    with pytest.raises(InvalidURIError):
        validate_vibe_uri(uri)


def test_validate_vibe_uri_reports_explicit_scheme_requirement():
    with pytest.raises(InvalidURIError) as exc_info:
        validate_vibe_uri("ssd")

    message = str(exc_info.value)
    assert "vibe://" in message
    assert "temp" not in message
    assert "queue" not in message
    assert "frozenset" not in message


def test_validate_vibe_uri_hides_home_alias_in_public_scope_list():
    with pytest.raises(InvalidURIError) as exc_info:
        validate_vibe_uri("vibe://temp/generated")

    reason = exc_info.value.details["reason"]
    scope_list = reason.split("Must be one of:", 1)[1]
    assert "resources" in scope_list
    # The home alias is accepted but never advertised in the public scope list.
    assert "~" not in scope_list

    with pytest.raises(InvalidURIError) as exc_info:
        validate_vibe_uri("vibe://", allowed_scopes={"resources"})

    reason = exc_info.value.details["reason"]
    assert reason.startswith("URI must include one of:")
    assert "~" not in reason


def test_validate_vibe_uri_supports_internal_and_operation_scopes():
    assert validate_vibe_uri("vibe://temp/generated", allow_internal=True)

    with pytest.raises(InvalidURIError) as exc_info:
        validate_vibe_uri("vibe://user/memories", allowed_scopes={"resources"})

    message = str(exc_info.value)
    assert "resources" in message
    assert "user" in message
    assert "temp" not in message
    assert "queue" not in message

    with pytest.raises(InvalidURIError, match="Invalid scope"):
        validate_vibe_uri(
            "vibe://invalid_scope/doc",
            allowed_scopes={"invalid_scope"},
        )


def test_validate_vibe_uri_hides_home_alias_for_unknown_scopes():
    # Unknown scopes fail at the parser, whose message also enumerates scopes.
    with pytest.raises(InvalidURIError) as exc_info:
        validate_vibe_uri("vibe://bogus/x")

    reason = exc_info.value.details["reason"]
    assert "~" not in reason.split("Must be one of:", 1)[1]


def test_validate_vibe_uri_rejects_home_alias_for_restricted_scopes():
    with pytest.raises(InvalidURIError) as exc_info:
        validate_vibe_uri("vibe://~", allowed_scopes={"resources"})

    reason = exc_info.value.details["reason"]
    assert reason.startswith("Invalid scope '~'")
    # Only the echoed offending scope may mention '~'; the advertised list must not.
    scope_list = reason.split("Must be one of:", 1)[1]
    assert "resources" in scope_list
    assert "~" not in scope_list
