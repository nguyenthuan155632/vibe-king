# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: Apache-2.0
"""Tests for shared Vibe URI namespace/content classification."""

import re

import pytest

from vibeking.core.namespace import (
    NamespaceShapeError,
    canonical_session_uri,
    classify_uri,
    context_type_for_uri,
    is_content_root_uri,
    is_session_uri,
    owner_space_for_uri,
    resolve_request_uri,
    resolve_uri,
    visible_roots,
)
from vibeking.core.uri_validation import (
    validate_content_target_uri,
    validate_request_vibe_uri,
)
from vibeking.server.identity import RequestContext, Role
from vibeking_cli.exceptions import InvalidURIError
from vibeking_cli.session.user_id import UserIdentifier


def test_context_type_for_uri_uses_path_segments():
    assert context_type_for_uri("vibe://system") == "resource"
    assert context_type_for_uri("vibe://system/memory/memory_templates") == "resource"
    assert context_type_for_uri("vibe://user/alice/memories/entities/m1.md") == "memory"
    assert context_type_for_uri("vibe://user/memories/entities/m1.md") == "resource"
    assert context_type_for_uri("vibe://user/alice/skills/demo") == "skill"
    assert context_type_for_uri("vibe://user/skills/demo") == "resource"
    assert (
        context_type_for_uri(
            "vibe://user/support_bot/peers/web-visitor-alice/memories/profile.md"
        )
        == "memory"
    )
    assert (
        context_type_for_uri("vibe://user/support_bot/peers/web-visitor-alice/resources/faq.md")
        == "resource"
    )
    assert context_type_for_uri("vibe://agent/tools/memories/guide.md") == "resource"
    assert context_type_for_uri("vibe://agent/workflows/skills/demo.md") == "resource"
    assert context_type_for_uri("vibe://agent/skills") == "skill"
    assert context_type_for_uri("vibe://agent/skills/demo") == "skill"
    assert context_type_for_uri("vibe://resources/memories-report.md") == "resource"
    assert context_type_for_uri("vibe://user/alice/resources/skills-report.md") == "resource"
    assert context_type_for_uri("vibe://resources/system/guide.md") == "resource"


def test_system_namespace_detection_uses_scope_segment():
    assert classify_uri("vibe://system/memory").is_system
    assert resolve_uri("vibe://system/memory").scope == "system"
    assert not classify_uri("vibe://resources/system").is_system


@pytest.mark.parametrize("segment", ["example-skills", "global"])
def test_system_compile_skill_namespaces(segment):
    root = f"vibe://system/compile/{segment}"
    assert classify_uri(root).is_system
    assert classify_uri(root).is_skill_namespace
    assert not classify_uri(root).is_skill_root
    assert classify_uri(f"{root}/demo").is_skill_root
    assert classify_uri(f"{root}/demo/SKILL.md").is_skill
    assert not classify_uri(f"{root}/demo/references").is_skill_root


@pytest.mark.parametrize(
    "uri",
    [
        "vibe://system/global/demo",
        "vibe://system/compile/global-other/demo",
        "vibe://resources/system/compile/global/demo",
    ],
)
def test_system_compile_skill_detection_requires_exact_path_segments(uri):
    assert not classify_uri(uri).is_skill


def test_peer_content_target_uri_rejects_invalid_peer_id():
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="support_bot"),
        role=Role.USER,
    )

    with pytest.raises(InvalidURIError, match="Invalid peer_id"):
        validate_content_target_uri(
            "vibe://user/support_bot/peers/web+visitor+alice/resources/demo",
            ctx,
            kind="resource",
        )


def test_user_content_target_uri_rejects_invalid_user_id():
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="support_bot"),
        role=Role.ROOT,
    )

    with pytest.raises(InvalidURIError, match="Invalid user_id"):
        validate_content_target_uri(
            "vibe://user/team:alice/resources/demo",
            ctx,
            kind="resource",
        )


def test_exact_memory_and_skill_root_detection():
    assert classify_uri("vibe://user/alice/memories/preferences/prefs.md").is_memory
    assert classify_uri("vibe://user/alice/memories").is_memory_root
    assert not classify_uri("vibe://user/memories").is_memory_root
    assert not classify_uri("vibe://user/alice/memories/preferences").is_memory_root

    assert classify_uri("vibe://user/alice/skills/demo/SKILL.md").is_skill
    assert classify_uri("vibe://user/alice/skills/demo").is_skill_root
    assert not classify_uri("vibe://user/skills/demo").is_skill_root
    assert classify_uri("vibe://agent/skills").is_skill_namespace
    assert classify_uri("vibe://agent/skills/demo").is_skill_root
    assert classify_uri(
        "vibe://system/compile/example-skills"
    ).is_skill_namespace
    assert classify_uri(
        "vibe://system/compile/example-skills/llm-wiki"
    ).is_skill_root
    assert classify_uri(
        "vibe://system/compile/example-skills/llm-wiki/SKILL.md"
    ).is_skill
    assert not classify_uri("vibe://system/compile").is_skill
    assert not classify_uri(
        "vibe://system/compile/example-skills/llm-wiki/references"
    ).is_skill_root
    assert not classify_uri("vibe://user/alice/skills").is_skill_root
    assert not classify_uri("vibe://user/alice/skills/demo/assets").is_skill_root


def test_shared_agent_skill_target_has_no_user_owner_or_peer_filter():
    assert owner_space_for_uri("vibe://user/alice/memories") == "alice"
    assert owner_space_for_uri("vibe://user/alice/skills/demo") == "alice"
    assert owner_space_for_uri("vibe://resources/readme.md") == ""

    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="support_bot"),
        role=Role.ADMIN,
        actor_peer_id="workspace-test-peer",
    )
    for uri in ("vibe://agent/skills", "vibe://agent/skills/demo"):
        assert validate_content_target_uri(uri, ctx, kind="skill") == uri
        assert owner_space_for_uri(uri) == ""


def test_session_uri_helpers_use_user_namespace():
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="alice"),
        role=Role.USER,
    )

    assert canonical_session_uri(ctx) == "vibe://user/alice/sessions"
    assert canonical_session_uri(ctx, "s1") == "vibe://user/alice/sessions/s1"
    assert resolve_uri("vibe://user/sessions/s1").uri == "vibe://user/sessions/s1"
    # The uid-less 'sessions' shorthand no longer expands; it fails closed with a
    # hint pointing at the '~' home alias.
    with pytest.raises(NamespaceShapeError, match=re.escape("vibe://~/sessions/s1")):
        resolve_request_uri("vibe://user/sessions/s1", ctx)
    assert is_session_uri("vibe://user/alice/sessions/s1")
    assert not is_session_uri("vibe://user/sessions/s1")
    roots = visible_roots(ctx)
    assert "vibe://user/alice" in roots
    assert "vibe://agent" in roots


def test_request_boundary_rejects_reserved_user_root_shorthand():
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="alice"),
        role=Role.USER,
    )

    with pytest.raises(NamespaceShapeError, match=re.escape("vibe://~/resources")):
        resolve_request_uri("vibe://user/resources", ctx)
    with pytest.raises(NamespaceShapeError, match=re.escape("vibe://~/resources/docs")):
        resolve_request_uri("vibe://user/resources/docs", ctx)
    with pytest.raises(InvalidURIError, match=re.escape("vibe://~/resources")):
        validate_content_target_uri(
            "vibe://user/resources",
            ctx,
            kind="resource",
            field_name="parent",
        )
    # Account-shared resources are untouched by the removal.
    assert (
        validate_content_target_uri(
            "vibe://resources/docs/",
            ctx,
            kind="resource",
            field_name="parent",
        )
        == "vibe://resources/docs"
    )
    assert resolve_uri("vibe://user/alice/resources").uri == "vibe://user/alice/resources"
    # Self-id escape: a caller literally named 'resources' keeps the literal URI
    # as their own canonical root.
    collision_ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="resources"),
        role=Role.USER,
    )
    assert (
        resolve_request_uri("vibe://user/resources", collision_ctx)
        == "vibe://user/resources"
    )
    admin_ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="admin"),
        role=Role.ADMIN,
    )
    with pytest.raises(NamespaceShapeError, match=re.escape("vibe://~/resources")):
        resolve_request_uri("vibe://user/resources", admin_ctx)
    with pytest.raises(NamespaceShapeError, match=re.escape("vibe://~/skills")):
        resolve_request_uri("vibe://user/skills", admin_ctx)
    # ROOT requests resolve only the unambiguous '~' alias, so this literal parse stands.
    root_ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="root-actor"),
        role=Role.ROOT,
    )
    assert (
        resolve_request_uri("vibe://user/resources", root_ctx)
        == "vibe://user/resources"
    )
    assert is_content_root_uri("vibe://resources", kind="resource")


@pytest.mark.parametrize(
    "segment", ["memories", "resources", "skills", "peers", "privacy", "sessions"]
)
@pytest.mark.parametrize("role", [Role.USER, Role.ADMIN])
def test_reserved_user_root_shorthand_rejection_message(segment, role):
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="alice"),
        role=role,
    )

    with pytest.raises(NamespaceShapeError) as excinfo:
        resolve_request_uri(f"vibe://user/{segment}", ctx)
    message = str(excinfo.value)
    assert f"vibe://~/{segment}" in message
    assert f"vibe://user/{{user_id}}/{segment}" in message

    with pytest.raises(NamespaceShapeError) as nested:
        resolve_request_uri(f"vibe://user/{segment}/nested/leaf.md", ctx)
    nested_message = str(nested.value)
    assert f"vibe://~/{segment}/nested/leaf.md" in nested_message
    assert f"vibe://user/{{user_id}}/{segment}/nested/leaf.md" in nested_message


def test_bare_user_uri_stays_the_user_space_container():
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="alice"),
        role=Role.USER,
    )

    assert resolve_request_uri("vibe://user", ctx) == "vibe://user"
    assert resolve_request_uri("vibe://user/", ctx) == "vibe://user"
    assert resolve_uri("vibe://user").is_container is True
    assert resolve_uri("vibe://user").owner_user_id is None


def test_unreserved_user_root_segment_keeps_canonical_meaning():
    # The generic namespace parser stays canonical-first for user id segments: an
    # unreserved segment under vibe://user/ is a peer user id, never a shorthand.
    # The '~' home alias does not weaken that rule -- it is a reserved token that
    # cannot be a valid user id (see identifiers.validate_user_id), and it is only
    # recognized as segment 0, so it never competes with a canonical user segment.
    # Callers that expose a current-user workspace dialect (such as MCP) must still
    # opt into that policy at their boundary instead of guessing from file
    # extensions or server state.
    assert resolve_uri("vibe://user/notes/todo.md").uri == "vibe://user/notes/todo.md"
    assert (
        resolve_uri("vibe://user/bob/zeus-persona.md").uri
        == "vibe://user/bob/zeus-persona.md"
    )
    # A valid canonical user id may itself end in a common file extension.
    assert (
        resolve_uri("vibe://user/writer.md/memories/profile.md").uri
        == "vibe://user/writer.md/memories/profile.md"
    )
    assert (
        resolve_uri("vibe://user/alice.smith/memories/preferences/p.md").uri
        == "vibe://user/alice.smith/memories/preferences/p.md"
    )
    assert (
        resolve_uri("vibe://user/bob@corp.com/resources/r.md").uri
        == "vibe://user/bob@corp.com/resources/r.md"
    )
    # The current user's own canonical form remains unchanged.
    assert (
        resolve_uri("vibe://user/alice/notes/todo.md").uri
        == "vibe://user/alice/notes/todo.md"
    )


def test_home_alias_expands_to_current_user_root_at_request_boundary():
    for role in (Role.USER, Role.ADMIN, Role.ROOT):
        ctx = RequestContext(
            user=UserIdentifier(account_id="acct", user_id="alice"),
            role=role,
        )

        assert resolve_request_uri("vibe://~", ctx) == "vibe://user/alice"
        assert resolve_request_uri("vibe://~/", ctx) == "vibe://user/alice"
        assert (
            resolve_request_uri("vibe://~/memories/preferences/p.md", ctx)
            == "vibe://user/alice/memories/preferences/p.md"
        )
        assert (
            resolve_request_uri("vibe://~/resources/docs/", ctx)
            == "vibe://user/alice/resources/docs"
        )
        assert (
            validate_request_vibe_uri("vibe://~/resources/docs", ctx)
            == "vibe://user/alice/resources/docs"
        )

    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="alice"),
        role=Role.USER,
    )
    expanded = resolve_request_uri("vibe://~/memories", ctx)
    # The expanded alias is field-for-field identical to the explicit form.
    assert resolve_uri(expanded) == resolve_uri("vibe://user/alice/memories")
    assert context_type_for_uri(resolve_request_uri("vibe://~/memories/m.md", ctx)) == "memory"
    assert is_content_root_uri(resolve_request_uri("vibe://~/resources", ctx), kind="resource")
    assert (
        validate_content_target_uri("vibe://~/resources", ctx, kind="resource")
        == "vibe://user/alice/resources"
    )


def test_home_alias_fails_closed_without_request_context():
    # Every internal consumer of the canonical parser is protected the same way.
    with pytest.raises(NamespaceShapeError, match="Home alias URI is not canonical"):
        resolve_uri("vibe://~")
    with pytest.raises(NamespaceShapeError, match="Home alias URI is not canonical"):
        resolve_uri("vibe://~/x")
    assert not is_content_root_uri("vibe://~/resources", kind="resource")


def test_home_alias_is_only_recognized_as_first_segment():
    ctx = RequestContext(
        user=UserIdentifier(account_id="acct", user_id="alice"),
        role=Role.USER,
    )

    # '~' is not a valid user id, so it can never shadow a real user namespace.
    with pytest.raises(NamespaceShapeError, match="Invalid user_id"):
        resolve_request_uri("vibe://user/~/x", ctx)

    # Anywhere else it stays a literal path segment.
    assert resolve_request_uri("vibe://resources/~/x", ctx) == "vibe://resources/~/x"
    assert resolve_request_uri("vibe://user/alice/~/x", ctx) == "vibe://user/alice/~/x"
