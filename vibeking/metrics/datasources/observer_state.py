# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0

from __future__ import annotations

from typing import Any

from vibeking.metrics.core.base import ReadEnvelope
from vibeking_cli.utils import run_async

from .base import DomainStatsMetricDataSource, StateMetricDataSource
from .vectordb import VectorDBEventDataSource


class ObserverStateDataSource(DomainStatsMetricDataSource):
    """
    Read observer-backed component objects from the in-memory debug service.

    The datasource does not compute health itself; it exposes the raw observer component objects
    so downstream collectors can derive health and error counts consistently.
    """

    def __init__(self, *, service: Any = None) -> None:
        """
        Store the optional service object used to reach the in-memory debug observer.

        Passing `service=None` keeps the datasource usable in tests and degraded environments
        where the debug service is intentionally absent.
        """
        self._service = service

    def read_component_states(self) -> ReadEnvelope[dict[str, Any]]:
        """
        Read the current observer component objects exposed by the debug service.

        Returns:
            A mapping of component names to observer-backed objects, or an empty mapping when
            the debug observer is not currently available.
        """

        def _read() -> dict[str, Any]:
            observer = None
            if self._service is not None:
                observer = getattr(getattr(self._service, "debug", None), "observer", None)
            if observer is None:
                return {}
            components = {
                self.normalize_str("queue"): observer.queue,
                self.normalize_str("models"): observer.models,
                self.normalize_str("lock"): observer.lock,
                self.normalize_str("retrieval"): observer.retrieval,
            }
            config = getattr(self._service, "_config", None)
            if config is None or config.storage.vectordb is not None:
                try:
                    components[self.normalize_str("vectordb")] = observer.vectordb(ctx=None)
                except Exception:
                    components[self.normalize_str("vectordb")] = None
            return self.as_dict(components)

        return self.safe_read(_read, default={})


class VectorDBStateDataSource(StateMetricDataSource):
    """
    Read health and size signals from the active VectorDB manager, when available.

    The datasource composes multiple best-effort reads into a single tuple so collectors can emit
    VectorDB health and vector-count gauges from one normalized snapshot.
    """

    def __init__(self, *, service: Any = None) -> None:
        """Store the optional service object used to resolve the active VectorDB manager."""
        self._service = service

    def read_vectordb_state(self) -> ReadEnvelope[tuple[str, bool, int]]:
        """
        Read the collection name, health status, and approximate row count for VectorDB.

        Returns:
            A tuple of `(collection_name, healthy, count)`. Missing services or failures fall
            back to safe default values so metrics collection remains best-effort.
        """
        vectordb = None
        if self._service is not None:
            vectordb = getattr(self._service, "_vectordb_manager", None) or getattr(
                self._service, "vectordb", None
            )
        if vectordb is None:
            return ReadEnvelope(
                ok=False,
                value=("default", False, 0),
                error_type="NotAvailable",
                error_message="vectordb manager missing",
            )

        collection = self.normalize_str(
            getattr(vectordb, "collection_name", "default"), default="default"
        )
        with VectorDBEventDataSource.suppress_operations():
            ok_env = self.safe_read_async(
                lambda: vectordb.health_check(),
                default=False,
                runner=run_async,
            )
            count_env = self.safe_read_async(
                lambda: vectordb.count(filter=None, ctx=None),
                default=0,
                runner=run_async,
            )
        ok = bool(ok_env.value)
        count = self.as_int(count_env.value, default=0)
        envelope_ok = bool(ok_env.ok and count_env.ok)
        return ReadEnvelope(
            ok=envelope_ok,
            value=(collection, ok, count),
            error_type=ok_env.error_type or count_env.error_type,
            error_message=ok_env.error_message or count_env.error_message,
        )
