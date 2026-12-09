# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""VibeKing HTTP client compatibility exports."""

from vibeking_cli.client.http import AsyncHTTPClient
from vibeking_cli.client.sync_http import SyncHTTPClient

__all__ = [
    "AsyncHTTPClient",
    "SyncHTTPClient",
]
