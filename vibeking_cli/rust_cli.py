"""Minimal Python wrapper for the ov command

Design principles:
1. Single responsibility: only locate the binary and execv it
2. No network dependency: no download logic
3. Minimal code: keep startup overhead as low as possible
4. Fail fast: tell the user immediately when the binary is missing

Performance notes:
- Python VM startup + importing base modules: about 30-50ms
- After execv everything runs in the pure Rust binary, with zero overhead

The Rust CLI can still be distributed on its own; users can get it via:
- The official install script (zero overhead)
- Manual download from GitHub Releases (zero overhead)
- cargo install (zero overhead)
- Package managers (future)
"""

import os
import subprocess
import sys
from pathlib import Path
from shutil import which


def _exec_binary(binary: str, argv: list[str]) -> None:
    """Execute a binary, replacing the current process on Unix.

    On Windows, ``os.execv`` does not truly replace the process — CPython's
    MSVC implementation spawns a child process instead.  This breaks console
    handle inheritance and prevents the Rust TUI from receiving keyboard
    input (see #587).  We use ``subprocess.call`` on Windows to work around
    this.
    """
    if sys.platform == "win32":
        sys.exit(subprocess.call([binary] + argv))
    else:
        os.execv(binary, [binary] + argv)


def main():
    """
    Minimal entry point: locate the ov binary and execute it

    Lookup order:
    0. Python-native subcommands (doctor)
    1. ./target/release/ov (development environment)
    2. Bundled in the wheel: {package_dir}/vibeking/bin/ov
    3. PATH lookup: a system-wide ov install
    """
    # 0. Python-native subcommands (no Rust binary needed)
    if len(sys.argv) > 1 and sys.argv[1] == "doctor":
        from vibeking_cli.doctor import main as doctor_main

        sys.exit(doctor_main())
    # 1. Check the development environment (only applies when running the script directly)
    try:
        # __file__ is vibeking_cli/rust_cli.py, so parent is vibeking_cli directory
        binary_name = "ov.exe" if sys.platform == "win32" else "ov"
        dev_binary = Path(__file__).parent.parent / "target" / "release" / binary_name
        if dev_binary.exists() and os.access(dev_binary, os.X_OK):
            _exec_binary(str(dev_binary), sys.argv[1:])
    except Exception:
        pass

    # 2. Check the wheel-bundled binary (without importing vibeking, to avoid extra overhead)
    try:
        # __file__ is vibeking_cli/rust_cli.py, so parent is vibeking_cli directory
        package_dir = Path(__file__).parent.parent / "vibeking"
        package_bin = package_dir / "bin"
        for binary_name in ["ov", "ov.exe"]:
            binary = package_bin / binary_name
            if binary.exists() and os.access(binary, os.X_OK):
                _exec_binary(str(binary), sys.argv[1:])
    except Exception:
        pass

    # 3. Check PATH, skipping the current Python entry point
    path_binary = which("ov")
    if path_binary:
        try:
            candidate_path = Path(path_binary).resolve()
            current_path = Path(sys.argv[0])
            if not current_path.is_absolute():
                current_path = Path(which(sys.argv[0]) or current_path)
            current_path = current_path.resolve()
        except OSError:
            pass
        else:
            if candidate_path != current_path:
                _exec_binary(path_binary, sys.argv[1:])

    # Nothing found; tell the user
    print(
        """Error: ov binary not found.

        Install it in one of the following ways:

        1. Use the prebuilt wheel (recommended):
   uv pip install -e . --force-reinstall

        2. Install the native CLI package (zero Python overhead):
   cargo install --path crates/ov_cli

        3. Download from GitHub Releases (zero Python overhead):
   https://git.vibeking.invalid/vibe-king/releases

        4. Build from source (zero Python overhead):
   cargo install --path crates/ov_cli""",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
