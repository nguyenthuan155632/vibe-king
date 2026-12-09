# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Configuration constants for VibeKing."""

from pathlib import Path

DEFAULT_CONFIG_DIR = Path.home() / ".vibeking"
SYSTEM_CONFIG_DIR = Path("/etc/vibeking")

# =============================================================================
# All VibeKing Environment Variables
# =============================================================================

# Configuration file paths
VIBEKING_CONFIG_ENV = "VIBEKING_CONFIG_FILE"
VIBEKING_CLI_CONFIG_ENV = "VIBEKING_CLI_CONFIG_FILE"

# Prompt templates
VIBEKING_PROMPT_TEMPLATES_DIR_ENV = "VIBEKING_PROMPT_TEMPLATES_DIR"

# Server & Authentication & Identity
VIBEKING_ENABLE_RECORDER_ENV = "VIBEKING_ENABLE_RECORDER"
VIBEKING_ROOT_API_KEY_ENV = "VIBEKING_ROOT_API_KEY"
VIBEKING_API_KEY_ENV = "VIBEKING_API_KEY"
VIBEKING_ACCOUNT_ENV = "VIBEKING_ACCOUNT"
VIBEKING_USER_ENV = "VIBEKING_USER"

# Embedding & VLM
VIBEKING_EMBEDDING_API_KEY_ENV = "VIBEKING_EMBEDDING_API_KEY"
VIBEKING_VLM_API_KEY_ENV = "VIBEKING_VLM_API_KEY"
VIBEKING_ARK_API_KEY_ENV = "VIBEKING_ARK_API_KEY"

# Docker / Deployment
VIBEKING_URL_ENV = "VIBEKING_URL"
VIBEKING_BASE_URL_ENV = "VIBEKING_BASE_URL"
VIBEKING_WITH_BOT_ENV = "VIBEKING_WITH_BOT"
VIBEKING_CONSOLE_PORT_ENV = "VIBEKING_CONSOLE_PORT"
VIBEKING_CONSOLE_HOST_ENV = "VIBEKING_CONSOLE_HOST"

# Local server startup (for plugins)
VIBEKING_START_CONFIG_ENV = "VIBEKING_START_CONFIG"
VIBEKING_START_HOST_ENV = "VIBEKING_START_HOST"
VIBEKING_START_PORT_ENV = "VIBEKING_START_PORT"

# Python environment (for plugins)
VIBEKING_PYTHON_ENV = "VIBEKING_PYTHON"

# Build / Version
VIBEKING_VERSION_ENV = "VIBEKING_VERSION"

# =============================================================================
# Plugin-only Environment Variables
# (used by Claude Code Memory Plugin, OpenClaw Plugin, etc.)
# =============================================================================

VIBEKING_DEBUG_ENV = "VIBEKING_DEBUG"
VIBEKING_DEBUG_LOG_ENV = "VIBEKING_DEBUG_LOG"
VIBEKING_TIMEOUT_MS_ENV = "VIBEKING_TIMEOUT_MS"
VIBEKING_RECALL_LIMIT_ENV = "VIBEKING_RECALL_LIMIT"
VIBEKING_SCORE_THRESHOLD_ENV = "VIBEKING_SCORE_THRESHOLD"
VIBEKING_LOG_ROUTING_ENV = "VIBEKING_LOG_ROUTING"
VIBEKING_WRITE_CHECK_URI_ENV = "VIBEKING_WRITE_CHECK_URI"

# Plugin install environment variables
VIBEKING_INSTALL_YES_ENV = "VIBEKING_INSTALL_YES"
VIBEKING_UPGRADE_PLUGIN_ONLY_ENV = "VIBEKING_UPGRADE_PLUGIN_ONLY"
VIBEKING_ROLLBACK_LAST_UPGRADE_ENV = "VIBEKING_ROLLBACK_LAST_UPGRADE"
VIBEKING_ALLOW_BREAK_SYSTEM_PACKAGES_ENV = "VIBEKING_ALLOW_BREAK_SYSTEM_PACKAGES"
VIBEKING_INSTALL_LEGACY_HINT_ENV = "VIBEKING_INSTALL_LEGACY_HINT"
VIBEKING_REPO_ENV = "VIBEKING_REPO"

# Go environment variables (for plugins)
VIBEKING_GO_PATH_ENV = "VIBEKING_GO_PATH"
VIBEKING_GOPATH_ENV = "VIBEKING_GOPATH"
VIBEKING_GOPROXY_ENV = "VIBEKING_GOPROXY"

# =============================================================================
# Conversation-log ingest (vibeking-server ingest)
# =============================================================================

VIBEKING_INGEST_ENABLED_ENV = "VIBEKING_INGEST_ENABLED"
VIBEKING_INGEST_SERVER_URL_ENV = "VIBEKING_INGEST_SERVER_URL"
VIBEKING_INGEST_API_KEY_ENV = "VIBEKING_INGEST_API_KEY"

# Per-(harness, session) read-cursor state lives here (NEVER under tool-specific dirs).
DEFAULT_INGEST_STATE_DIR = DEFAULT_CONFIG_DIR / "ingest"

# =============================================================================
# Default filenames
# =============================================================================

DEFAULT_OV_CONF = "ov.conf"
DEFAULT_OVCLI_CONF = "ovcli.conf"
