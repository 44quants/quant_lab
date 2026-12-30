# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""systemd user unit for the daemon — generated, so the paths are always right."""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

UNIT = "qlab.service"


def unit_path() -> Path:
    from .config import _xdg
    return _xdg("XDG_CONFIG_HOME", "~/.config") / "systemd/user" / UNIT


def unit_text() -> str:
    exe = Path(sys.argv[0]).resolve()
    if exe.name != "qlab" or not exe.is_file():
        exe = Path(shutil.which("qlab") or Path(sys.executable).with_name("qlab"))
    # systemd starts user units with a bare PATH; nvidia-smi/rocm-smi may live
    # outside it (WSL, NixOS, /opt/rocm/bin)
    import os
    path = os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin").replace("%", "%%")
    return f"""\
[Unit]
Description=QuantLab daemon (local AI course)
After=default.target

[Service]
ExecStart="{exe}" serve
Environment="PATH={path}"
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
"""


def install() -> Path:
    p = unit_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(unit_text())
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "--user", "enable", "--now", UNIT], check=True)
    return p


def uninstall() -> bool:
    p = unit_path()
    if not p.exists():
        return False
    subprocess.run(["systemctl", "--user", "disable", "--now", UNIT], check=False)
    p.unlink()
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=False)
    return True
