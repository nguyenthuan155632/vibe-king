# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0

"""Global test fixtures"""

import asyncio
import atexit
import json
import os
import shutil
import socket
import tempfile
from functools import partial
from pathlib import Path
from typing import AsyncGenerator, Generator

import pytest
import pytest_asyncio


def _use_hermetic_config() -> None:
    """Point config lookup at a throwaway file instead of the user's own one.

    Must run before any ``vibeking`` import, because loggers read the config
    when modules are imported.
    """
    if os.environ.get("VIBEKING_CONFIG_FILE"):
        return
    root = Path(tempfile.mkdtemp(prefix="vibeking-tests-"))
    atexit.register(shutil.rmtree, root, ignore_errors=True)
    config_path = root / "ov.conf"
    config_path.write_text(
        json.dumps(
            {
                "storage": {
                    "workspace": str(root / "data"),
                    "agfs": {"backend": "local"},
                    "vectordb": {"backend": "local"},
                },
                "vlm": {
                    "provider": "openai",
                    "model": "test-vlm",
                    "api_key": "test-key",
                    "api_base": "http://127.0.0.1:9/v1",
                },
                "embedding": {
                    "dense": {
                        "provider": "openai",
                        "model": "test-embedder",
                        "api_key": "test-key",
                        "api_base": "http://127.0.0.1:9/v1",
                        "dimension": 1024,
                    }
                },
            }
        ),
        encoding="utf-8",
    )
    os.environ["VIBEKING_CONFIG_FILE"] = str(config_path)


_use_hermetic_config()
# Tests that exercise token handling set this themselves.
os.environ.pop("GITHUB_TOKEN", None)

from vibeking.models.embedder.base import DenseEmbedderBase, EmbedResult
from vibeking.server.identity import RequestContext, Role
from vibeking.service.core import VibeKingService
from vibeking.service.task_tracker import set_task_tracker
from vibeking.storage import vibe_fs as vibe_fs_module
from vibeking_cli.session.user_id import UserIdentifier
from vibeking_cli.utils.config.embedding_config import EmbeddingConfig
from vibeking_cli.utils.config.vibe_king_config import VibeKingConfigSingleton
from tests.utils.mock_agfs import MockLocalAGFS
from tests.utils.watch_fixtures import (  # noqa: F401
    watch_manager,
    watch_store,
    watch_tracker,
    watch_vfs,
)

# Test data root directory
PROJECT_ROOT = Path(__file__).parent.parent


@pytest.fixture(scope="session")
def event_loop():
    """Create session-level event loop"""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="function")
def temp_dir(tmp_path: Path) -> Generator[Path, None, None]:
    """Keep concurrent test runs from deleting each other's vector stores."""
    yield tmp_path


@pytest.fixture(scope="function")
def test_data_dir(temp_dir: Path) -> Path:
    """Create test data directory"""
    data_dir = temp_dir / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


@pytest.fixture
def mock_openai_transport(monkeypatch):
    """Give the real OpenAI SDK an explicit in-process HTTP transport."""
    import httpx
    import openai

    def install(handler):
        transport = httpx.MockTransport(handler)
        sync_client = partial(httpx.Client, transport=transport)
        async_client = partial(httpx.AsyncClient, transport=transport)

        def inject_http_client(sdk_class, make_http_client):
            original_init = sdk_class.__init__

            def init(client, **kwargs):
                if kwargs.get("http_client") is None:
                    kwargs["http_client"] = make_http_client()
                original_init(client, **kwargs)

            monkeypatch.setattr(sdk_class, "__init__", init)

        # Embedders pass their own HTTP clients. Route those through the same
        # transport, and inject a client for backends that omit http_client.
        monkeypatch.setattr(openai, "DefaultHttpxClient", sync_client)
        monkeypatch.setattr(openai, "DefaultAsyncHttpxClient", async_client)
        inject_http_client(openai.OpenAI, sync_client)
        inject_http_client(openai.AsyncOpenAI, async_client)

    return install


@pytest.fixture
def vector_backend_factory():
    """Construct local storage with an explicit account configuration boundary."""
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from vibeking.storage.vibe_vector_index_backend import VibeVectorIndexBackend

    def create(config):
        backend = VibeVectorIndexBackend(config)
        settings = SimpleNamespace(vectordb=config, dedicated_vectordb=False)
        backend.set_vector_config_resolver(
            SimpleNamespace(resolve=AsyncMock(return_value=settings))
        )
        return backend

    return create


# ============ Service Fixtures ============


@pytest_asyncio.fixture(scope="function")
async def service(
    test_data_dir: Path,
    monkeypatch,
) -> AsyncGenerator[VibeKingService, None]:
    """Create an initialized service for domain-level tests."""

    previous_vibe_fs = vibe_fs_module._instance

    class FakeEmbedder(DenseEmbedderBase):
        def __init__(self):
            super().__init__(model_name="test-fake-embedder")

        def embed(self, text: str, is_query: bool = False) -> EmbedResult:
            return EmbedResult(dense_vector=[0.1] * 1024)

        def get_dimension(self) -> int:
            return 1024

    monkeypatch.setattr(EmbeddingConfig, "get_embedder", lambda self: FakeEmbedder())
    mock_agfs = MockLocalAGFS(root_path=test_data_dir / "mock_agfs_root")
    monkeypatch.setattr(
        "vibeking.utils.agfs_utils.create_agfs_client",
        lambda *args, **kwargs: mock_agfs,
    )
    VibeKingConfigSingleton.reset_instance()
    VibeKingConfigSingleton.initialize(
        config_dict={
            # Domain tests use a file-only fake; Watch leadership has dedicated fixtures.
            "enable_watch_scheduler": False,
            "vlm": {"provider": "openai", "model": "test-vlm", "api_key": "test-key"},
            "storage": {
                "workspace": str(test_data_dir),
                "agfs": {"backend": "local"},
                "vectordb": {"backend": "local"},
            },
            "embedding": {
                "dense": {
                    "provider": "openai",
                    "model": "test-embedder",
                    "api_key": "test-key",
                    "dimension": 1024,
                }
            },
        }
    )
    instance = VibeKingService(
        path=str(test_data_dir),
        user=UserIdentifier.the_default_user(),
    )
    try:
        await instance.initialize()
        await instance.recover()
        await instance.start_background()
        yield instance
    finally:
        await instance.close()
        set_task_tracker(None)
        vibe_fs_module._instance = previous_vibe_fs
        VibeKingConfigSingleton.reset_instance()


@pytest.fixture(scope="function")
def request_context() -> RequestContext:
    return RequestContext(
        user=UserIdentifier.the_default_user(),
        role=Role.USER,
    )


@pytest.fixture
def working_memory_policy():
    """Explicit opt-in for tests exercising WM/checkpoint generation."""
    return {"working_memory": {"enabled": True}}


@pytest.fixture
def public_resource_dns(monkeypatch):
    """Resolve fixture URLs without relying on external DNS."""
    resolve = socket.getaddrinfo

    def getaddrinfo(host, port, *args, **kwargs):
        if host in {
            "example.com",
            "example.org",
            "github.com",
            "example.feishu.cn",
            "example.larkoffice.com",
            "alidocs.dingtalk.com",
        }:
            host = "93.184.215.14"
        return resolve(host, port, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", getaddrinfo)
