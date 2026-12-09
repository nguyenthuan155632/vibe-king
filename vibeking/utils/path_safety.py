# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Shared helpers for safe user-supplied path handling."""

import re
from urllib.parse import unquote

from vibeking_cli.utils.uri import VibeURI

_UNSAFE_REL_PATH_RE = re.compile(r"(^|[\\/])\.\.($|[\\/])")
_WINDOWS_DRIVE_RE = re.compile(r"^[A-Za-z]:")


def _reject_encoded_path_escape(path: str) -> None:
    # Raw backslashes are accepted as Windows separators and normalized by
    # ``sanitize_relative_vibe_path``. Decode only after splitting on both
    # raw separator forms so encoded separators cannot create a new segment.
    for segment in path.replace("\\", "/").split("/"):
        decoded = unquote(segment)
        if decoded != segment and (
            decoded in {".", ".."} or "/" in decoded or "\\" in decoded
        ):
            raise ValueError(f"Unsafe relative path rejected: {path}")


def sanitize_relative_vibe_path(rel_path: str) -> str:
    """Normalize a relative path for use inside Vibe URI paths.

    The returned path always uses forward slashes. Absolute paths, Windows
    drive-prefixed paths, and parent-directory traversal are rejected with
    OS-independent checks.
    """
    if not rel_path:
        raise ValueError(f"Unsafe relative path rejected: {rel_path!r}")
    if rel_path.startswith("/") or rel_path.startswith("\\"):
        raise ValueError(f"Unsafe relative path rejected: {rel_path}")
    if _WINDOWS_DRIVE_RE.match(rel_path):
        raise ValueError(f"Unsafe relative path rejected: {rel_path}")
    if _UNSAFE_REL_PATH_RE.search(rel_path):
        raise ValueError(f"Unsafe relative path rejected: {rel_path}")
    _reject_encoded_path_escape(rel_path)
    return rel_path.replace("\\", "/")


def normalize_storage_path_segments(path: str) -> str:
    """Apply storage naming to whitespace-bearing segments of a slash-separated path."""
    return "/".join(
        VibeURI.sanitize_segment(segment)
        if any(character.isspace() for character in segment)
        else segment
        for segment in path.split("/")
    )


def validate_safe_vibe_uri_path(uri: str) -> str:
    """Validate a literal storage path, where ``#`` is part of the filename."""
    normalized = VibeURI(uri.strip()).uri.rstrip("/")
    if "?" in normalized:
        raise ValueError(f"Unsafe Vibe URI path rejected: {uri}")
    path = normalized[len(f"{VibeURI.SCHEME}://") :]
    if not path:
        return normalized
    safe_path = sanitize_relative_vibe_path(path)
    if safe_path != path:
        raise ValueError(f"Unsafe Vibe URI path rejected: {uri}")
    return normalized


def normalize_storage_target_uri(uri: str) -> str:
    """Return a safe Vibe URI with whitespace-bearing path segments sanitized."""
    normalized = validate_safe_vibe_uri_path(uri)
    prefix = f"{VibeURI.SCHEME}://"
    path = normalized[len(prefix) :]
    return f"{prefix}{normalize_storage_path_segments(path)}"


def safe_join_vibe_uri(base_uri: str, rel_path: str) -> str:
    """Join a Vibe URI base with a sanitized relative child path."""
    safe_rel_path = sanitize_relative_vibe_path(rel_path)
    return VibeURI(base_uri).join(safe_rel_path).uri
