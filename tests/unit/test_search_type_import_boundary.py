import os
import subprocess
import sys


def test_vibe_fs_imports_in_fresh_process(tmp_path):
    env = os.environ.copy()
    env["VIBEKING_CONFIG_FILE"] = str(tmp_path / "missing-ov.conf")

    result = subprocess.run(
        [sys.executable, "-c", "from vibeking.storage.vibe_fs import VibeFS"],
        capture_output=True,
        text=True,
        timeout=30,
        env=env,
    )

    assert result.returncode == 0, result.stderr
