# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""
Service layer for VibeKing.

Provides business logic decoupled from transport layer,
enabling reuse across HTTP Server and CLI.
"""

from importlib import import_module
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from vibeking.service.core import VibeKingService
    from vibeking.service.debug_service import ComponentStatus, DebugService, SystemStatus
    from vibeking.service.fs_service import FSService
    from vibeking.service.pack_service import PackService
    from vibeking.service.resource_service import ResourceService
    from vibeking.service.search_service import SearchService
    from vibeking.service.session_service import SessionService

_EXPORTS = {
    "VibeKingService": ("vibeking.service.core", "VibeKingService"),
    "ComponentStatus": ("vibeking.service.debug_service", "ComponentStatus"),
    "DebugService": ("vibeking.service.debug_service", "DebugService"),
    "SystemStatus": ("vibeking.service.debug_service", "SystemStatus"),
    "FSService": ("vibeking.service.fs_service", "FSService"),
    "PackService": ("vibeking.service.pack_service", "PackService"),
    "ResourceService": ("vibeking.service.resource_service", "ResourceService"),
    "SearchService": ("vibeking.service.search_service", "SearchService"),
    "SessionService": ("vibeking.service.session_service", "SessionService"),
}


def __getattr__(name: str) -> Any:
    try:
        module_name, attr_name = _EXPORTS[name]
    except KeyError as exc:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}") from exc

    value = getattr(import_module(module_name), attr_name)
    globals()[name] = value
    return value


def __dir__() -> list[str]:
    return sorted(list(globals().keys()) + list(__all__))


__all__ = [
    "VibeKingService",
    "ComponentStatus",
    "DebugService",
    "SystemStatus",
    "FSService",
    "PackService",
    "SearchService",
    "ResourceService",
    "SessionService",
]
