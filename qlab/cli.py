# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""qlab — Unmagic AI. CLI for QuantLab."""
from __future__ import annotations

import subprocess
import time

import typer
from rich.console import Console
from rich.markup import escape
from rich.table import Table

from . import __version__
from .config import Config, ensure_token, rotate_token
from .hw import detect
from .ollama import OllamaClient, registry_name
from .server import State, port_busy, serve as _serve

app = typer.Typer(help="QuantLab — Unmagic AI", no_args_is_help=True)
con = Console()


def _cfg() -> Config:
    from .config import load
    return load()


def _ollama() -> OllamaClient:
    return OllamaClient(_cfg().ollama_url)


def _version(on: bool) -> None:
    if on:
        print(f"quantlab {__version__}")
        raise typer.Exit()


@app.callback()
def _main(_: bool = typer.Option(False, "--version", callback=_version,
                                 is_eager=True, help="show version and exit")) -> None:
    pass


@app.command()
def serve(port: int = typer.Option(0, help="override config port (default 8402)"),
          open_: bool = typer.Option(False, "--open", help="open the UI in a browser")):
    """Run the QuantLab daemon (UI + API on :8402)."""
    cfg = _cfg()
    if port:
        cfg.port = port
    if port_busy(cfg.port):
        con.print(f"[red]port {cfg.port} is taken[/] — a daemon already running? "
                  "try `systemctl --user status qlab`, or pick --port")
        raise typer.Exit(1)
    _serve(cfg, open_browser=open_)


@app.command()
def service(action: str = typer.Argument("show", help="show | install | uninstall")):
    """The daemon as a systemd user unit — survives crashes and reboots."""
    from . import service as svc
    if action == "show":
        print(svc.unit_text(), end="")
    elif action == "install":
        try:
            p = svc.install()
        except (OSError, subprocess.CalledProcessError) as e:
            con.print(f"[red]systemd refused[/] — {escape(str(e))}")
            raise typer.Exit(1)
        con.print(f"[green]✓[/] {p} — enabled and started")
        con.print("  one more step, or it stops when you log out:  "
                  "[bold]loginctl enable-linger[/]")
    elif action == "uninstall":
        con.print("[green]✓[/] removed" if svc.uninstall() else "[dim]not installed[/]")
    else:
        con.print("[red]show, install or uninstall[/]")
        raise typer.Exit(2)


@app.command()
def token(rotate: bool = typer.Option(False, "--rotate", help="generate a NEW token, invalidating the old one")):
    """Print the daemon auth token + one-click login URL."""
    cfg = _cfg()
    t = rotate_token(cfg.conf_dir) if rotate else ensure_token(cfg.conf_dir)
    print(t)
    con.print(f"[dim]login: http://127.0.0.1:{cfg.port}/?token={t}")
    if rotate:
        con.print("[dim]old token invalidated — running daemons pick it up on the next request[/]")


@app.command()
def hw():
    """Show detected hardware."""
    cfg = _cfg()
    h = detect(cfg)
    t = Table(title="hardware")
    t.add_column("device"); t.add_column("name")
    t.add_column("capacity", justify="right"); t.add_column("used", justify="right")
    for g in h.gpus:
        t.add_row(f"GPU {g.index}" + (" (virtual)" if g.virtual else ""),
                  g.name, f"{g.vram_gb:.1f} GiB", f"{g.used_gb:.1f} GiB")
    t.add_row("RAM", "system memory", f"{h.ram_total_gb:.1f} GiB",
              f"{h.ram_used_gb:.1f} GiB")
    t.add_row("CPU", h.cpu_name, f"{h.cpu_cores}c/{h.cpu_threads}t", "")
    con.print(t)


@app.command()
def models():
    """List local models with arch + resident state."""
    st = State(_cfg())
    try:
        tags = st.tags(max_age=0)
    except Exception as e:
        con.print(f"[red]ollama unreachable:[/] {escape(str(e))}")
        raise typer.Exit(1)
    ps = {p.get("name") for p in st.ollama.ps()}
    t = Table(title="local models")
    for c in ("name", "size", "quant", "arch", "ctx", "loaded"):
        t.add_column(c)
    for m in tags:
        name = m.get("name") or ""
        try:
            a = st.arch(name)
            arch_s = f"{a['arch']} · {a['layers']}L · {a['param_label']}"
            ctx_s = f"{a['ctx_native']:,}" if a.get("ctx_native") else "?"
        except Exception:
            arch_s, ctx_s = "?", "?"
        t.add_row(registry_name(name), f"{(m.get('size') or 0)/1e9:.1f} GB",
                  (m.get("details") or {}).get("quantization_level", ""),
                  arch_s, ctx_s, "●" if name in ps else "")
    con.print(t)
    tm = st.teach_model()
    if tm:
        con.print(f"[dim]teach model (smallest): {tm}")


@app.command()
def ps():
    """What's resident in VRAM right now."""
    try:
        rows = _ollama().ps()
    except Exception as e:
        con.print(f"[red]ollama unreachable:[/] {escape(str(e))}")
        raise typer.Exit(1)
    t = Table(title="ollama ps")
    for c in ("name", "size", "vram", "ctx"):
        t.add_column(c)
    for p in rows:
        t.add_row(p["name"], f"{(p.get('size') or 0)/1e9:.1f} GB",
                  f"{(p.get('size_vram') or 0)/1e9:.1f} GB",
                  str(p.get("context_length") or "?"))
    con.print(t)


@app.command()
def pull(name: str):
    """Pull a model from the registry."""
    cl = _ollama()
    con.print(f"pulling {name}…")
    last = [""]

    def prog(ev):
        s = ev.get("status", "")
        if s != last[0]:
            con.print(f"  {s} {ev.get('completed',0)/1e9:.1f}/{ev.get('total',0)/1e9:.1f} GB"
                      if ev.get("total") else f"  {s}")
            last[0] = s
    try:
        cl.pull(name, prog)
        con.print("[green]done")
    except Exception as e:
        con.print(f"[red]{escape(str(e))}")
        raise typer.Exit(1)


@app.command()
def load(name: str, ctx: int | None = typer.Option(None, "--ctx", "-c")):
    """Really load a model into ollama."""
    try:
        _ollama().load(name, num_ctx=ctx)
        con.print(f"[green]loaded {name}")
    except Exception as e:
        con.print(f"[red]{escape(str(e))}")
        raise typer.Exit(1)


@app.command()
def unload(name: str):
    """Evict a model from VRAM."""
    if not _ollama().unload(name):
        con.print(f"[red]ollama refused to unload {escape(name)}")
        raise typer.Exit(1)
    con.print(f"[green]✓[/] unloaded {name}")


@app.command()
def measurements():
    """Past VRAM measurements."""
    st = State(_cfg())
    t = Table(title="measurements")
    for c in ("id", "when", "model", "ctx", "Δ vram"):
        t.add_column(c)
    for v in st.db.measurements():
        d = v["data"]
        t.add_row(str(v["id"]),
                  time.strftime("%m-%d %H:%M", time.localtime(v["ts"])),
                  v["model"], str(v.get("ctx") or "?"),
                  f"{d.get('ps_vram_gb', '?')} GiB")
    con.print(t)


if __name__ == "__main__":
    app()
