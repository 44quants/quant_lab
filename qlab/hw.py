# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Hardware detection — as system-agnostic as possible.

Sources, in order of preference:
- GPUs: `nvidia-smi` (NVIDIA) → `rocm-smi` (AMD) → `lspci` name-only fallback
- RAM: /proc/meminfo (Linux) → sysctl hw.memsize (macOS/BSD) → psutil-free
- CPU: /proc/cpuinfo + lscpu → sysctl machdep.cpu
- Disk: filesystem of the ollama models dir (free space for pulls)

Everything degrades gracefully — a field that can't be probed is None, and
the UI marks it "unknown" rather than hiding it. config.toml `extra_gpus`
entries append GPUs the probe can't see (remote rigs, planning what-ifs).
"""
from __future__ import annotations

import json
import os
import platform
import re
import shlex
import shutil
import subprocess
import time
from dataclasses import dataclass, field, asdict
from pathlib import Path

from .config import Config


@dataclass
class Gpu:
    index: int
    name: str
    vram_gb: float
    used_gb: float = 0.0          # already occupied (desktop, other models…)
    vendor: str = "nvidia"        # nvidia | amd | intel | other
    util_pct: float | None = None # SM utilisation 0-100 (None when unknown)
    power_w: float | None = None  # board draw right now
    power_limit_w: float | None = None
    temp_c: float | None = None
    bus_id: str = ""
    virtual: bool = False         # config.toml extra_gpus entry — not measurable

    @property
    def free_gb(self) -> float:
        return max(0.0, self.vram_gb - self.used_gb)


@dataclass
class Hardware:
    gpus: list[Gpu] = field(default_factory=list)
    ram_total_gb: float = 0.0
    ram_used_gb: float = 0.0
    cpu_name: str = ""
    cpu_cores: int = 0
    cpu_threads: int = 0
    cpu_pct: float = 0.0          # instantaneous utilisation 0-100
    load1: float = 0.0
    load5: float = 0.0
    load15: float = 0.0
    os_name: str = ""
    ollama_models_dir: str = ""
    disk_free_gb: float = 0.0
    disk_total_gb: float = 0.0

    def to_dict(self) -> dict:
        d = asdict(self)
        for g, raw in zip(self.gpus, d["gpus"]):
            raw["free_gb"] = round(g.free_gb, 2)
        return d


def _run(argv: list[str], timeout: int = 10) -> str | None:
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
        return r.stdout if r.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired):
        return None


_memo: dict[str, tuple[float, object]] = {}


def _cached(key: str, ttl: float, fn):
    """Facts that don't change between two frames — cpu model, unit env,
    gpu uuids. Probing them costs a subprocess each."""
    hit = _memo.get(key)
    now = time.monotonic()
    if hit and now - hit[0] < ttl:
        return hit[1]
    val = fn()
    _memo[key] = (now, val)
    return val


def _num(s: str) -> float | None:
    """nvidia-smi prints [N/A] / [Not Supported] for what a board lacks."""
    try:
        return float(s)
    except ValueError:
        return None


# ---------------------------------------------------------------- GPUs

# inference runner process names — llama-server holds model VRAM for both
# ollama and standalone llama.cpp servers. Runtime providers decide which
# process belongs to which runtime; this layer only measures bytes.
RUNNER_COMMS = ("ollama", "llama-server", "llama_server", "rocm", "runner")


def _runner_model_arg(pid: int) -> str:
    """--model blob path from a runner's cmdline (pid→model mapping)."""
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            args = f.read().split(b"\0")
        for i, a in enumerate(args[:-1]):
            if a == b"--model":
                return args[i + 1].decode("utf-8", "replace")
    except OSError:
        pass
    return ""


def _gpu_uuids() -> dict[str, int]:
    out = _run(["nvidia-smi", "--query-gpu=index,uuid",
                "--format=csv,noheader,nounits"]) or ""
    idx = {}
    for line in out.strip().splitlines():
        i, _, u = line.partition(",")
        if u.strip() and i.strip().isdigit():
            idx[u.strip()] = int(i)
    return idx


def runner_procs(max_age: float = 1.0) -> list[dict]:
    """Per (pid, gpu) rows of VRAM held by inference runner processes.
    'blob' is the --model arg basename (sha256-…) used by the ollama
    provider for manifest mapping; standalone llama.cpp uses the pid.
    nvidia-smi takes ~30 ms, so requests within `max_age` share one answer;
    pass 0 to measure."""
    return _cached("runner_procs", max_age, _scan_runner_procs)


def _scan_runner_procs() -> list[dict]:
    if not shutil.which("nvidia-smi"):
        return []
    idx = _cached("gpu_uuids", 60, _gpu_uuids)
    out = _run(["nvidia-smi",
                "--query-compute-apps=gpu_uuid,pid,process_name,used_memory",
                "--format=csv,noheader,nounits"]) or ""
    rows: list[dict] = []
    for line in out.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 4:
            continue
        proc = parts[2].rsplit("/", 1)[-1].rsplit("\\", 1)[-1].lower()
        if not any(c in proc for c in RUNNER_COMMS):
            continue
        gi = idx.get(parts[0])
        if gi is None:
            continue
        try:
            mib = float(parts[3])
        except ValueError:
            continue
        try:
            pid = int(parts[1])
        except ValueError:
            continue
        blob = _runner_model_arg(pid).rsplit("/", 1)[-1]
        rows.append({"index": gi, "pid": pid, "gib": mib / 1024,
                     "blob": blob})
    return rows


def runner_vram() -> dict[int, float]:
    """Per-GPU GiB held by discovered inference runners (NVIDIA only)."""
    per: dict[int, float] = {}
    for r in runner_procs():
        per[r["index"]] = per.get(r["index"], 0) + r["gib"]
    return per


def _nvidia_gpus() -> list[Gpu]:
    if not shutil.which("nvidia-smi"):
        return []
    out = _run(["nvidia-smi",
                "--query-gpu=index,name,memory.total,memory.used,utilization.gpu,pci.bus_id,"
                "power.draw,power.limit,temperature.gpu",
                "--format=csv,noheader,nounits"])
    gpus = []
    for line in (out or "").strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 9:
            continue
        try:
            gpus.append(Gpu(
                index=int(parts[0]), name=parts[1],
                vram_gb=round(float(parts[2]) / 1024, 1),
                used_gb=round((_num(parts[3]) or 0) / 1024, 2),
                vendor="nvidia", util_pct=_num(parts[4]), bus_id=parts[5],
                power_w=_num(parts[6]), power_limit_w=_num(parts[7]),
                temp_c=_num(parts[8])))
        except ValueError:
            continue
    return gpus


def _amd_gpus() -> list[Gpu]:
    if not shutil.which("rocm-smi"):
        return []
    # rocm-smi --json gives per-card vram + use; shapes differ across versions,
    # so walk whatever dict we get and grab the fields we recognise.
    out = _run(["rocm-smi", "--showmeminfo", "vram", "--showproductname",
                "--showuse", "--json"], 15)
    gpus = []
    try:
        data = json.loads(out or "{}")
    except json.JSONDecodeError:
        data = {}
    for key, card in sorted(data.items()):
        if not isinstance(card, dict) or "card" not in key.lower():
            continue
        idx = int(re.sub(r"\D", "", key) or len(gpus))
        name = ""
        total = used = 0.0
        util: float | None = None
        for k, v in card.items():
            kl = k.lower()
            if "product" in kl or "card series" in kl or "card model" in kl:
                name = str(v).strip()
            elif "total memory" in kl and "vram" in kl:
                total = (_num(str(v)) or 0) / 1024**3
            elif "used memory" in kl and "vram" in kl:
                used = (_num(str(v)) or 0) / 1024**3
            elif "gpu use" in kl or "use (%)" in kl:
                try:
                    util = float(str(v).replace("%", ""))
                except ValueError:
                    pass
        if name or total:
            gpus.append(Gpu(index=idx, name=name or f"AMD GPU {idx}",
                            vram_gb=round(total, 1), used_gb=round(used, 2),
                            vendor="amd", util_pct=util))
    return gpus


def _lspci_gpu_names() -> list[Gpu]:
    """Last-ditch: lspci sees the cards but not their memory — 0 vram_gb."""
    out = _run(["lspci"]) or _run(["/usr/bin/lspci"])
    gpus = []
    for line in (out or "").splitlines():
        if re.search(r"VGA|3D controller|Display controller", line, re.I):
            name = line.split(":", 2)[-1].strip()
            vendor = ("nvidia" if "nvidia" in name.lower()
                      else "amd" if "amd" in name.lower() or "radeon" in name.lower()
                      else "intel" if "intel" in name.lower() else "other")
            gpus.append(Gpu(index=len(gpus), name=name, vram_gb=0.0, vendor=vendor))
    return gpus


def detect_gpus(cfg: Config | None = None) -> list[Gpu]:
    gpus = _nvidia_gpus() or _amd_gpus() or _lspci_gpu_names()
    if cfg:
        base = len(gpus)
        for i, g in enumerate(cfg.extra_gpus):
            gpus.append(Gpu(index=base + i, name=g.name, vram_gb=g.vram_gb,
                            used_gb=g.reserve_gb,
                            vendor="other", virtual=True))
    return gpus


# ---------------------------------------------------------------- RAM/CPU

def _meminfo() -> tuple[float, float]:
    try:
        info = Path("/proc/meminfo").read_text()
        total = int(re.search(r"MemTotal:\s+(\d+)", info).group(1))
        avail = int(re.search(r"MemAvailable:\s+(\d+)", info).group(1))
        return total / 1024**2, (total - avail) / 1024**2
    except (OSError, AttributeError):
        pass
    out = _run(["sysctl", "-n", "hw.memsize"])          # macOS/BSD
    if out and out.strip().isdigit():
        total = int(out.strip()) / 1024**3
        return total, 0.0
    return 0.0, 0.0


def _cpu() -> tuple[str, int, int]:
    name, cores, threads = "", 0, os.cpu_count() or 0
    try:
        info = Path("/proc/cpuinfo").read_text()
        m = re.search(r"model name\s*:\s*(.+)", info)
        name = m.group(1).strip() if m else ""
        cores = len(set(re.findall(r"physical id\s*:\s*(\d+)\s*\ncore id\s*:\s*(\d+)", info))) or \
            len(set(re.findall(r"core id\s*:\s*(\d+)", info)))
    except OSError:
        pass
    if not name:
        name = (_run(["sysctl", "-n", "machdep.cpu.brand_string"]) or
                platform.processor() or "CPU").strip()
    if not cores:
        lscpu = _run(["lscpu", "-J"])
        try:
            for e in json.loads(lscpu or "{}").get("lscpu", []):
                if e.get("field", "").startswith("Core(s) per socket"):
                    per = int(e["data"])
                if e.get("field") == "Socket(s):":
                    cores = per * int(e["data"])
        except (json.JSONDecodeError, KeyError, TypeError, ValueError, UnboundLocalError):
            cores = 0
    return name, cores or threads, threads


_prev_stat: tuple[int, int] | None = None   # (busy, total) jiffies


def _cpu_load() -> tuple[float, tuple[float, float, float]]:
    """(instant busy %, load1/5/15). /proc/stat delta vs previous call;
    first call falls back to since-boot busy%."""
    global _prev_stat
    pct = 0.0
    try:
        parts = Path("/proc/stat").read_text().splitlines()[0].split()
        vals = [int(v) for v in parts[1:]]
        idle = vals[3] + vals[4]            # idle + iowait
        total = sum(vals)
        busy = total - idle
        if _prev_stat and total > _prev_stat[1]:
            pct = 100.0 * (busy - _prev_stat[0]) / (total - _prev_stat[1])
        elif total:
            pct = 100.0 * busy / total
        _prev_stat = (busy, total)
    except (OSError, IndexError, ValueError):
        pass
    try:
        la = os.getloadavg()
    except OSError:
        la = (0.0, 0.0, 0.0)
    return round(pct, 1), tuple(round(x, 2) for x in la)


def _unit_env() -> dict[str, str]:
    """OLLAMA_* from the systemd unit and its drop-ins — where the official
    Linux installer tells people to put them."""
    out = _run(["systemctl", "show", "ollama", "-p", "Environment", "--value"], 5) or ""
    try:
        words = shlex.split(out)
    except ValueError:
        words = out.split()
    return dict(w.split("=", 1) for w in words
                if w.startswith("OLLAMA_") and "=" in w)


# where the server keeps blobs when OLLAMA_MODELS is not set
_MODEL_DIRS = ("~/.ollama/models", "/usr/share/ollama/.ollama/models",
               "/var/lib/ollama/.ollama/models", "/var/lib/ollama")


def _default_models_dir() -> str:
    for d in _MODEL_DIRS:
        p = Path(d).expanduser()
        try:
            if (p / "manifests").is_dir() or (p / "manifests-v2").is_dir():
                return str(p)
        except OSError:          # not ours to read
            continue
    return ""


def _ollama_env(conf_path: str) -> dict[str, str]:
    """Server env: systemd unit, then the EnvironmentFile on top (systemd's
    own precedence), then a guess for the models dir."""
    env = dict(_cached("unit_env", 30, _unit_env))
    try:
        for line in Path(conf_path).read_text().splitlines():
            line = line.strip()
            if line.startswith("OLLAMA_") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    if not env.get("OLLAMA_MODELS"):
        found = _cached("models_dir", 30, _default_models_dir)
        if found:
            env["OLLAMA_MODELS"] = found
    return env


def detect(cfg: Config | None = None) -> Hardware:
    cfg = cfg or Config()
    hw = Hardware()
    hw.gpus = detect_gpus(cfg)
    hw.ram_total_gb, hw.ram_used_gb = _meminfo()
    hw.ram_total_gb, hw.ram_used_gb = round(hw.ram_total_gb, 1), round(hw.ram_used_gb, 1)
    hw.cpu_name, hw.cpu_cores, hw.cpu_threads = _cached("cpu", 3600, _cpu)
    hw.cpu_pct, (hw.load1, hw.load5, hw.load15) = _cpu_load()
    hw.os_name = f"{platform.system()} {platform.release()}".strip()
    env = _ollama_env(cfg.ollama_conf)
    models_dir = env.get("OLLAMA_MODELS", "")
    hw.ollama_models_dir = models_dir
    # disk free on the models filesystem (fallback: home)
    for p in [models_dir, str(Path.home())]:
        if not p:
            continue
        try:
            usage = shutil.disk_usage(p)
            hw.disk_free_gb = round(usage.free / 1024**3, 1)
            hw.disk_total_gb = round(usage.total / 1024**3, 1)
            break
        except OSError:
            continue
    return hw


def ollama_server_env(conf_path: str = "/etc/ollama.conf") -> dict[str, str]:
    return _ollama_env(conf_path)
