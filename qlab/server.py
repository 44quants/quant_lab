"""QuantLab server — REST + SSE + static UI.

qlab serve → http://127.0.0.1:8402

Every endpoint needs the auth token (Bearer or qlab_token cookie) except
/api/health, /api/login, and static assets. `qlab token` prints it.
"""
from __future__ import annotations

import asyncio
import hmac
import json
import threading
import time
from pathlib import Path
from typing import Any

import httpx
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import (FileResponse, JSONResponse, StreamingResponse)
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

from . import __version__
from .config import Config, ensure_token
from .db import DB
from .hw import Hardware, detect, ollama_server_env, runner_vram
from .ollama import (OllamaClient, model_name_ok, registry_name, canon_name)

WEB = Path(__file__).parent / "web"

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
        if self._loop:
            for q in list(self._subs):
                self._loop.call_soon_threadsafe(q.put_nowait, ev)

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
            try:
                q.put_nowait(self.SHUTDOWN)
            except asyncio.QueueFull:
                pass


class State:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.db = DB(cfg.db_path)
        self.ollama = OllamaClient(cfg.ollama_url)
        self.bus = Bus()
        self.pulls: dict[str, dict] = {}
        self.measure_job: dict = {"running": False}
        self._tags_cache: tuple[float, list] = (0.0, [])
        self._arch_cache: dict[str, tuple[float, dict]] = {}
        self._hw: Hardware | None = None
        self._hw_ts = 0.0

    def hw(self, max_age: float = 5.0) -> Hardware:
        now = time.time()
        if self._hw is None or now - self._hw_ts > max_age:
            self._hw = detect(self.cfg)
            self._hw_ts = now
        return self._hw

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
        if not tags:
            return None
        m = min(tags, key=lambda t: t.get("size") or 1e15)
        return m.get("name") or m.get("model")


def _gpu_snapshot() -> dict[int, float]:
    """per-GPU used GiB (nvidia-smi); empty dict without NVIDIA."""
    hw = detect()
    return {g.index: g.used_gb for g in hw.gpus if not g.virtual}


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
    def prog(ev: dict) -> None:
        st = state.pulls.get(name, {})
        st["ts"] = time.time()
        st["status"] = ev.get("status", st.get("status", ""))
        if ev.get("total") and ev.get("completed") is not None:
            st["pct"] = round(100 * ev["completed"] / ev["total"], 1)
            st["done_gb"] = round(ev["completed"] / 1e9, 2)
            st["total_gb"] = round(ev["total"] / 1e9, 2)
        state.bus.publish({"kind": "pull", "name": name, **st})
    try:
        state.ollama.pull(name, prog)
        state.pulls[name].update({"status": "done", "pct": 100.0})
        state._tags_cache = (0.0, [])
        state.bus.publish({"kind": "pull", "name": name,
                           "status": "done", "pct": 100.0})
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
        ev("start", f"snapshotting VRAM before load…")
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
            time.sleep(1.5)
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

    app = FastAPI(title="QuantLab", version=__version__)
    app.state.ql = state
    app.state.bus = state.bus

    # ------------------------------------------------------------ auth
    # Token auth + host/origin guards. Localhost-only doesn't stop drive-by
    # browser POSTs to 127.0.0.1 — the token does; the Host/Origin checks
    # stop DNS-rebinding and cross-site form posts before that.
    OPEN_PATHS = {"/login", "/api/login", "/api/health",
                  "/style.css", "/app.js", "/logo.svg",
                  "/favicon.svg", "/favicon.ico", "/apple-touch-icon.png"}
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
        if p in OPEN_PATHS or p.startswith("/static/"):
            return await call_next(request)
        tok = ((request.headers.get("authorization") or "")
               .removeprefix("Bearer ").strip()
               or request.cookies.get("qlab_token")
               or request.query_params.get("token"))
        if not tok or not hmac.compare_digest(tok, current_token()):
            if p.startswith("/api/") or request.method != "GET":
                return JSONResponse({"detail": "unauthorized — run "
                                            "`qlab token` for the API token"}, 401)
            from fastapi.responses import RedirectResponse
            # keep ?token= through the redirect — login.html trades it
            return RedirectResponse(
                "/login" + (f"?{request.url.query}" if request.url.query else ""))
        return await call_next(request)

    @app.on_event("startup")
    async def _startup():
        state.bus.bind(asyncio.get_running_loop())

    # ---------------- meta

    @app.get("/api/health")
    def health():
        return {"ok": True, "version": __version__,
                "ollama": state.ollama.version() if state.ollama.up() else None}

    @app.post("/api/login")
    def login(body: LoginBody):
        if hmac.compare_digest(body.token.strip(), current_token()):
            r = JSONResponse({"ok": True})
            r.set_cookie("qlab_token", current_token(), httponly=True, samesite="strict")
            return r
        return JSONResponse({"ok": False}, 401)

    @app.get("/login")
    def login_page():
        return FileResponse(WEB / "login.html")

    @app.get("/api/agent")
    def agent_manifest():
        return {
            "app": "quantlab", "version": __version__,
            "motto": "Unmagic AI",
            "concepts": {
                "tabs": "learning path: start → tokens → neuron → grow → "
                        "anatomy → generate → hardware",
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
                "POST /api/chat": "{model, messages, options} → reply + metrics",
                "POST /api/gen": "{model, prompt, options, logprobs} → text + ids + probs",
                "POST /api/gen/stream": "same, NDJSON streamed token-by-token",
                "POST /api/embed": "{model, inputs[]} → vectors (if server supports)",
                "POST /api/measure": "{name, ctx} → VRAM measurement job (SSE)",
                "GET /api/measurements": "history",
                "POST /api/models/{name}/load|unload": "real load / evict",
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
        hw = detect(state.cfg)
        env = ollama_server_env(state.cfg.ollama_conf)
        return {**hw.to_dict(),
                "ollama_env": env,
                "runner_vram": runner_vram(),
                "ollama_version": state.ollama.version(),
                "ollama_up": state.ollama.up()}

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
                "teach_model": registry_name(state.teach_model() or "")
                if state.teach_model() else None,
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
                                  options=_clean_options(body.options),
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
                body.model, body.prompt, options=_clean_options(body.options),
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
                        options=_clean_options(body.options),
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
        cur = state.pulls.get(name)
        if cur and cur.get("status") not in ("done", "error", "stale"):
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
        try:
            state.ollama.load(name, num_ctx=ctx, num_gpu=b.num_gpu,
                              num_parallel=b.num_parallel,
                              keep_alive=b.keep_alive
                              if b.keep_alive is not None
                              else state.cfg.keep_alive,
                              timeout_s=600)
            return {"ok": True}
        except Exception as e:
            return JSONResponse({"error": str(e)[:300]}, 502)

    @app.post("/api/models/{name:path}/unload")
    def unload(name: str):
        state.ollama.unload(name)
        return {"ok": True}

    @app.post("/api/measure")
    def measure(body: MeasureBody):
        if not model_name_ok(body.name):
            return JSONResponse({"error": "invalid name"}, 400)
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
        return FileResponse(WEB / "index.html")

    app.mount("/", StaticFiles(directory=str(WEB)), name="static")
    return app


def serve(cfg: Config | None = None) -> None:
    cfg = cfg or Config()
    app = create_app(cfg)
    tok = ensure_token(cfg.conf_dir)
    print(f"QuantLab → http://127.0.0.1:{cfg.port}", flush=True)
    print(f"login → http://127.0.0.1:{cfg.port}/?token={tok}", flush=True)
    # open SSE connections hold the shutdown otherwise → zombie daemon;
    # closing the bus lets their tasks end before the graceful timeout
    class _Server(uvicorn.Server):
        async def shutdown(self, sockets=None) -> None:
            app.state.bus.close()
            await super().shutdown(sockets)

    _Server(uvicorn.Config(app, host="127.0.0.1", port=cfg.port,
                           log_level="warning",
                           timeout_graceful_shutdown=3)).run()
