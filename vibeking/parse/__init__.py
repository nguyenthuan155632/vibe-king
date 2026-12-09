# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Document parsers and their public lazy exports."""

from __future__ import annotations

from importlib import import_module
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from vibeking.core.building_tree import BuildingTree
    from vibeking.parse.base import NodeType, ParseResult, ResourceNode, create_parse_result
    from vibeking.parse.directory_scan import (
        CLASS_PROCESSABLE,
        CLASS_UNSUPPORTED,
        ClassifiedFile,
        DirectoryScanResult,
        scan_directory,
    )
    from vibeking.parse.mode import ParseMode, ParseModeInput
    from vibeking.parse.parsers.base_parser import BaseParser
    from vibeking.parse.parsers.html import HTMLParser
    from vibeking.parse.parsers.markdown import MarkdownParser
    from vibeking.parse.parsers.pdf import PDFParser
    from vibeking.parse.parsers.text import TextParser
    from vibeking.parse.tree_builder import TreeBuilder
    from vibeking.parse.vlm import VLMProcessor

_EXPORTS = {
    "BaseParser": ("vibeking.parse.parsers.base_parser", "BaseParser"),
    "ResourceNode": ("vibeking.parse.base", "ResourceNode"),
    "NodeType": ("vibeking.parse.base", "NodeType"),
    "ParseResult": ("vibeking.parse.base", "ParseResult"),
    "create_parse_result": ("vibeking.parse.base", "create_parse_result"),
    "TextParser": ("vibeking.parse.parsers.text", "TextParser"),
    "MarkdownParser": ("vibeking.parse.parsers.markdown", "MarkdownParser"),
    "PDFParser": ("vibeking.parse.parsers.pdf", "PDFParser"),
    "HTMLParser": ("vibeking.parse.parsers.html", "HTMLParser"),
    "TreeBuilder": ("vibeking.parse.tree_builder", "TreeBuilder"),
    "BuildingTree": ("vibeking.core.building_tree", "BuildingTree"),
    "VLMProcessor": ("vibeking.parse.vlm", "VLMProcessor"),
    "CLASS_PROCESSABLE": ("vibeking.parse.directory_scan", "CLASS_PROCESSABLE"),
    "CLASS_UNSUPPORTED": ("vibeking.parse.directory_scan", "CLASS_UNSUPPORTED"),
    "ClassifiedFile": ("vibeking.parse.directory_scan", "ClassifiedFile"),
    "DirectoryScanResult": ("vibeking.parse.directory_scan", "DirectoryScanResult"),
    "scan_directory": ("vibeking.parse.directory_scan", "scan_directory"),
    "ParseMode": ("vibeking.parse.mode", "ParseMode"),
    "ParseModeInput": ("vibeking.parse.mode", "ParseModeInput"),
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
    "BaseParser",
    "ResourceNode",
    "NodeType",
    "ParseResult",
    "create_parse_result",
    "TextParser",
    "MarkdownParser",
    "PDFParser",
    "HTMLParser",
    "TreeBuilder",
    "BuildingTree",
    "VLMProcessor",
    "CLASS_PROCESSABLE",
    "CLASS_UNSUPPORTED",
    "ClassifiedFile",
    "DirectoryScanResult",
    "scan_directory",
    "ParseMode",
    "ParseModeInput",
]
