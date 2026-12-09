# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Bootstrap script for VibeKing HTTP Server."""

import argparse
import asyncio
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from types import FrameType
from typing import Iterator, NoReturn, Optional

import uvicorn

from vibeking.server.app import (
    WORKER_HOST_ENV,
    WORKER_PORT_ENV,
    WORKER_ROLES_ENV,
    create_app,
)
from vibeking.server.config import (
    ServerConfig,
    load_server_config,
    validate_server_config,
)
from vibeking_cli.utils.config import VIBEKING_CONFIG_ENV
from vibeking_cli.utils.config.config_loader import (
    UnsetEnvironmentReferenceError,
    resolve_config_path,
)
from vibeking_cli.utils.config.consts import DEFAULT_OV_CONF
from vibeking_cli.utils.logger import configure_server_logging, configure_uvicorn_logging


@dataclass
class ExpiryPublisherProcess:
    process: subprocess.Popen
    stopping: threading.Event = field(default_factory=threading.Event)
    monitor_thread: Optional[threading.Thread] = None


def _raise_sigterm_as_system_exit(signum: int, _frame: FrameType | None) -> NoReturn:
    raise SystemExit(128 + signum)


@contextmanager
def _sigterm_runs_finally() -> Iterator[None]:
    """Make Uvicorn's replayed SIGTERM unwind through managed-process cleanup."""
    if os.name == "nt" or threading.current_thread() is not threading.main_thread():
        yield
        return
    previous = signal.signal(signal.SIGTERM, _raise_sigterm_as_system_exit)
    try:
        yield
    finally:
        signal.signal(signal.SIGTERM, previous)


def _get_version() -> str:
    try:
        from vibeking import __version__

        return __version__
    except ImportError:
        return "unknown"


def _normalize_host_arg(host: Optional[str]) -> Optional[str]:
    """Normalize special CLI host values."""
    if host is None:
        return None
    if host.strip().lower() == "all":
        return None
    return host


def _wait_for_expiry_publisher_ready(
    process: subprocess.Popen,
    status_path: Path,
    *,
    timeout_seconds: float = 60.0,
) -> None:
    started = time.monotonic()
    while time.monotonic() - started < timeout_seconds:
        returncode = process.poll()
        if returncode is not None:
            raise RuntimeError(f"Expiry publisher exited before becoming ready (code {returncode})")
        try:
            status = json.loads(status_path.read_text(encoding="utf-8"))
        except (FileNotFoundError, ValueError):
            status = {}
        if status.get("status") == "failed":
            raise RuntimeError(status.get("error") or "Expiry publisher initialization failed")
        if status.get("status") == "ready":
            return
        time.sleep(0.1)
    raise TimeoutError("Expiry publisher readiness timed out")


def _monitor_expiry_publisher(managed: ExpiryPublisherProcess) -> None:
    returncode = managed.process.wait()
    if managed.stopping.is_set():
        return
    print(
        f"Error: managed expiry publisher exited unexpectedly (code {returncode}); "
        "stopping VibeKing server.",
        file=sys.stderr,
        flush=True,
    )
    os.kill(os.getpid(), signal.SIGTERM)


def _start_expiry_publisher(config_path: Path) -> ExpiryPublisherProcess:
    startup_directory = tempfile.TemporaryDirectory(prefix="vibeking-expiry-startup-")
    status_path = Path(startup_directory.name) / "status.json"
    process: subprocess.Popen | None = None
    try:
        process = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "vibeking_cli.expiry_bootstrap",
                "--config",
                str(config_path),
                "--startup-status",
                str(status_path),
            ],
            env=os.environ.copy(),
            start_new_session=os.name != "nt",
            creationflags=(
                getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) if os.name == "nt" else 0
            ),
        )
        _wait_for_expiry_publisher_ready(process, status_path)
        managed = ExpiryPublisherProcess(process)
        managed.monitor_thread = threading.Thread(
            target=_monitor_expiry_publisher,
            args=(managed,),
            name="vibeking-expiry-publisher-monitor",
            daemon=True,
        )
        managed.monitor_thread.start()
        print(f"Expiry publisher started (PID: {process.pid})", flush=True)
        return managed
    except BaseException:
        if process is not None and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=60)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        raise
    finally:
        startup_directory.cleanup()


def _stop_expiry_publisher(managed: ExpiryPublisherProcess) -> None:
    managed.stopping.set()
    process = managed.process
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=60)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
    if managed.monitor_thread is not None:
        managed.monitor_thread.join(timeout=1)


def main():
    """Run the CLI with one recovery attempt for remote restart startup failures."""
    from vibeking.server.restart import RestartRecovery

    recovery = RestartRecovery()
    try:
        _main(recovery)
    except (Exception, SystemExit) as exc:
        if not isinstance(exc, SystemExit) or exc.code not in (None, 0):
            recovery.rollback()
        raise


def _main(recovery):
    """Main entry point for vibeking-server command."""
    parser = argparse.ArgumentParser(
        description="VibeKing HTTP Server",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"vibeking-server {_get_version()}",
    )
    parser.add_argument(
        "--host",
        type=str,
        default=None,
        help="Host to bind to",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=None,
        help="Port to bind to",
    )
    parser.add_argument(
        "--config",
        type=str,
        default=None,
        help="Path to ov.conf config file",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=None,
        help="Number of uvicorn worker processes (default: 1, or server.workers in ov.conf)",
    )
    parser.add_argument(
        "--roles",
        type=str,
        default=None,
        help="Comma-separated roles: api,queue_worker,scheduler (default: all roles)",
    )

    args = parser.parse_args()

    # Set VIBEKING_CONFIG_FILE environment variable if --config is provided
    # This allows VibeKingConfigSingleton to load from the specified config file
    if args.config is not None:
        os.environ[VIBEKING_CONFIG_ENV] = args.config

    from vibeking_cli.utils.config.vibe_king_config import VibeKingConfigSingleton

    # Load server config from ov.conf
    resolved_config_path: Path | None = None
    ov_config = None
    try:
        resolved_config_path = resolve_config_path(
            args.config,
            VIBEKING_CONFIG_ENV,
            DEFAULT_OV_CONF,
        )
        config = load_server_config(args.config)
        ov_config = VibeKingConfigSingleton.initialize(config_path=args.config)
    except (FileNotFoundError, ValueError) as e:
        if isinstance(e, UnsetEnvironmentReferenceError):
            # The message names variables and config keys only; it never includes values.
            print(f"{e}", file=sys.stderr, flush=True)
            sys.exit(1)
        if isinstance(e, ValueError):
            print(
                f"Failed to load VibeKing server configuration ({type(e).__name__}).",
                file=sys.stderr,
                flush=True,
            )
            print(
                "\nValidate the configuration with:\n"
                "  vibeking-server doctor\n\n"
                "See examples/ov.conf.example for supported fields.",
                file=sys.stderr,
                flush=True,
            )
        else:
            print(
                f"VibeKing server configuration is missing ({type(e).__name__}).",
                file=sys.stderr,
                flush=True,
            )
        sys.exit(1)

    # Configure logging early so that all subsequent steps have proper logging
    configure_server_logging()
    configure_uvicorn_logging()

    # 🔍 Authentication health check - CRITICAL: will exit if check fails
    try:
        from vibeking.server.auth.health_check import run_startup_health_check_or_exit

        asyncio.run(run_startup_health_check_or_exit(config))
    except Exception as e:
        # Don't fail startup if health check itself has issues
        print(
            f"Warning: Authentication health check failed to run ({type(e).__name__}).",
            file=sys.stderr,
            flush=True,
        )
        print("Continuing startup anyway...", file=sys.stderr, flush=True)

    # Ensure Ollama is running if configured
    try:
        from vibeking_cli.utils.ollama import detect_ollama_in_config, ensure_ollama_for_server

        if ov_config is None:
            ov_config = VibeKingConfigSingleton.get_instance()
        uses_ollama, ollama_host, ollama_port = detect_ollama_in_config(ov_config)
        if uses_ollama:
            result = ensure_ollama_for_server(ollama_host, ollama_port)
            if result.success:
                print(f"Ollama is running at {ollama_host}:{ollama_port}", flush=True)
            else:
                print(
                    f"Warning: Ollama not available at {ollama_host}:{ollama_port}. "
                    "Embedding/VLM may fail.",
                    file=sys.stderr,
                    flush=True,
                )
                if result.stderr_output:
                    print("  Ollama diagnostic output omitted.", file=sys.stderr, flush=True)
    except Exception as e:
        print(
            f"Warning: Ollama pre-flight check failed ({type(e).__name__}).",
            file=sys.stderr,
            flush=True,
        )

    # Override with command line arguments
    if args.host is not None:
        config.host = _normalize_host_arg(args.host)
    if args.port is not None:
        config.port = args.port
    if args.workers is not None:
        config.workers = args.workers
    if getattr(args, "roles", None) is not None:
        config.roles = ServerConfig(roles=[role.strip() for role in args.roles.split(",")]).roles
    if config.workers < 1:
        raise ValueError("--workers must be at least 1")
    validate_server_config(config)

    if recovery.pending and config.workers > 1:
        raise ValueError("Remote restart recovery requires a single worker")

    expiry_publisher_process: Optional[ExpiryPublisherProcess] = None
    restart_requested = False
    try:
        with _sigterm_runs_finally():
            expiry = getattr(ov_config, "expiry", None)
            uses_expiry = (
                (ov_config is not None and ov_config.uses_expiry())
                or (config.ttl_adapter is not None and config.ttl_adapter.writer_enabled)
            )
            if (
                "scheduler" in config.roles
                and uses_expiry
                and expiry is not None
                and expiry.publisher_separate_process
            ):
                if resolved_config_path is None:
                    raise RuntimeError(
                        "Cannot start expiry publisher without a resolved ov.conf path"
                    )
                expiry_publisher_process = _start_expiry_publisher(resolved_config_path)

            workers = config.workers
            if workers > 1:
                # Multi-worker mode requires an import string so each worker
                # can independently import the application.  We stash the
                # resolved config path in an env-var so that the factory can
                # pick it up (ServerConfig already reads VIBEKING_CONFIG_FILE).
                os.environ[WORKER_HOST_ENV] = config.host or ""
                os.environ[WORKER_PORT_ENV] = str(config.port)
                os.environ[WORKER_ROLES_ENV] = ",".join(config.roles)
                uvicorn.run(
                    "vibeking.server.app:create_worker_app",
                    factory=True,
                    host=config.host,
                    port=config.port,
                    workers=workers,
                    timeout_keep_alive=config.timeout_keep_alive,
                    log_config=None,
                    access_log=False,
                )
            else:
                app = create_app(
                    config,
                    server_overrides={
                        key: getattr(config, key)
                        for key in ("host", "port", "workers", "roles")
                        if getattr(args, key, None) is not None
                    },
                    config_path=(
                        str(resolved_config_path)
                        if resolved_config_path is not None
                        else args.config
                    ),
                )
                print(
                    f"VibeKing HTTP Server is running on {config.host}:{config.port}", flush=True
                )
                restart_requested = _run_restartable_server(
                    app,
                    recovery=recovery,
                    host=config.host,
                    port=config.port,
                    timeout_keep_alive=config.timeout_keep_alive,
                    log_config=None,
                    access_log=False,
                )
    finally:
        if expiry_publisher_process is not None:
            _stop_expiry_publisher(expiry_publisher_process)
    if restart_requested:
        # Preserve the interpreter, CLI arguments, cwd and environment. Replacing
        # this process also keeps its PID and relationship to systemd/Docker.
        if resolved_config_path is not None:
            os.environ[VIBEKING_CONFIG_ENV] = str(resolved_config_path)
        os.execv(sys.executable, [sys.executable, *sys.orig_argv[1:]])


def _run_restartable_server(app, recovery=None, **kwargs) -> bool:
    from vibeking.server.restart import RestartController

    # RequestIdMiddleware owns request-completion logging.
    kwargs.setdefault("access_log", False)
    server = uvicorn.Server(uvicorn.Config(app, **kwargs))
    controller = RestartController(lambda: setattr(server, "should_exit", True), recovery)
    app.state.restart_controller = controller
    if recovery is not None:
        startup = server.startup

        async def startup_with_recovery(*args, **kwargs):
            await startup(*args, **kwargs)
            if server.started:
                recovery.ready()

        server.startup = startup_with_recovery
    server.run()
    if recovery is not None and recovery.pending:
        raise RuntimeError("Server failed to complete startup")
    return controller.requested


if __name__ == "__main__":
    main()
