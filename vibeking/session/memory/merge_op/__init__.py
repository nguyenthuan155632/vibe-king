# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""
Merge operation implementations.
"""

from vibeking.session.memory.merge_op.base import (
    DeleteBlock,
    FieldType,
    MergeOp,
    MergeOpBase,
    SearchReplaceBlock,
    StrPatch,
)
from vibeking.session.memory.merge_op.factory import MergeOpFactory
from vibeking.session.memory.merge_op.immutable import ImmutableOp
from vibeking.session.memory.merge_op.patch import PatchOp
from vibeking.session.memory.merge_op.patch_handler import (
    PatchParseError,
    apply_str_patch,
)
from vibeking.session.memory.merge_op.replace import ReplaceOp
from vibeking.session.memory.merge_op.sum import SumOp

__all__ = [
    "MergeOp",
    "MergeOpBase",
    "FieldType",
    "DeleteBlock",
    "SearchReplaceBlock",
    "StrPatch",
    "PatchOp",
    "ReplaceOp",
    "SumOp",
    "ImmutableOp",
    "MergeOpFactory",
    "PatchParseError",
    "apply_str_patch",
]
