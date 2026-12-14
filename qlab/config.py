"""Config — ~/.config/quantlab/config.toml + shared dirs."""
from __future__ import annotations

import secrets
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

DATA_DIR = Path("~/.local/share/quantlab").expanduser()
CONF_DIR = Path("~/.config/quantlab").expanduser()
DB_PATH = DATA_DIR / "qlab.db"


@dataclass
class GpuOverride:
    name: str
    vram_gb: float
    reserve_gb: float = 0.0


@dataclass
class Config:
    home: Path = DATA_DIR
    conf_dir: Path = CONF_DIR
    db_path: Path = DB_PATH
    ollama_url: str = "http://127.0.0.1:11434"
    port: int = 8402
    extra_gpus: list[GpuOverride] = field(default_factory=list)
    ollama_conf: str = "/etc/ollama.conf"
    default_model: str = ""           # preferred teaching model; '' → smallest local
    keep_alive: str = "10m"           # how long lab loads stay resident


def load() -> Config:
    cfg = Config()
    f = CONF_DIR / "config.toml"
    if f.exists():
        try:
            raw = tomllib.loads(f.read_text())
        except tomllib.TOMLDecodeError:
            return cfg
        cfg.ollama_url = raw.get("ollama_url", cfg.ollama_url)
        cfg.port = int(raw.get("port", cfg.port))
        if "data_dir" in raw:
            cfg.home = Path(raw["data_dir"]).expanduser()
        cfg.db_path = (Path(raw["db_path"]).expanduser() if "db_path" in raw
                       else cfg.home / "qlab.db")
        cfg.ollama_conf = raw.get("ollama_conf", cfg.ollama_conf)
        cfg.default_model = raw.get("default_model", cfg.default_model)
        cfg.keep_alive = raw.get("keep_alive", cfg.keep_alive)
        for g in raw.get("extra_gpus", []):
            try:
                cfg.extra_gpus.append(GpuOverride(
                    name=str(g["name"]), vram_gb=float(g["vram_gb"]),
                    reserve_gb=float(g.get("reserve_gb", 0.0))))
            except (KeyError, TypeError, ValueError):
                continue
    return cfg


def ensure_token(conf_dir: Path = CONF_DIR) -> str:
    """Daemon auth token — generated once, lives in conf dir (mode 600).

    `qlab token` prints it; API clients send `Authorization: Bearer <token>`
    or the qlab_token cookie.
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
    conf_dir.mkdir(parents=True, exist_ok=True)
    t = secrets.token_hex(24)
    f.write_text(t + "\n")
    f.chmod(0o600)
    return t


def rotate_token(conf_dir: Path = CONF_DIR) -> str:
    """Generate a NEW token, replacing the old one (mode 600).

    Every session/cookie minted under the old token dies; a running
    daemon re-reads the file when it changes, so rotation applies on the
    next request — no restart needed.
    """
    conf_dir.mkdir(parents=True, exist_ok=True)
    f = conf_dir / "token"
    t = secrets.token_hex(24)
    f.write_text(t + "\n")
    f.chmod(0o600)
    return t
