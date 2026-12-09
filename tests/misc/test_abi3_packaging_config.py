import importlib.util
import runpy
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]


def _read_text(relative_path: str) -> str:
    return (REPO_ROOT / relative_path).read_text(encoding="utf-8")


def test_packaging_only_includes_abi3_engine_extensions():
    setup_py = _read_text("setup.py")
    pyproject = _read_text("pyproject.toml")

    assert "storage/vectordb/engine/*.abi3.so" in setup_py
    assert "storage/vectordb/engine/*.abi3.so" in pyproject
    assert "storage/vectordb/engine/*.dll" not in setup_py
    assert "storage/vectordb/engine/*.dll" not in pyproject
    assert "storage/vectordb/engine/*.so" not in setup_py
    assert "storage/vectordb/engine/*.so" not in pyproject


def test_windows_engine_loader_registers_dll_search_paths():
    engine_init = _read_text("vibeking/storage/vectordb/engine/__init__.py")

    assert "add_dll_directory" in engine_init
    assert "module_path" in engine_init
    assert 'package_root / "lib"' in engine_init
    assert 'package_root / "bin"' in engine_init


def test_setup_no_longer_bundles_mingw_runtime_dlls_for_engine():
    setup_py = _read_text("setup.py")

    assert "WINDOWS_ENGINE_RUNTIME_DLL_PATTERNS" not in setup_py
    assert "_stage_windows_engine_runtime_dlls" not in setup_py


def test_setup_extracts_windows_native_extensions_from_maturin_wheels():
    setup_py = _read_text("setup.py")

    # The parameterized extractor must keep covering every Rust binding
    # crate: Windows .pyd artifacts and stable-ABI .so/.pyd artifacts alike.
    assert 'basename == f"{module_name}.pyd"' in setup_py
    assert 'basename.startswith(f"{module_name}.abi3.")' in setup_py
    assert 'module_name="ragfs_python"' in setup_py
    assert 'module_name="ov_svr_python"' in setup_py
    assert "stable-ABI native extension" in setup_py


def test_package_data_ships_every_vendored_rust_binding():
    setup_py = _read_text("setup.py")
    pyproject = _read_text("pyproject.toml")

    # setup.py and pyproject.toml both declare package data; keep them in sync.
    for module_name in ("ragfs_python", "ov_svr_python"):
        for suffix in (".so", ".pyd"):
            pattern = f'"lib/{module_name}*{suffix}"'
            assert pattern in setup_py
            assert pattern in pyproject


def test_windows_abi3_backend_uses_stable_python_linkage():
    setup_py = _read_text("setup.py")
    src_cmake = _read_text("src/CMakeLists.txt")

    assert "OV_PYTHON_SABI_LIBRARY" in setup_py
    assert "python3.dll" in setup_py
    assert "OV_PYTHON_SABI_LIBRARY" in src_cmake
    assert "Python3::Python" not in src_cmake


def test_abi3_backend_releases_gil_and_rejects_invalid_storage_op_type():
    backend_source = _read_text("src/abi3_engine_backend.cpp")

    assert "PyEval_SaveThread" in backend_source
    assert "PyEval_RestoreThread" in backend_source
    assert "Invalid storage op type" in backend_source


def test_repo_no_longer_contains_pybind11_engine_bindings():
    assert not (REPO_ROOT / "src" / "pybind11_interface.cpp").exists()
    assert not (REPO_ROOT / "src" / "cpu_feature_probe.cpp").exists()
    assert not (REPO_ROOT / "src" / "py_accessors.h").exists()
