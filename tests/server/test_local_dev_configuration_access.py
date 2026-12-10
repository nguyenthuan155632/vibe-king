"""Dev mode exposes server configuration routes to the local machine only."""

from types import SimpleNamespace

import pytest

from vibeking.server.auth import (
    is_same_machine_request,
    require_auth_root,
    require_auth_root_or_local_dev,
)
from vibeking.server.identity import Role
from vibeking_cli.exceptions import PermissionDeniedError


def _request(mode="dev", client="127.0.0.1", host="127.0.0.1:1933", origin=None, manager=None):
    headers = {"host": host}
    if origin is not None:
        headers["origin"] = origin
    state = SimpleNamespace(
        api_key_manager=manager,
        config=SimpleNamespace(get_effective_auth_mode=lambda: mode),
    )
    return SimpleNamespace(
        app=SimpleNamespace(state=state),
        client=SimpleNamespace(host=client),
        headers=headers,
    )


async def _call(decorator, request, role=Role.ROOT):
    @decorator
    async def route(request, ctx):
        return "ok"

    return await route(request=request, ctx=SimpleNamespace(role=role))


@pytest.mark.parametrize(
    ("host", "origin"),
    [
        ("127.0.0.1:1933", None),
        ("localhost:1933", "http://localhost:1933"),
        ("[::1]:1933", "http://127.0.0.1:5173"),
    ],
)
async def test_dev_mode_allows_local_root(host, origin):
    request = _request(host=host, origin=origin, client="::1" if "::1" in host else "127.0.0.1")
    assert await _call(require_auth_root_or_local_dev, request) == "ok"


@pytest.mark.parametrize(
    "overrides",
    [
        {"client": "192.168.1.20"},
        {"host": "evil.example:1933"},
        {"origin": "https://evil.example"},
        {"origin": "null"},
        {"host": ""},
    ],
)
async def test_dev_mode_rejects_requests_not_from_this_machine(overrides):
    request = _request(**overrides)
    assert not is_same_machine_request(request)
    with pytest.raises(PermissionDeniedError, match="only available from this machine"):
        await _call(require_auth_root_or_local_dev, request)


async def test_other_admin_routes_stay_closed_in_dev_mode():
    with pytest.raises(PermissionDeniedError, match="requires api_key mode"):
        await _call(require_auth_root, _request())


async def test_missing_key_manager_outside_dev_mode_stays_closed():
    with pytest.raises(PermissionDeniedError, match="requires api_key mode"):
        await _call(require_auth_root_or_local_dev, _request(mode="api_key"))


async def test_api_key_mode_keeps_role_check_and_ignores_origin():
    request = _request(mode="api_key", origin="https://studio.example", manager=object())
    assert await _call(require_auth_root_or_local_dev, request) == "ok"
    with pytest.raises(PermissionDeniedError, match="Requires role"):
        await _call(require_auth_root_or_local_dev, request, role=Role.USER)
