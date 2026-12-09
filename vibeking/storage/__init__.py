# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Storage layer interfaces and implementations.

Heavy submodules (vectordb engine, adapters) are loaded lazily via
``__getattr__`` to avoid an import-lock deadlock that occurs when the
native C++ engine extension is loaded while ``storage/__init__`` is
still executing.
"""

from typing import TYPE_CHECKING

from vibeking.storage.errors import (
    CollectionNotFoundError,
    ConnectionError,
    DuplicateKeyError,
    RecordNotFoundError,
    SchemaError,
    StorageException,
    VectorDBException,
)

if TYPE_CHECKING:
    from vibeking.storage.observers import BaseObserver, QueueObserver
    from vibeking.storage.queuefs import QueueManager, get_queue_manager, init_queue_manager
    from vibeking.storage.vibe_fs import VibeFS, get_vibe_fs, init_vibe_fs
    from vibeking.storage.vibe_vector_index_backend import VibeVectorIndexBackend
    from vibeking.storage.vectordb_manager import VectorDBManager, VectorDBManagerProxy

_LAZY_IMPORTS = {
    "BaseObserver": "vibeking.storage.observers",
    "QueueObserver": "vibeking.storage.observers",
    "QueueManager": "vibeking.storage.queuefs",
    "get_queue_manager": "vibeking.storage.queuefs",
    "init_queue_manager": "vibeking.storage.queuefs",
    "VibeFS": "vibeking.storage.vibe_fs",
    "get_vibe_fs": "vibeking.storage.vibe_fs",
    "init_vibe_fs": "vibeking.storage.vibe_fs",
    "VibeVectorIndexBackend": "vibeking.storage.vibe_vector_index_backend",
    "VectorDBManager": "vibeking.storage.vectordb_manager",
    "VectorDBManagerProxy": "vibeking.storage.vectordb_manager",
}


def __getattr__(name: str):
    module_path = _LAZY_IMPORTS.get(name)
    if module_path is not None:
        import importlib

        module = importlib.import_module(module_path)
        value = getattr(module, name)
        globals()[name] = value
        return value
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


__all__ = [
    # Exceptions
    "VectorDBException",
    "StorageException",
    "CollectionNotFoundError",
    "RecordNotFoundError",
    "DuplicateKeyError",
    "ConnectionError",
    "SchemaError",
    # Backend
    "VibeVectorIndexBackend",
    "VectorDBManager",
    "VectorDBManagerProxy",
    # QueueFS
    "QueueManager",
    "init_queue_manager",
    "get_queue_manager",
    # VibeFS
    "VibeFS",
    "init_vibe_fs",
    "get_vibe_fs",
    # Observers
    "BaseObserver",
    "QueueObserver",
]
