# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Real numbers out of a model file on disk.

The course claims a model is "a file of numbers"; this module opens the file
and reads them: a sample for the rain, the tokenizer's own vocabulary, and
whole tensors for the word map and the model that runs in the page
(web/tiny.js). Local GGUF only, no deps.
"""
from __future__ import annotations

import functools
import json
import math
import os
import re
import struct
from pathlib import Path
from typing import Any, BinaryIO

# GGUF scalar value types → struct format
_FMT = {0: "B", 1: "b", 2: "H", 3: "h", 4: "I", 5: "i", 6: "f", 7: "?",
        10: "Q", 11: "q", 12: "d"}
_TYPES = {0: "F32", 1: "F16", 2: "Q4_0", 8: "Q8_0", 12: "Q4_K", 30: "BF16"}


class _Reader:
    def __init__(self, f: BinaryIO):
        self.f = f

    def one(self, fmt: str) -> Any:
        fmt = "<" + fmt
        raw = self.f.read(struct.calcsize(fmt))
        return struct.unpack(fmt, raw)[0]

    def text(self) -> str:
        n = self.one("Q")
        if n > 1 << 24:                      # a damaged file, not a 16 MB word
            raise ValueError("gguf: impossible text length")
        return self.f.read(n).decode("utf-8", "replace")

    def value(self, t: int, keep: bool = False) -> Any:
        """A metadata value. Arrays are skipped (None), string arrays are read
        when `keep` is set."""
        if t == 8:
            return self.text()
        if t == 9:
            et, n = self.one("I"), self.one("Q")
            if et == 8 and keep:
                return [self.text() for _ in range(n)]
            if et == 8:
                for _ in range(n):
                    self.f.seek(self.one("Q"), 1)
            elif et in _FMT:
                self.f.seek(n * struct.calcsize("<" + _FMT[et]), 1)
            else:
                raise ValueError(f"gguf: nested array type {et}")
            return None
        return self.one(_FMT[t])


def blob_path(name: str, models_dir: str) -> str | None:
    """The GGUF blob behind an ollama model name, if we may read it."""
    base, _, tag = name.partition(":")
    ns, _, model = base.rpartition("/")
    root = Path(models_dir)
    for store in ("manifests-v2/ollama.com", "manifests/registry.ollama.ai"):
        try:
            man = json.loads((root / store / (ns or "library") / model / (tag or "latest")).read_text())
        except (OSError, ValueError):
            continue
        for layer in man.get("layers", []):
            if layer.get("mediaType", "").endswith(".model"):
                p = root / "blobs" / layer.get("digest", "").replace(":", "-")
                if os.access(p, os.R_OK):
                    return str(p)
    return None


def _half(b: bytes) -> tuple[float, ...]:
    return struct.unpack(f"<{len(b) // 2}e", b)


def _q4k_block(b: bytes) -> list[float]:
    """256 weights in 144 bytes: 8 groups of 32, each with a 6-bit scale and
    a 6-bit minimum, packed into 12 bytes (ggml's block_q4_K)."""
    d, dmin = _half(b[:4])
    s, qs = b[4:16], b[16:]
    scales = [x & 63 for x in s[:4]] + [(s[8 + i] & 15) | (s[i] >> 6) << 4 for i in range(4)]
    mins = [x & 63 for x in s[4:8]] + [(s[8 + i] >> 4) | (s[4 + i] >> 6) << 4 for i in range(4)]
    out: list[float] = []
    for j in range(0, 8, 2):                 # two groups share 32 bytes: low, high nibbles
        chunk = qs[j * 16:j * 16 + 32]
        out += [d * scales[j] * (x & 15) - dmin * mins[j] for x in chunk]
        out += [d * scales[j + 1] * (x >> 4) - dmin * mins[j + 1] for x in chunk]
    return out


def decode(kind: str, raw: bytes) -> list[float]:
    if kind == "F32":
        return list(struct.unpack(f"<{len(raw) // 4}f", raw))
    if kind == "F16":
        return list(_half(raw))
    if kind == "BF16":
        return [struct.unpack("<f", b"\0\0" + raw[i:i + 2])[0] for i in range(0, len(raw), 2)]
    out: list[float] = []
    if kind == "Q8_0":
        for i in range(0, len(raw), 34):
            d = _half(raw[i:i + 2])[0]
            out += [d * x for x in struct.unpack("<32b", raw[i + 2:i + 34])]
    elif kind == "Q4_0":
        for i in range(0, len(raw), 18):
            d, q = _half(raw[i:i + 2])[0], raw[i + 2:i + 18]
            out += [d * ((x & 15) - 8) for x in q] + [d * ((x >> 4) - 8) for x in q]
    elif kind == "Q4_K":
        for i in range(0, len(raw), 144):
            out += _q4k_block(raw[i:i + 144])
    return out


_BLOCK = {"F32": (1, 4), "F16": (1, 2), "BF16": (1, 2),
          "Q8_0": (32, 34), "Q4_0": (32, 18), "Q4_K": (256, 144)}


class Model:
    """The header of one GGUF file: metadata, tensor table, where data starts."""

    def __init__(self, path: str, vocab: bool = False):
        self.path = path
        self.meta: dict[str, Any] = {}
        self.tensors: dict[str, dict[str, Any]] = {}
        with open(path, "rb") as f:
            r = _Reader(f)
            if f.read(4) != b"GGUF":
                raise ValueError("not a GGUF file")
            r.one("I")
            n_tensors, n_kv = r.one("Q"), r.one("Q")
            for _ in range(n_kv):
                key = r.text()
                self.meta[key] = r.value(r.one("I"), vocab and key in (
                    "tokenizer.ggml.tokens", "tokenizer.ggml.merges"))
            for _ in range(n_tensors):
                name = r.text()
                dims = [r.one("Q") for _ in range(r.one("I"))]
                kind, off = _TYPES.get(r.one("I")), r.one("Q")
                size = 0
                if kind:
                    per, b = _BLOCK[kind]
                    size = math.prod(dims) // per * b
                self.tensors[name] = {"shape": dims, "type": kind, "offset": off, "bytes": size}
            align = int(self.meta.get("general.alignment") or 32)
            data = -(-f.tell() // align) * align
        for t in self.tensors.values():
            t["offset"] += data

    def read(self, name: str, start: int = 0, size: int | None = None) -> bytes:
        t = self.tensors[name]
        with open(self.path, "rb") as f:
            f.seek(t["offset"] + start)
            return f.read(t["bytes"] - start if size is None else size)


@functools.lru_cache(maxsize=8)
def model(path: str) -> Model:
    return Model(path)


@functools.lru_cache(maxsize=32)
def sample(path: str, n: int = 512) -> dict[str, Any]:
    """The first n weights of one attention matrix (blobs never change, so
    the answer is cached). Raises ValueError/OSError/struct.error on a file
    we can't make sense of."""
    m = model(path)
    known = [(k, t) for k, t in m.tensors.items() if t["type"]]
    if not known:
        raise ValueError("no tensor in a format this lab can decode")
    # a mid-stack attention matrix if it is readable, else anything 2-D
    attn = [t for t in known if t[0].endswith("attn_q.weight")]
    name, t = (attn[len(attn) // 2] if attn else
               next((t for t in known if len(t[1]["shape"]) > 1), known[0]))
    per, size = _BLOCK[t["type"]]
    blocks = min(-(-n // per), math.prod(t["shape"]) // per)
    vals = decode(t["type"], m.read(name, 0, blocks * size))[:n]
    return {"tensor": name, "shape": t["shape"], "type": t["type"], "offset": t["offset"],
            "values": [float(f"{v:.5g}") for v in vals]}


# ------------------------------------------------------------ tokenizer

def _byte_chars() -> dict[int, str]:
    """GPT-2's trick: every byte gets a printable character, so a vocabulary
    can be stored as text ("Ġ" is the space)."""
    keep = [*range(33, 127), *range(161, 173), *range(174, 256)]
    out, extra = {b: chr(b) for b in keep}, 256
    for b in range(256):
        if b not in out:
            out[b] = chr(extra)
            extra += 1
    return out


_B2C = _byte_chars()
_C2B = {c: b for b, c in _B2C.items()}
_L, _N = r"[^\W\d_]", r"\d"
_SPLIT = {
    "llama": re.compile(rf"(?i:'s|'t|'re|'ve|'m|'ll|'d)|(?:[^\r\n\w]|_)?{_L}+|{_N}{{1,3}}| ?(?:[^\s\w]|_)+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+"),
    "gpt2": re.compile(rf"'s|'t|'re|'ve|'m|'ll|'d| ?{_L}+| ?{_N}| ?(?:[^\s\w]|_)+|\s+(?!\S)|\s+"),
}


class Tokenizer:
    """Byte-pair encoding with the vocabulary stored in the model file."""

    def __init__(self, path: str):
        m = Model(path, vocab=True).meta
        if m.get("tokenizer.ggml.model") != "gpt2" or not m.get("tokenizer.ggml.merges"):
            raise ValueError("this model's tokenizer isn't byte-pair encoding")
        self.tokens: list[str] = m["tokenizer.ggml.tokens"]
        self.ids = {t: i for i, t in enumerate(self.tokens)}
        self.rank = {tuple(p.split(" ", 1)): i for i, p in enumerate(m["tokenizer.ggml.merges"])}
        self.split = _SPLIT["gpt2" if m.get("tokenizer.ggml.pre") in ("smollm", "gpt-2", "default", None) else "llama"]

    def text(self, i: int) -> str:
        return bytes(_C2B.get(c, 63) for c in self.tokens[i]).decode("utf-8", "replace")

    def encode(self, text: str) -> list[int]:
        out: list[int] = []
        for word in self.split.findall(text):
            parts = [_B2C[b] for b in word.encode()]
            while len(parts) > 1:
                pairs = [(self.rank.get(p, 1 << 30), i) for i, p in enumerate(zip(parts, parts[1:]))]
                best, i = min(pairs)
                if best == 1 << 30:
                    break
                parts[i:i + 2] = [parts[i] + parts[i + 1]]
            out += [self.ids.get(p, 0) for p in parts]
        return out


@functools.lru_cache(maxsize=3)
def tokenizer(path: str) -> Tokenizer:
    return Tokenizer(path)
