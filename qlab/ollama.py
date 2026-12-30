# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Ollama client — model listing, arch metadata, chat/generate, load/unload,
pulls, streaming passthrough. Same surface as QuantFit's, plus teaching
endpoints (logprobs, embeddings, context ids)."""
from __future__ import annotations

import json
import re
from typing import Any, Callable, Iterator

import httpx


class OllamaError(Exception):
    pass


def _arch_key(info: dict, suffix: str) -> Any:
    """model_info keys are '<arch>.<field>' — grab by suffix."""
    for k, v in info.items():
        if k.endswith("." + suffix) or k == suffix:
            return v
    return None


def arch_summary(show: dict) -> dict[str, Any]:
    """Normalise /api/show output into the fields the lab teaches with."""
    info = show.get("model_info") or {}
    details = show.get("details") or {}
    arch = info.get("general.architecture") or details.get("family") or ""
    head_count = _arch_key(info, "attention.head_count") or 0
    head_kv = _arch_key(info, "attention.head_count_kv")
    emb = _arch_key(info, "embedding_length") or 0
    head_dim = (_arch_key(info, "attention.key_length")
                or _arch_key(info, "rope.dimension_count")
                or (emb // head_count if head_count else 0))
    sliding = _arch_key(info, "attention.sliding_window")
    vocab = _arch_key(info, "vocab_size") or 0
    return {
        "name": show.get("name") or "",
        "arch": arch,
        "params": info.get("general.parameter_count") or 0,
        "param_label": details.get("parameter_size") or "",
        "quant": details.get("quantization_level") or "",
        "family": details.get("family") or "",
        "layers": _arch_key(info, "block_count") or 0,
        "ctx_native": _arch_key(info, "context_length") or 0,
        "emb": emb,
        "heads": head_count,
        "kv_heads": head_kv if head_kv is not None else head_count,
        "head_dim": head_dim,
        "vocab": vocab,
        "expert_count": _arch_key(info, "expert_count") or 0,
        "experts_used": _arch_key(info, "expert_used_count") or 0,
        "sliding_window": sliding or 0,
        "capabilities": show.get("capabilities") or [],
        "license": (show.get("license") or "")[:400],
        "template": (show.get("template") or "")[:800],
    }


class OllamaClient:
    def __init__(self, base_url: str, timeout_s: int = 300):
        self.base_url = base_url.rstrip("/")
        self.timeout_s = timeout_s
        self._client = httpx.Client(
            base_url=self.base_url,
            timeout=httpx.Timeout(timeout_s, connect=10.0))

    def up(self) -> bool:
        try:
            return self._client.get("/api/version", timeout=5).status_code == 200
        except httpx.HTTPError:
            return False

    def version(self) -> str:
        try:
            return self._client.get("/api/version", timeout=5).json().get("version", "?")
        except Exception:
            return "?"

    def list_models(self) -> list[dict[str, Any]]:
        r = self._client.get("/api/tags")
        r.raise_for_status()
        return r.json().get("models", [])

    def ps(self) -> list[dict[str, Any]]:
        r = self._client.get("/api/ps", timeout=15)
        r.raise_for_status()
        return r.json().get("models", [])

    def show(self, model: str) -> dict[str, Any]:
        r = self._client.post("/api/show", json={"model": model}, timeout=30)
        r.raise_for_status()
        return r.json()

    def arch(self, model: str) -> dict[str, Any]:
        a = arch_summary(self.show(model))
        a["name"] = a["name"] or model   # /api/show doesn't echo the name back
        return a

    # ---------------- inference

    def chat(self, model: str, messages: list[dict], options: dict | None = None,
             keep_alive: str | None = None,
             think: bool | None = None) -> dict:
        body: dict[str, Any] = {"model": model, "messages": messages,
                                "stream": False}
        if options:
            body["options"] = options
        if think is not None:
            body["think"] = think
        if keep_alive is not None:
            body["keep_alive"] = keep_alive
        r = self._client.post("/api/chat", json=body,
                              timeout=self.timeout_s)
        if r.status_code != 200:
            raise OllamaError(f"chat failed HTTP {r.status_code}: {r.text[:300]}")
        return r.json()

    def generate(self, model: str, prompt: str, options: dict | None = None,
                 logprobs: int = 0, keep_alive: str | None = None,
                 raw: bool = False) -> dict:
        """Non-streaming /api/generate. logprobs=N → top-N alternatives per token."""
        body: dict[str, Any] = {"model": model, "prompt": prompt,
                                "stream": False, "raw": raw}
        if not raw:
            body["think"] = False      # short budgets: a native thinker would spend them unseen
        if options:
            body["options"] = options
        if logprobs:
            body["logprobs"] = True
            body["top_logprobs"] = max(1, min(20, logprobs))
        if keep_alive is not None:
            body["keep_alive"] = keep_alive
        r = self._client.post("/api/generate", json=body,
                              timeout=self.timeout_s)
        if r.status_code != 200:
            raise OllamaError(f"generate failed HTTP {r.status_code}: {r.text[:300]}")
        return r.json()

    def generate_stream(self, model: str, prompt: str,
                        options: dict | None = None, logprobs: int = 0,
                        keep_alive: str | None = None,
                        raw: bool = False) -> Iterator[dict]:
        """Streaming /api/generate — yields ollama's NDJSON objects."""
        body: dict[str, Any] = {"model": model, "prompt": prompt,
                                "stream": True, "raw": raw}
        if not raw:
            body["think"] = False
        if options:
            body["options"] = options
        if logprobs:
            body["logprobs"] = True
            body["top_logprobs"] = max(1, min(20, logprobs))
        if keep_alive is not None:
            body["keep_alive"] = keep_alive
        with self._client.stream("POST", "/api/generate", json=body,
                                 timeout=httpx.Timeout(None, connect=15.0)) as r:
            if r.status_code != 200:
                raise OllamaError(
                    f"generate failed HTTP {r.status_code}: {r.read().decode()[:300]}")
            for line in r.iter_lines():
                if not line:
                    continue
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    continue

    def embed(self, model: str, inputs: list[str]) -> dict:
        r = self._client.post("/api/embed",
                              json={"model": model, "input": inputs}, timeout=60)
        if r.status_code != 200:
            raise OllamaError(f"embed failed HTTP {r.status_code}: {r.text[:300]}")
        return r.json()

    # ---------------- lifecycle

    def load(self, model: str, num_ctx: int | None = None,
             num_gpu: int | None = None, num_parallel: int | None = None,
             keep_alive: str | None = None, timeout_s: float | None = None) -> dict:
        """Trigger a real load: 1-token generate waits for weights+KV alloc."""
        opts: dict[str, Any] = {"num_predict": 1}
        if num_ctx:
            opts["num_ctx"] = num_ctx
        if num_gpu is not None:
            opts["num_gpu"] = num_gpu
        if num_parallel:
            opts["num_parallel"] = num_parallel
        body = {"model": model, "prompt": "hi", "stream": False,
                "options": opts}
        if keep_alive is not None:
            body["keep_alive"] = keep_alive
        r = self._client.post("/api/generate", json=body,
                              timeout=timeout_s or self.timeout_s)
        if r.status_code != 200:
            raise OllamaError(f"load failed HTTP {r.status_code}: {r.text[:300]}")
        return r.json()

    def unload(self, model: str) -> bool:
        """Evict now. True when the server accepted it."""
        ok = False
        for url in ("/api/generate", "/api/chat"):
            try:
                body = ({"model": model, "prompt": "", "keep_alive": 0, "stream": False}
                        if url == "/api/generate"
                        else {"model": model, "messages": [], "keep_alive": 0, "stream": False})
                ok |= self._client.post(url, json=body, timeout=15).is_success
            except httpx.HTTPError:
                pass
        return ok

    def pull(self, name: str,
             on_progress: Callable[[dict], None] | None = None) -> None:
        """Blocking pull; on_progress gets ollama's status objects."""
        with self._client.stream("POST", "/api/pull", json={"name": name, "stream": True},
                                 timeout=httpx.Timeout(None, connect=15.0)) as r:
            if r.status_code != 200:
                raise OllamaError(f"pull failed HTTP {r.status_code}: {r.read().decode()[:300]}")
            for line in r.iter_lines():
                if not line:
                    continue
                try:
                    ev = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if on_progress:
                    on_progress(ev)
                if ev.get("status") == "success":
                    return
                if "error" in ev:
                    raise OllamaError(str(ev["error"]))
            raise OllamaError("pull stream ended without success status")


# ------------------------------------------------------------ name utils

_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._/-]*:[a-zA-Z0-9._-]+$|"
                      r"^[a-zA-Z0-9][a-zA-Z0-9._/-]*$")


def model_name_ok(name: str) -> bool:
    return bool(_NAME_RE.match(name)) and ".." not in name


def registry_name(name: str) -> str:
    return name.split("/", 1)[-1] if name.startswith("library/") else name


def base_tag(name: str) -> tuple[str, str]:
    if ":" in name:
        b, t = name.rsplit(":", 1)
        return b, t
    return name, "latest"


def canon_name(name: str) -> str:
    b, t = base_tag(name)
    return f"{registry_name(b)}:{t}"
