# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Persistence contract for expiry scheduling."""

from __future__ import annotations

from typing import Literal, Protocol, Sequence

from .api import ExpiryRegistration, ExpiryRegistrationResult
from .models import (
    BucketItem,
    BucketPage,
    BucketRef,
    Claim,
    ItemMetadata,
    NamespaceSpec,
    OwnerRole,
    OwnerToken,
    PublishResult,
    RegistryCursor,
    RegistryPage,
    ShardWindow,
    SourceCursor,
    SourcePage,
)


class ExpiryStore(Protocol):
    """Persistence contract for expiry scheduling.

    The Protocol only constrains how it is called and provides no shared implementation. The Redis
    and SQLite backends must each guarantee atomic publish, claim and lease operations.
    """

    # Lifecycle and namespace validation. Shard parameters in a namespace are immutable once created.
    async def open(self) -> None: ...

    async def close(self) -> None: ...

    async def ensure_namespace(self, spec: NamespaceSpec) -> None: ...

    # The enabled state of a lazy consumer must be persisted so the consumer is restored after a restart.
    def consumer_enabled(self, item_type: str) -> bool: ...

    async def enable_consumer(self, item_type: str) -> None: ...

    # Report entry point: source stores the expiry time, metadata stores the resource identity the callback needs.
    async def ensure_metadata(self, item_id: str, task: ExpiryRegistration) -> None: ...

    async def read_metadata(self, item_id: str) -> ItemMetadata | None: ...

    async def upsert_resource(
        self, shard_id: int, item_id: str, task: ExpiryRegistration
    ) -> ExpiryRegistrationResult: ...

    async def snapshot_gc(
        self,
        shard_id: int,
        item_id: str,
        operation: Literal["report", "begin", "complete", "failed"],
        value: int = 0,
    ) -> int: ...

    async def unregister_resource(
        self,
        shard_id: int,
        item_id: str,
        *,
        delete_metadata: bool = True,
    ) -> None: ...

    # The publisher advances per shard and per minute. Publishing a bucket and advancing progress must be atomic.
    async def read_progress(self, shard_id: int) -> int: ...

    async def read_scan_window(self, shard_id: int) -> ShardWindow: ...

    async def read_source_page(
        self,
        shard_id: int,
        *,
        lower_exclusive_ms: int,
        upper_inclusive_ms: int,
        after: SourceCursor | None,
        limit: int,
    ) -> SourcePage: ...

    async def reset_unpublished_minute(
        self,
        owner: OwnerToken,
        *,
        minute_ms: int,
        expected_progress_ms: int,
        item_types: Sequence[str],
    ) -> None: ...

    async def stage_items(
        self, owner: OwnerToken, bucket: BucketRef, item_ids: Sequence[str]
    ) -> None: ...

    async def publish_minute(
        self,
        owner: OwnerToken,
        *,
        expected_progress_ms: int,
        minute_ms: int,
        buckets: Sequence[BucketRef],
    ) -> PublishResult: ...

    async def cleanup_source_page(
        self, shard_id: int, through_ms: int, *, limit: int
    ) -> int: ...

    async def read_registry_page(
        self, shard_id: int, *, after: RegistryCursor | None, limit: int
    ) -> RegistryPage: ...

    # Time must come from the backend's consistent clock; Redis uses server time, SQLite uses host time.
    async def read_time_ms(self) -> int: ...

    # Consumers claim, retry or ack bucket items via CAS so concurrent processes do not modify state twice.
    async def read_bucket_page(
        self,
        bucket: BucketRef,
        *,
        attempt: int,
        limit: int,
    ) -> BucketPage: ...

    async def defer_registration(
        self,
        owner: OwnerToken,
        bucket: BucketRef,
        *,
        next_poll_at_ms: int,
    ) -> bool: ...

    async def claim(
        self,
        bucket: BucketRef,
        item: BucketItem,
        *,
        attempt: int,
        started_at_seconds: int,
    ) -> Claim | None: ...

    async def advance_retry(self, claim: Claim) -> bool: ...

    async def ack(self, claim: Claim) -> bool: ...

    async def remove_registration_if_empty(self, bucket: BucketRef) -> bool: ...

    # Shard lease: only the process holding the same token may renew, verify or release the owner.
    async def try_acquire_owner(
        self,
        role: OwnerRole,
        shard_id: int,
        token: str,
        ttl_seconds: int,
        *,
        item_type: str | None = None,
    ) -> OwnerToken | None: ...

    async def renew_owner(self, owner: OwnerToken, ttl_seconds: int) -> OwnerToken | None: ...

    async def release_owner(self, owner: OwnerToken) -> bool: ...
