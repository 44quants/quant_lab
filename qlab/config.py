# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Config — $XDG_CONFIG_HOME/quantlab/config.toml + shared dirs."""
from __future__ import annotations

import os
import secrets
import sys
import tomllib
from dataclasses import dataclass, field
from pathlib import Path


def _xdg(var: str, default: str) -> Path:
    # the spec says relative values are invalid and must be ignored
    raw = os.environ.get(var, "")
    return Path(raw) if raw.startswith("/") else Path(default).expanduser()


DATA_DIR = _xdg("XDG_DATA_HOME", "~/.local/share") / "quantlab"
CONF_DIR = _xdg("XDG_CONFIG_HOME", "~/.config") / "quantlab"
DB_PATH = DATA_DIR / "qlab.db"


@dataclass
class GpuOverride:
    name: str
    vram_gb: float
    reserve_gb: float = 0.0   # drawn as already used


@dataclass
class Config:
    home: Path = DATA_DIR
    conf_dir: Path = CONF_DIR
    db_path: Path = DB_PATH
    ollama_url: str = "http://127.0.0.1:11434"
    port: int = 8402
    # GPUs detection can't see — drawn on the Hardware tab, never measured
    extra_gpus: list[GpuOverride] = field(default_factory=list)
    ollama_conf: str = "/etc/ollama.conf"
    default_model: str = ""           # preferred teaching model; '' → smallest local
    keep_alive: str = "10m"           # how long lab loads stay resident
    lab_ctx: int = 8192               # context for experiments that don't pick one


def load() -> Config:
    cfg = Config()
    f = CONF_DIR / "config.toml"
    try:
        raw = tomllib.loads(f.read_text())
    except FileNotFoundError:
        return cfg
    except (tomllib.TOMLDecodeError, UnicodeDecodeError, OSError) as e:
        # silence here would point the daemon at the default store and make
        # the student's journal look deleted
        print(f"qlab: ignoring {f}: {e}", file=sys.stderr)
        return cfg
    for key, cast in (("port", int), ("lab_ctx", int)):
        try:
            setattr(cfg, key, cast(raw.get(key, getattr(cfg, key))))
        except (TypeError, ValueError) as e:
            print(f"qlab: bad {key} in {f}: {e}", file=sys.stderr)
    cfg.ollama_url = str(raw.get("ollama_url", cfg.ollama_url)).rstrip("/")
    cfg.ollama_conf = str(raw.get("ollama_conf", cfg.ollama_conf))
    if raw.get("data_dir"):
        cfg.home = Path(str(raw["data_dir"])).expanduser()
    cfg.db_path = (Path(str(raw["db_path"])).expanduser() if raw.get("db_path")
                   else cfg.home / "qlab.db")
    cfg.default_model = str(raw.get("default_model", cfg.default_model))
    cfg.keep_alive = str(raw.get("keep_alive", cfg.keep_alive))
    for g in raw.get("extra_gpus", []):
        try:
            cfg.extra_gpus.append(GpuOverride(
                name=str(g["name"]), vram_gb=float(g["vram_gb"]),
                reserve_gb=float(g.get("reserve_gb", 0.0))))
        except (KeyError, TypeError, ValueError) as e:
            print(f"qlab: skipping extra_gpus entry {g!r}: {e!r}", file=sys.stderr)
    return cfg


def write_private(f: Path, text: str) -> None:
    """Atomic write that is mode 600 from the first byte."""
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f".{f.name}.{secrets.token_hex(4)}.tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w") as fh:
            fh.write(text)
        tmp.replace(f)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


def ensure_token(conf_dir: Path = CONF_DIR) -> str:
    """Daemon auth token — generated once, lives in conf dir (mode 600).

    Read it with `qlab token`; API clients send it as
    `Authorization: Bearer <token>` or the qlab_token cookie.
    """
    f = conf_dir / "token"
    try:
        t = f.read_text().strip()
        if t:
            if f.stat().st_mode & 0o077:
                f.chmod(0o600)
            return t
    except FileNotFoundError:
        pass
    return rotate_token(conf_dir)


def rotate_token(conf_dir: Path = CONF_DIR) -> str:
    """Generate a NEW token, replacing the old one (mode 600).

    Every session/cookie minted under the old token dies; a running
    daemon re-reads the file when it changes, so rotation applies on the
    next request — no restart needed.
    """
    t = secrets.token_hex(24)
    write_private(conf_dir / "token", t + "\n")
    return t
