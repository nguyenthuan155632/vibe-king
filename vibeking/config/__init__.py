# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Runtime configuration system.

Separates configuration *storage/awareness* (:mod:`vibeking.config.source`)
from configuration *merge/publish/invalidation* (:class:`RuntimeConfigManager`).

Cluster and account are two independent Pydantic models: cluster fields live on
``VibeKingConfig`` and account fields on :class:`AccountConfig`. A field's
scope is decided by which model declares it. Business code should resolve
defaults from the independently published models. The manager's declarative
whole-section fallback remains only for compatibility with existing fields.
"""

from vibeking.config.account_config import AccountConfig
from vibeking.config.assembly import build_config_source, resolve_config_source_settings
from vibeking.config.manager import (
    AccountCandidateContext,
    AccountCandidateValidator,
    ConfigChangeConsumer,
    ConfigChangeEvent,
    ConfigChangeReason,
    RuntimeConfigManager,
)
from vibeking.config.merge import apply_three_state_patch, diff_sections
from vibeking.config.scope import ConfigScope, ScopeKind
from vibeking.config.source import (
    ConfigSource,
    ConfigSourceContext,
    FileConfigSource,
    MemoryConfigSource,
    Mutate,
    create_config_source,
    register_config_source,
)
from vibeking.config.validate import ConfigPatchError, validate_patch
from vibeking_cli.utils.config.vibe_king_config import RuntimeConfigSettings

__all__ = [
    "AccountConfig",
    "AccountCandidateContext",
    "AccountCandidateValidator",
    "ConfigChangeConsumer",
    "ConfigChangeEvent",
    "ConfigChangeReason",
    "ConfigPatchError",
    "ConfigScope",
    "ConfigSource",
    "ConfigSourceContext",
    "FileConfigSource",
    "MemoryConfigSource",
    "Mutate",
    "RuntimeConfigManager",
    "RuntimeConfigSettings",
    "ScopeKind",
    "apply_three_state_patch",
    "build_config_source",
    "create_config_source",
    "diff_sections",
    "register_config_source",
    "resolve_config_source_settings",
    "validate_patch",
]
