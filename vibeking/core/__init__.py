# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Core context abstractions for VibeKing."""

from importlib import import_module
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from vibeking.core.building_tree import BuildingTree
    from vibeking.core.context import Context, ContextType, ResourceContentType
    from vibeking.core.directories import (
        PRESET_DIRECTORIES,
        DirectoryDefinition,
        DirectoryInitializer,
    )
    from vibeking.core.skill_loader import SkillLoader

_EXPORTS = {
    "BuildingTree": ("vibeking.core.building_tree", "BuildingTree"),
    "Context": ("vibeking.core.context", "Context"),
    "ContextType": ("vibeking.core.context", "ContextType"),
    "ResourceContentType": ("vibeking.core.context", "ResourceContentType"),
    "SkillLoader": ("vibeking.core.skill_loader", "SkillLoader"),
    "DirectoryDefinition": ("vibeking.core.directories", "DirectoryDefinition"),
    "PRESET_DIRECTORIES": ("vibeking.core.directories", "PRESET_DIRECTORIES"),
    "DirectoryInitializer": ("vibeking.core.directories", "DirectoryInitializer"),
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
    # Context
    "Context",
    "ContextType",
    "ResourceContentType",
    # Tree
    "BuildingTree",
    # Skill
    "SkillLoader",
    # Directories
    "DirectoryDefinition",
    "PRESET_DIRECTORIES",
    "DirectoryInitializer",
]
