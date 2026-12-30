# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""QuantLab server — REST + SSE + static UI.

qlab serve → http://127.0.0.1:8402

Every endpoint needs the auth token (Bearer or qlab_token cookie) except
/api/health, /api/login, and static assets. `qlab token` prints it.
"""
from __future__ import annotations

import asyncio
import contextlib
import hmac
import json
import struct
import threading
import time
from typing import Any

import httpx
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import (JSONResponse, RedirectResponse, Response,
                               StreamingResponse)
from pydantic import BaseModel, field_validator

from .webui import Assets, page
from . import __version__, weights
from .config import Config, ensure_token
from .db import DB
from .hw import _cached, detect, detect_gpus, ollama_server_env, runner_vram
from .ollama import (OllamaClient, model_name_ok, registry_name, canon_name)


_OPT_KEYS = {"temperature": float, "top_p": float, "top_k": int,
             "seed": int, "num_predict": int, "num_ctx": int,
             "repeat_penalty": float, "num_gpu": int,
             "presence_penalty": float, "frequency_penalty": float}


def _clean_options(raw: dict | None) -> dict:
    """Whitelist ollama options with light type coercion."""
    out: dict[str, Any] = {}
    for k, v in (raw or {}).items():
        if k not in _OPT_KEYS or v is None:
            continue
        try:
            out[k] = _OPT_KEYS[k](v)
        except (TypeError, ValueError):
            continue
    if "num_predict" in out:
        out["num_predict"] = int(max(-1, min(8192, out["num_predict"])))
    if "num_ctx" in out:
        out["num_ctx"] = int(max(64, min(1048576, out["num_ctx"])))
    if "temperature" in out:
        out["temperature"] = max(0.0, min(5.0, out["temperature"]))
    return out


class ChatBody(BaseModel):
    model: str
    messages: list[dict]
    options: dict | None = None
    keep_alive: str | None = None
    think: bool | None = None


class GenBody(BaseModel):
    model: str
    prompt: str
    options: dict | None = None
    logprobs: int = 0
    keep_alive: str | None = None
    raw: bool = False

    @field_validator("prompt")
    @classmethod
    def _nonblank_prompt(cls, v: str) -> str:
        # ollama treats a blank prompt as a keep-alive/model-load request —
        # the lab has a dedicated load endpoint for that, so reject it here.
        if not v.strip():
            raise ValueError("prompt is empty")
        return v


class EmbedBody(BaseModel):
    model: str
    inputs: list[str]


class PullBody(BaseModel):
    name: str


class LoadBody(BaseModel):
    ctx: int | None = None
    num_gpu: int | None = None
    num_parallel: int | None = None
    keep_alive: str | None = None


class MeasureBody(BaseModel):
    name: str
    ctx: int | None = None
    unload_after: bool = False

    def clamped_ctx(self) -> int | None:
        if self.ctx is None:
            return None
        return int(max(64, min(1048576, self.ctx)))


class JournalBody(BaseModel):
    tab: str
    kind: str
    data: dict = {}


class TokenizeBody(BaseModel):
    text: str


class LoginBody(BaseModel):
    token: str


class Bus:
    """SSE fan-out — worker threads publish, async subscribers consume."""

    def __init__(self) -> None:
        self._subs: list[asyncio.Queue] = []
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def publish(self, ev: dict) -> None:
        if self._loop and not self._loop.is_closed():
            self._loop.call_soon_threadsafe(self._deliver, ev)

    def _deliver(self, ev: dict) -> None:
        for q in list(self._subs):
            if q.full():        # a stalled tab loses its oldest events, never
                q.get_nowait()  # memory and never the newest state
            q.put_nowait(ev)

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=1000)
        self._subs.append(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        if q in self._subs:
            self._subs.remove(q)

    SHUTDOWN: dict = {"type": "__shutdown__"}

    def close(self) -> None:
        """Wake SSE subscribers so their request tasks end on shutdown."""
        for q in list(self._subs):
            if q.full():
                q.get_nowait()
            q.put_nowait(self.SHUTDOWN)


class State:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.db = DB(cfg.db_path)
        self.ollama = OllamaClient(cfg.ollama_url)
        self.bus = Bus()
        self.pulls: dict[str, dict] = {}
        self.measure_job: dict = {"running": False}
        self.job_lock = threading.Lock()     # pulls + measure: check-then-start
        self._tags_cache: tuple[float, list] = (0.0, [])
        self._arch_cache: dict[str, tuple[float, dict]] = {}

    def options(self, model: str, raw: dict | None) -> dict:
        """Whitelisted options, with a context the student can live with.

        ollama reloads a model whenever num_ctx differs from the resident one,
        and its own default can be the full native window — 256k of KV cache
        to answer "hi". So: what's loaded stays loaded as it is, anything else
        starts at lab_ctx."""
        out = _clean_options(raw)
        if "num_ctx" not in out:
            ctx = None
            try:
                ctx = next((p.get("context_length") for p in self.ollama.ps()
                            if canon_name(p.get("name") or "") == canon_name(model)), None)
                native = self.arch(model).get("ctx_native") or self.cfg.lab_ctx
            except Exception:      # let the real call report what's wrong
                return out
            out["num_ctx"] = ctx or min(self.cfg.lab_ctx, native)
        return out

    def tags(self, max_age: float = 15.0) -> list[dict]:
        now = time.time()
        if now - self._tags_cache[0] > max_age:
            self._tags_cache = (now, self.ollama.list_models())
        return self._tags_cache[1]

    def arch(self, name: str, max_age: float = 300.0) -> dict:
        hit = self._arch_cache.get(canon_name(name))
        now = time.time()
        if hit and now - hit[0] < max_age:
            return hit[1]
        a = self.ollama.arch(name)
        self._arch_cache[canon_name(name)] = (now, a)
        return a

    def teach_model(self) -> str | None:
        """Smallest installed model — the lab's demo subject."""
        if self.cfg.default_model:
            return self.cfg.default_model
        try:
            tags = self.tags()
        except Exception:
            return None
        # an embedding model is usually the smallest file and can't say a word
        tags = [t for t in tags if not _embeds(t)]
        if not tags:
            return None
        m = min(tags, key=lambda t: t.get("size") or 1e15)
        return m.get("name") or m.get("model")


def _gpu_snapshot() -> dict[int, float]:
    """per-GPU used GiB (nvidia-smi); empty dict without NVIDIA."""
    return {g.index: g.used_gb for g in detect_gpus()}


def _embeds(tag: dict) -> bool:
    fam = ((tag.get("details") or {}).get("family") or "").lower()
    return "bert" in fam or "embed" in (tag.get("name") or "").lower()


def _metrics(r: dict) -> dict:
    """Normalise ollama timing counters into a friendly metrics block."""
    pe = r.get("prompt_eval_count") or 0
    ev = r.get("eval_count") or 0
    ev_ns = r.get("eval_duration") or 0
    pe_ns = r.get("prompt_eval_duration") or 0
    load_ns = r.get("load_duration") or 0
    return {
        "prompt_tokens": pe,
        "gen_tokens": ev,
        "load_s": round(load_ns / 1e9, 2),
        "prompt_s": round(pe_ns / 1e9, 2),
        "gen_s": round(ev_ns / 1e9, 2),
        "tok_per_s": round(ev / (ev_ns / 1e9), 1) if ev_ns else None,
        "prompt_tok_per_s": round(pe / (pe_ns / 1e9), 1) if pe_ns else None,
        "done_reason": r.get("done_reason") or "",
    }


# ------------------------------------------------------------ workers

def _pull_worker(state: State, name: str) -> None:
    layers: dict[str, tuple[int, int]] = {}
    sent = 0.0

    def prog(ev: dict) -> None:
        nonlocal sent
        st = state.pulls.setdefault(name, {})
        now = time.time()
        changed = ev.get("status") != st.get("status")
        st["ts"] = now
        st["status"] = ev.get("status", st.get("status", ""))
        if ev.get("total"):
            # a tag is several blobs — report the sum, or the bar runs to
            # 100% once per layer
            layers[ev.get("digest") or ""] = (ev.get("completed") or 0, ev["total"])
            done = sum(d for d, _ in layers.values())
            total = sum(t for _, t in layers.values())
            st["pct"] = round(100 * done / total, 1)
            st["done_gb"] = round(done / 1e9, 2)
            st["total_gb"] = round(total / 1e9, 2)
        if changed or now - sent > 0.25:      # ollama ticks far faster than eyes
            sent = now
            state.bus.publish({"kind": "pull", "name": name, **st})
    try:
        state.ollama.pull(name, prog)
        state.pulls[name].update({"status": "done", "pct": 100.0})
        state._tags_cache = (0.0, [])   # force refresh
        state.bus.publish({"kind": "pull", "name": name, "status": "done", "pct": 100.0})
    except Exception as e:
        state.pulls[name].update({"status": "error", "error": str(e)[:300]})
        state.bus.publish({"kind": "pull", "name": name,
                           "status": "error", "error": str(e)[:300]})


def _measure_worker(state: State, name: str, ctx: int | None,
                    unload_after: bool) -> None:
    """VRAM experiment: snapshot GPUs → (re)load → snapshot → ps → delta."""
    job = state.measure_job
    def ev(kind: str, msg: str = "", data: dict | None = None) -> None:
        state.bus.publish({"kind": "measure", "ev": kind, "model": name,
                           "msg": msg, "data": data or {}})
    try:
        ev("start", "snapshotting VRAM before load…")
        before = _gpu_snapshot()
        try:
            before_ps = {canon_name(p.get("name") or "")
                         for p in state.ollama.ps()}
        except Exception:
            before_ps = set()
        already = canon_name(name) in before_ps
        if already:
            ev("unload", f"{name} already resident — evicting for a clean read")
            state.ollama.unload(name)
            for _ in range(40):          # the runner takes a moment to exit
                if canon_name(name) not in {canon_name(p.get("name") or "")
                                            for p in state.ollama.ps()}:
                    break
                time.sleep(0.5)
            time.sleep(1.0)              # …and the driver to free its pages
            before = _gpu_snapshot()

        t0 = time.time()
        ev("load", f"loading {name} (ctx={ctx or 'default'}) — "
                   "weights are being copied to the GPU…")
        state.ollama.load(name, num_ctx=ctx,
                          keep_alive=state.cfg.keep_alive,
                          timeout_s=600)
        load_s = time.time() - t0

        after = _gpu_snapshot()
        ps_row = None
        for p in state.ollama.ps():
            if canon_name(p.get("name") or "") == canon_name(name):
                ps_row = p
        deltas = {i: round(after.get(i, 0.0) - before.get(i, 0.0), 2)
                  for i in set(before) | set(after)}
        ps_vram = ((ps_row.get("size_vram") or 0) / 1024 ** 3) if ps_row else 0.0
        ps_ram = 0.0
        if ps_row:
            ps_ram = max(0.0, ((ps_row.get("size") or 0)
                               - (ps_row.get("size_vram") or 0)) / 1024 ** 3)
        result = {
            "model": name,
            "ctx": (ps_row or {}).get("context_length") or ctx,
            "load_s": round(load_s, 1),
            "gpu_delta_gb": deltas,
            "ps_vram_gb": round(ps_vram, 2),
            "ps_ram_gb": round(ps_ram, 2),
            "gpus_before": before, "gpus_after": after,
        }
        mid = state.db.add_measurement(name, ctx, "vram", result)
        result["id"] = mid
        job.update({"running": False, "last": result})
        ev("done", f"measured +{round(sum(deltas.values()), 2)} GiB", result)
        if unload_after:
            state.ollama.unload(name)
            ev("unload", f"{name} evicted (experiment clean-up)")
    except Exception as e:
        job.update({"running": False, "error": str(e)[:400]})
        ev("error", str(e)[:400])


# ------------------------------------------------------------ app

def create_app(cfg: Config | None = None) -> FastAPI:
    cfg = cfg or Config()
    state = State(cfg)
    token_file = cfg.conf_dir / "token"
    _token_cache = {"val": ensure_token(cfg.conf_dir), "mtime": -1}

    def current_token() -> str:
        # Re-read only when the file changed — `qlab token --rotate`
        # applies to a running daemon on the next request.
        try:
            mtime = token_file.stat().st_mtime_ns
        except FileNotFoundError:
            mtime = -1
        if mtime != _token_cache["mtime"]:
            _token_cache.update(val=ensure_token(cfg.conf_dir), mtime=mtime)
        return _token_cache["val"]

    @contextlib.asynccontextmanager
    async def lifespan(_app: FastAPI):
        state.bus.bind(asyncio.get_running_loop())
        yield

    app = FastAPI(title="QuantLab", version=__version__, lifespan=lifespan)
    app.state.ql = state
    app.state.bus = state.bus

    # ------------------------------------------------------------ auth
    # Token auth + host/origin guards. Localhost-only doesn't stop drive-by
    # browser POSTs to 127.0.0.1 — the token does; the Host/Origin checks
    # stop DNS-rebinding and cross-site form posts before that.
    OPEN_PATHS = {"/login", "/api/login", "/api/health"}
    ASSETS = (".js", ".css", ".svg", ".png", ".ico")    # what the login page needs
    LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}

    @app.middleware("http")
    async def auth(request: Request, call_next):
        p = request.url.path
        host = (request.headers.get("host") or "").rsplit(":", 1)[0].strip("[]")
        if host not in LOCAL_HOSTS:
            return JSONResponse({"detail": "forbidden host"}, 403)
        if request.method in ("POST", "PUT", "DELETE", "PATCH"):
            origin = request.headers.get("origin")
            if origin is not None:
                oh = (origin.split("://", 1)[-1]
                      .rsplit(":", 1)[0].strip("[]"))
                if oh not in LOCAL_HOSTS:
                    return JSONResponse({"detail": "forbidden origin"}, 403)
        if p in OPEN_PATHS or (p.endswith(ASSETS) and not p.startswith("/api/")):
            return await call_next(request)
        tok = ((request.headers.get("authorization") or "")
               .removeprefix("Bearer ").strip()
               or request.cookies.get("qlab_token")
               or request.query_params.get("token"))
        # bytes: compare_digest raises on non-ascii str, and a stray header
        # should be a 401, not a 500
        if not tok or not hmac.compare_digest(tok.encode(), current_token().encode()):
            if p.startswith("/api/") or request.method != "GET":
                return JSONResponse({"detail": "unauthorized — run "
                                            "`qlab token` for the API token"}, 401)
            # keep ?token= through the redirect — login.html trades it
            return RedirectResponse(
                "/login" + (f"?{request.url.query}" if request.url.query else ""))
        return await call_next(request)

    @app.middleware("http")
    async def headers(request: Request, call_next):
        resp = await call_next(request)
        h = resp.headers
        h["X-Content-Type-Options"] = "nosniff"
        h["X-Frame-Options"] = "DENY"            # no clickjacking a reset button
        h["Referrer-Policy"] = "no-referrer"     # ?token= must not travel
        # always revalidate (cheap 304s) — an upgraded daemon must never be
        # driven by last week's cached JS
        h.setdefault("Cache-Control", "no-cache")
        return resp

    # ---------------- meta

    @app.get("/api/health")
    def health():
        v = state.ollama.version()
        return {"ok": True, "version": __version__, "ollama": None if v == "?" else v}

    @app.post("/api/login")
    def login(body: LoginBody):
        if hmac.compare_digest(body.token.strip().encode(), current_token().encode()):
            r = JSONResponse({"ok": True})
            r.set_cookie("qlab_token", current_token(), httponly=True,
                         samesite="strict", max_age=365 * 86400)
            return r
        return JSONResponse({"ok": False}, 401)

    @app.get("/login")
    def login_page():
        return page("login.html")

    @app.get("/api/agent")
    def agent_manifest():
        return {
            "app": "quantlab", "version": __version__,
            "motto": "Unmagic AI",
            "concepts": {
                "tabs": "17 lessons, one hash route each: #/start #/tokens #/meaning "
                        "#/chat #/neuron #/grow #/attention #/anatomy #/generate "
                        "#/hardware #/think #/truth #/shape #/inject #/hands "
                        "#/scale #/clinic",
                "teach_model": "smallest installed model, used for demos",
                "measure": "VRAM experiment — real nvidia-smi delta around "
                           "a model load",
                "logprobs": "top-N candidate tokens + log-probabilities per "
                            "generated token — the model's 'inner voice'",
            },
            "endpoints": {
                "GET /api/hw": "detected hardware + runner VRAM",
                "GET /api/models": "local models + arch + resident state + teach_model",
                "GET /api/models/{name}/arch": "architecture detail",
                "GET /api/models/{name}/weights": "?n= → real weights read from the file",
                "GET /api/models/{name}/file": "settings + tensor table of the file",
                "GET /api/models/{name}/tensor": "?t=<tensor> → its raw bytes",
                "GET /api/models/{name}/vocab": "every chunk, in id order",
                "POST /api/models/{name}/tokenize": "{text} → the model's own chunks + ids",
                "POST /api/chat": "{model, messages, options} → reply + metrics",
                "POST /api/gen": "{model, prompt, options, logprobs} → text + ids + probs",
                "POST /api/gen/stream": "same, NDJSON streamed token-by-token",
                "POST /api/embed": "{model, inputs[]} → vectors (if server supports)",
                "POST /api/measure": "{name, ctx} → VRAM measurement job (SSE)",
                "GET /api/measurements": "history",
                "POST /api/models/{name}/load|unload": "real load / evict; load returns load_s",
                "GET /api/ps": "resident models",
                "POST /api/models/pull": "pull from registry (SSE progress)",
                "GET|POST /api/journal": "lab journal entries",
                "GET /api/events": "SSE: pull/measure progress",
            },
        }

    @app.get("/api/events")
    async def events(request: Request):
        q = state.bus.subscribe()

        async def gen():
            try:
                yield "retry: 2000\n\n"
                while True:
                    if await request.is_disconnected():
                        break
                    try:
                        ev = await asyncio.wait_for(q.get(), timeout=15)
                        if ev is Bus.SHUTDOWN:
                            break
                        yield f"data: {json.dumps(ev)}\n\n"
                    except asyncio.TimeoutError:
                        yield ": ping\n\n"
            finally:
                state.bus.unsubscribe(q)

        return StreamingResponse(gen(), media_type="text/event-stream")

    # ---------------- hardware

    @app.get("/api/hw")
    def hardware():
        hw = _cached("hw", 1.0, lambda: detect(state.cfg))   # several tabs, one probe
        env = ollama_server_env(state.cfg.ollama_conf)
        v = state.ollama.version()
        return {**hw.to_dict(),
                "ollama_env": env,
                "runner_vram": runner_vram(),
                "ollama_version": v, "ollama_up": v != "?"}

    # ---------------- models

    @app.get("/api/models")
    def models():
        try:
            tags = state.tags(max_age=0)
        except Exception as e:
            return JSONResponse({"error": f"ollama unreachable: {e}"}, 502)
        try:
            ps = state.ollama.ps()
            ps_names = {canon_name(p.get("name") or "") for p in ps}
        except Exception:
            ps, ps_names = [], set()
        rows = []
        for m in tags:
            name = m.get("name") or ""
            rows.append({
                "name": registry_name(name),
                "raw_name": name,
                "canon": canon_name(name),
                "size_gb": round((m.get("size") or 0) / 1e9, 2),
                "size_gib": round((m.get("size") or 0) / 1024 ** 3, 2),
                "quant": (m.get("details") or {}).get("quantization_level", ""),
                "param_size": (m.get("details") or {}).get("parameter_size", ""),
                "family": (m.get("details") or {}).get("family", ""),
                "loaded": canon_name(name) in ps_names,
            })
        return {"models": rows,
                "teach_model": registry_name(state.teach_model() or "") or None,
                "ps": [{"name": p.get("name"),
                        "size_gib": round((p.get("size") or 0) / 1024 ** 3, 2),
                        "vram_gib": round((p.get("size_vram") or 0) / 1024 ** 3, 2),
                        "context_length": p.get("context_length"),
                        "expires_at": p.get("expires_at")} for p in ps]}

    @app.get("/api/models/{name:path}/arch")
    def model_arch(name: str):
        if not model_name_ok(name):
            return JSONResponse({"error": "invalid name"}, 400)
        try:
            return state.arch(name)
        except httpx.HTTPStatusError as e:
            return JSONResponse({"error": f"ollama HTTP {e.response.status_code}"}, 502)
        except Exception as e:
            return JSONResponse({"error": str(e)[:300]}, 502)

    def _file(name: str, fn):
        """Run fn(path of the model's GGUF), with every failure as a clean answer."""
        if not model_name_ok(name):
            return JSONResponse({"error": "invalid name"}, 400)
        root = ollama_server_env(state.cfg.ollama_conf).get("OLLAMA_MODELS", "")
        path = weights.blob_path(name, root) if root else None
        if not path:
            return JSONResponse({"error": "no readable model file"}, 404)
        try:
            return fn(path)
        except (OSError, ValueError, KeyError, struct.error) as e:
            return JSONResponse({"error": f"can't read this file: {e}"[:300]}, 422)

    @app.get("/api/models/{name:path}/weights")
    def model_weights(name: str, n: int = 512):
        """The first n numbers of one attention matrix, read off the disk."""
        return _file(name, lambda p: weights.sample(p, max(16, min(4096, n))))

    @app.get("/api/models/{name:path}/file")
    def model_file(name: str):
        """The file's table of contents: settings + every tensor's name and shape."""
        def info(p):
            m = weights.model(p)
            return {"name": name, "tensors": m.tensors,
                    "meta": {k: v for k, v in m.meta.items()
                             if v is not None and not k.startswith("tokenizer.chat")}}
        return _file(name, info)

    @app.get("/api/models/{name:path}/tensor")
    def model_tensor(name: str, t: str):
        """One tensor's raw bytes, for the model that runs in the page."""
        def raw(p):
            m = weights.model(p)
            if m.tensors[t]["bytes"] > 256 << 20:
                raise ValueError("too big for a browser page")
            return Response(m.read(t), media_type="application/octet-stream")
        return _file(name, raw)

    @app.get("/api/models/{name:path}/vocab")
    def model_vocab(name: str):
        """Every chunk the model knows, in id order."""
        def vocab(p):
            tok = weights.tokenizer(p)
            return {"vocab": [tok.text(i) for i in range(len(tok.tokens))]}
        return _file(name, vocab)

    @app.post("/api/models/{name:path}/tokenize")
    def model_tokenize(name: str, body: TokenizeBody):
        """Text → the model's own chunks and ids, no inference."""
        def cut(p):
            tok = weights.tokenizer(p)
            return {"tokens": [{"id": i, "text": tok.text(i)} for i in tok.encode(body.text[:4000])]}
        return _file(name, cut)

    @app.get("/api/ps")
    def ps():
        try:
            return {"models": state.ollama.ps()}
        except Exception as e:
            return JSONResponse({"error": str(e)}, 502)

    # ---------------- inference

    def _chat_or_gen_error(e: Exception) -> JSONResponse:
        return JSONResponse({"error": str(e)[:400]}, 502)

    @app.post("/api/chat")
    def chat(body: ChatBody):
        if not model_name_ok(body.model):
            return JSONResponse({"error": "invalid model name"}, 400)
        msgs = [{"role": m.get("role"), "content": str(m.get("content") or "")[:16000]}
                for m in body.messages[-40:]
                if m.get("role") in ("system", "user", "assistant")]
        if not msgs:
            return JSONResponse({"error": "no messages"}, 400)
        try:
            r = state.ollama.chat(body.model, msgs,
                                  options=state.options(body.model, body.options),
                                  keep_alive=body.keep_alive
                                  if body.keep_alive is not None
                                  else state.cfg.keep_alive,
                                  think=body.think)
            msg = r.get("message") or {}
            out = {"reply": msg.get("content") or "",
                   "metrics": _metrics(r)}
            if msg.get("thinking"):
                out["thinking"] = msg["thinking"]
            return out
        except Exception as e:
            return _chat_or_gen_error(e)

    @app.post("/api/gen")
    def gen(body: GenBody):
        if not model_name_ok(body.model):
            return JSONResponse({"error": "invalid model name"}, 400)
        if len(body.prompt) > 20000:
            return JSONResponse({"error": "prompt too long"}, 400)
        try:
            r = state.ollama.generate(
                body.model, body.prompt,
                options=state.options(body.model, body.options),
                logprobs=max(0, min(20, body.logprobs)),
                keep_alive=body.keep_alive, raw=body.raw)
            out = {"response": r.get("response") or "",
                   "context": r.get("context") or [],
                   "metrics": _metrics(r)}
            if r.get("logprobs"):
                out["logprobs"] = r["logprobs"]
            return out
        except Exception as e:
            return _chat_or_gen_error(e)

    @app.post("/api/gen/stream")
    def gen_stream(body: GenBody):
        """NDJSON passthrough — the UI watches tokens arrive one by one."""
        if not model_name_ok(body.model):
            return JSONResponse({"error": "invalid model name"}, 400)
        if len(body.prompt) > 20000:
            return JSONResponse({"error": "prompt too long"}, 400)

        def pump():
            try:
                for ev in state.ollama.generate_stream(
                        body.model, body.prompt,
                        options=state.options(body.model, body.options),
                        logprobs=max(0, min(20, body.logprobs)),
                        keep_alive=body.keep_alive, raw=body.raw):
                    yield json.dumps(ev) + "\n"
            except Exception as e:
                yield json.dumps({"error": str(e)[:400], "done": True}) + "\n"

        return StreamingResponse(pump(), media_type="application/x-ndjson")

    @app.post("/api/embed")
    def embed(body: EmbedBody):
        if not model_name_ok(body.model):
            return JSONResponse({"error": "invalid model name"}, 400)
        ins = [s[:2000] for s in body.inputs[:24] if s.strip()]
        if not ins:
            return JSONResponse({"error": "no inputs"}, 400)
        try:
            return state.ollama.embed(body.model, ins)
        except Exception as e:
            return _chat_or_gen_error(e)

    # ---------------- pulls / loads / measure

    @app.post("/api/models/pull")
    def pull(body: PullBody):
        name = body.name.strip()
        if not model_name_ok(name):
            return JSONResponse({"error": "invalid name"}, 400)
        with state.job_lock:
            cur = state.pulls.get(name)
            if cur and cur.get("status") not in ("done", "error"):
                return {"ok": True, "already_pulling": True}
            state.pulls[name] = {"status": "starting", "pct": None}
        threading.Thread(target=_pull_worker, args=(state, name),
                         daemon=True).start()
        return {"ok": True}

    @app.get("/api/pulls")
    def pulls():
        return {"pulls": state.pulls}

    @app.post("/api/models/{name:path}/load")
    def load_model(name: str, body: LoadBody | None = None):
        if not model_name_ok(name):
            return JSONResponse({"error": "invalid name"}, 400)
        b = body or LoadBody()
        ctx = (int(max(64, min(1048576, b.ctx))) if b.ctx is not None
               else None)
        t0 = time.monotonic()
        try:
            state.ollama.load(name, num_ctx=ctx, num_gpu=b.num_gpu,
                              num_parallel=b.num_parallel,
                              keep_alive=b.keep_alive
                              if b.keep_alive is not None
                              else state.cfg.keep_alive,
                              timeout_s=600)
            return {"ok": True, "load_s": round(time.monotonic() - t0, 2)}
        except Exception as e:
            return JSONResponse({"error": str(e)[:300]}, 502)

    @app.post("/api/models/{name:path}/unload")
    def unload(name: str):
        if not model_name_ok(name):
            return JSONResponse({"error": "invalid name"}, 400)
        if not state.ollama.unload(name):
            return JSONResponse({"error": f"ollama refused to unload {name}"}, 502)
        return {"ok": True}

    @app.post("/api/measure")
    def measure(body: MeasureBody):
        if not model_name_ok(body.name):
            return JSONResponse({"error": "invalid name"}, 400)
        with state.job_lock:
            if state.measure_job.get("running"):
                return JSONResponse({"error": "a measurement is already running"},
                                    409)
            state.measure_job = {"running": True, "started": time.time()}
        threading.Thread(
            target=_measure_worker,
            args=(state, body.name, body.clamped_ctx(), body.unload_after),
            daemon=True).start()
        return {"ok": True}

    @app.get("/api/measure/status")
    def measure_status():
        return state.measure_job

    @app.get("/api/measurements")
    def measurements():
        return {"items": state.db.measurements()}

    # ---------------- journal

    @app.get("/api/journal")
    def journal(limit: int = 100):
        return {"items": state.db.journal(min(max(limit, 1), 1000))}

    @app.post("/api/journal")
    def add_journal(body: JournalBody):
        jid = state.db.add_journal(body.tab[:32], body.kind[:32],
                                   {k: v for k, v in body.data.items()
                                    if isinstance(v, (str, int, float,
                                                      bool, list, dict))})
        return {"ok": True, "id": jid}

    # ---------------- static

    @app.get("/")
    def index():
        return page("index.html")

    app.mount("/", Assets(), name="static")
    return app


def port_busy(port: int) -> bool:
    import socket
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def serve(cfg: Config | None = None, open_browser: bool = False) -> None:
    cfg = cfg or Config()
    app = create_app(cfg)
    login = f"http://127.0.0.1:{cfg.port}/?token={ensure_token(cfg.conf_dir)}"
    print(f"QuantLab → http://127.0.0.1:{cfg.port}")
    print(f"login → {login}", flush=True)
    if open_browser:
        import webbrowser
        threading.Timer(0.8, webbrowser.open, (login,)).start()
    # open SSE connections hold the shutdown otherwise → zombie daemon;
    # closing the bus lets their tasks end before the graceful timeout
    class _Server(uvicorn.Server):
        async def shutdown(self, sockets=None) -> None:
            app.state.bus.close()
            await super().shutdown(sockets)

    _Server(uvicorn.Config(app, host="127.0.0.1", port=cfg.port,
                           log_level="warning",
                           timeout_graceful_shutdown=3)).run()
