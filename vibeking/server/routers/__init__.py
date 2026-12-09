# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""VibeKing HTTP Server routers."""

from vibeking.server.routers.acl import router as acl_router
from vibeking.server.routers.admin import router as admin_router
from vibeking.server.routers.agent_evolution import router as agent_evolution_router
from vibeking.server.routers.compile import router as compile_router
from vibeking.server.routers.console import router as console_router
from vibeking.server.routers.content import router as content_router
from vibeking.server.routers.debug import router as debug_router
from vibeking.server.routers.filesystem import router as filesystem_router
from vibeking.server.routers.mcps import router as mcps_router
from vibeking.server.routers.metrics import router as metrics_router
from vibeking.server.routers.observer import router as observer_router
from vibeking.server.routers.vibeking_assets import router as vibeking_assets_router
from vibeking.server.routers.pack import router as pack_router
from vibeking.server.routers.privacy_configs import router as privacy_configs_router
from vibeking.server.routers.resources import router as resources_router
from vibeking.server.routers.rules import router as rules_router
from vibeking.server.routers.search import router as search_router
from vibeking.server.routers.sessions import router as sessions_router
from vibeking.server.routers.skills import router as skills_router
from vibeking.server.routers.snapshot import router as snapshot_router
from vibeking.server.routers.stats import router as stats_router
from vibeking.server.routers.system import router as system_router
from vibeking.server.routers.tasks import router as tasks_router
from vibeking.server.routers.user_settings import router as user_settings_router
from vibeking.server.routers.watches import router as watches_router
from vibeking.server.routers.webdav import router as webdav_router

__all__ = [
    "acl_router",
    "admin_router",
    "agent_evolution_router",
    "compile_router",
    "system_router",
    "resources_router",
    "rules_router",
    "filesystem_router",
    "content_router",
    "console_router",
    "search_router",
    "sessions_router",
    "skills_router",
    "snapshot_router",
    "stats_router",
    "pack_router",
    "privacy_configs_router",
    "debug_router",
    "mcps_router",
    "metrics_router",
    "observer_router",
    "vibeking_assets_router",
    "tasks_router",
    "user_settings_router",
    "watches_router",
    "webdav_router",
]
