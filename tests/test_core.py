# Copyright (C) 2026 Krzysztof Suchcicki
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Backend tests that need neither ollama nor a GPU.

uv run python -m unittest tests/test_core.py
"""
import asyncio
import os
import re
import stat
import struct
import tempfile
import unittest
import unittest.mock
from pathlib import Path

from fastapi.testclient import TestClient

from qlab import config, weights
from qlab.config import Config, ensure_token
from qlab.server import Bus, State, _clean_options, create_app


class FakeOllama:
    """Just enough server to see which options would be sent."""
    def __init__(self, resident=(), native=131072, tags=()):
        self.resident, self.native, self.tags, self.sent = resident, native, tags, []

    def ps(self):
        return [{"name": n, "context_length": c} for n, c in self.resident]

    def arch(self, name):
        return {"ctx_native": self.native}

    def list_models(self):
        return list(self.tags)

    def chat(self, model, msgs, options=None, **kw):
        self.sent.append(options)
        return {"message": {"content": "hi"}}

    def version(self):
        return "?"

    def unload(self, name):
        return False

    def load(self, name, **kw):
        return {}


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        d = Path(self._tmp.name)
        # port 9 refuses at once — no test may reach a real ollama
        self.cfg = Config(home=d, conf_dir=d / "conf", db_path=d / "t.db",
                          ollama_url="http://127.0.0.1:9")


class Options(Base):
    def opts(self, model="a:latest", raw=None, **kw):
        st = State(self.cfg)
        st.ollama = FakeOllama(**kw)
        return st.options(model, raw)

    def test_default_context_is_the_labs(self):
        self.assertEqual(self.opts()["num_ctx"], 8192)

    def test_default_never_exceeds_native(self):
        self.assertEqual(self.opts(native=2048)["num_ctx"], 2048)

    def test_resident_model_is_not_reloaded(self):
        self.assertEqual(self.opts("a", resident=[("a:latest", 32768)])["num_ctx"], 32768)

    def test_explicit_context_wins(self):
        self.assertEqual(self.opts(raw={"num_ctx": 512}, resident=[("a:latest", 32768)])["num_ctx"], 512)

    def test_whitelist_and_clamps(self):
        self.assertEqual(_clean_options({"num_predict": 10**9, "temperature": -3, "mirostat": 1, "seed": "x"}),
                         {"num_predict": 8192, "temperature": 0.0})


class Teach(Base):
    def test_embedding_models_cannot_teach(self):
        st = State(self.cfg)
        st.ollama = FakeOllama(tags=[
            {"name": "nomic-embed-text:latest", "size": 1, "details": {"family": "nomic-bert"}},
            {"name": "all-minilm:latest", "size": 2, "details": {"family": "bert"}},
            {"name": "smol:latest", "size": 3, "details": {"family": "llama"}}])
        self.assertEqual(st.teach_model(), "smol:latest")


class Http(Base):
    def setUp(self):
        super().setUp()
        self.app = create_app(self.cfg)
        self.c = TestClient(self.app, base_url="http://127.0.0.1:8402")
        self.h = {"Authorization": f"Bearer {ensure_token(self.cfg.conf_dir)}"}

    def test_auth(self):
        self.assertEqual(self.c.get("/api/journal").status_code, 401)
        self.assertEqual(self.c.get("/api/journal", headers={"Authorization": "Bearer ż".encode()}).status_code, 401)
        self.assertEqual(self.c.get("/api/journal", headers=self.h).status_code, 200)
        self.assertEqual(self.c.get("/api/journal", headers={**self.h, "Host": "evil.example"}).status_code, 403)
        self.assertEqual(self.c.post("/api/journal", json={}, headers={**self.h, "Origin": "http://evil.example"}).status_code, 403)

    def test_page_links_versioned_assets(self):
        """A cached script of an older release must not run on a newer page."""
        html = self.c.get("/", headers=self.h).text
        links = re.findall(r'(?:src|href)="(/[^"#]+)"', html)
        self.assertGreater(len(links), 3)
        for link in links:
            self.assertRegex(link, r"^/v-[0-9a-f]{8}/")
            self.assertEqual(self.c.get(link).status_code, 200, link)

    def test_open_assets_and_headers(self):
        for p in ("/app.js", "/style.css", "/ui.js"):
            r = self.c.get(p)
            self.assertEqual(r.status_code, 200, p)
            self.assertNotIn("text/html", r.headers["content-type"])
        self.assertEqual(r.headers["cache-control"], "no-cache")
        self.assertEqual(self.c.get("/api/x.js").status_code, 401)

    def test_journal_roundtrip(self):
        r = self.c.post("/api/journal", headers=self.h, json={"tab": "chat", "kind": "desk", "data": {"a": 1}})
        self.assertTrue(r.json()["ok"])
        it = self.c.get("/api/journal", headers=self.h).json()["items"]
        self.assertEqual((it[0]["kind"], it[0]["data"]), ("desk", {"a": 1}))

    def test_ollama_down_is_reported_not_raised(self):
        self.assertIsNone(self.c.get("/api/health").json()["ollama"])
        self.assertEqual(self.c.get("/api/models", headers=self.h).status_code, 502)
        self.assertEqual(self.c.post("/api/chat", headers=self.h, json={
            "model": "a", "messages": [{"role": "user", "content": "x"}]}).status_code, 502)
        self.assertEqual(self.c.post("/api/models/a/unload", headers=self.h).status_code, 502)
        self.assertEqual(self.c.post("/api/models/..%2Fx/unload", headers=self.h).status_code, 400)

    def test_load_reports_its_time(self):
        self.app.state.ql.ollama = FakeOllama()
        r = self.c.post("/api/models/a/load", headers=self.h, json={})
        self.assertGreaterEqual(r.json()["load_s"], 0)

    def test_chat_sends_lab_context(self):
        fake = self.app.state.ql.ollama = FakeOllama()
        self.c.post("/api/chat", headers=self.h, json={"model": "a", "messages": [{"role": "user", "content": "x"}]})
        self.assertEqual(fake.sent[0]["num_ctx"], 8192)


def tiny_gguf(path: Path) -> list[str]:
    """A toy model file: 2 settings, a byte-pair vocabulary, 2 tensors."""
    text = lambda t: struct.pack("<Q", len(t.encode())) + t.encode()
    arr = lambda xs: struct.pack("<IIQ", 9, 8, len(xs)) + b"".join(map(text, xs))
    tokens = [*"catsĠ", "at", "cat", "Ġcat", "Ã", "³"]
    kv = [text("general.architecture") + struct.pack("<I", 8) + text("llama"),
          text("tokenizer.ggml.model") + struct.pack("<I", 8) + text("gpt2"),
          text("tokenizer.ggml.pre") + struct.pack("<I", 8) + text("smollm"),
          text("tokenizer.ggml.tokens") + arr(tokens),
          text("tokenizer.ggml.merges") + arr(["a t", "c at", "Ġ cat"])]
    # shapes are stored width first: 2 numbers per row, one row per token
    ts = [text("token_embd.weight") + struct.pack("<IQQIQ", 2, 2, len(tokens), 1, 0),
          text("output_norm.weight") + struct.pack("<IQIQ", 1, 2, 0, 64)]
    head = b"GGUF" + struct.pack("<IQQ", 3, len(ts), len(kv)) + b"".join(kv + ts)
    data = struct.pack(f"<{2 * len(tokens)}e", *range(2 * len(tokens))).ljust(64, b"\0") + struct.pack("<2f", 1.5, -2)
    path.write_bytes(head + b"\0" * (-len(head) % 32) + data)
    return tokens


class ModelFile(Http):
    def setUp(self):
        super().setUp()
        root = Path(self._tmp.name) / "models"
        man = root / "manifests/registry.ollama.ai/library/toy"
        man.mkdir(parents=True)
        (root / "blobs").mkdir()
        (man / "1b").write_text('{"layers": [{"mediaType": "application/vnd.ollama.image.model", "digest": "sha256:aa"}]}')
        self.file = root / "blobs/sha256-aa"
        self.tokens = tiny_gguf(self.file)
        env = unittest.mock.patch("qlab.server.ollama_server_env", return_value={"OLLAMA_MODELS": str(root)})
        env.start()
        self.addCleanup(env.stop)

    def get(self, what):
        return self.c.get(f"/api/models/toy:1b/{what}", headers=self.h)

    def test_contents_and_tensors(self):
        f = self.get("file").json()
        self.assertEqual(f["meta"]["general.architecture"], "llama")
        self.assertNotIn("tokenizer.ggml.tokens", f["meta"])          # huge lists stay out of the summary
        self.assertEqual(f["tensors"]["token_embd.weight"]["shape"], [2, len(self.tokens)])
        raw = self.get("tensor?t=token_embd.weight").content
        self.assertEqual(struct.unpack("<4e", raw[:8]), (0, 1, 2, 3))
        self.assertEqual(struct.unpack("<2f", self.get("tensor?t=output_norm.weight").content), (1.5, -2))
        self.assertEqual(self.get("tensor?t=nope").status_code, 422)

    def test_tokenizer_joins_pieces_and_keeps_every_byte(self):
        cut = lambda t: [x["text"] for x in self.c.post(
            "/api/models/toy:1b/tokenize", headers=self.h, json={"text": t}).json()["tokens"]]
        self.assertEqual(cut("cats cat"), ["cat", "s", " cat"])
        self.assertEqual(cut("ó"), ["\ufffd", "\ufffd"])              # one letter, two bytes, two chunks
        self.assertEqual(len(self.get("vocab").json()["vocab"]), len(self.tokens))

    def test_unreadable_files_are_an_answer_not_a_crash(self):
        self.assertEqual(self.c.get("/api/models/other/file", headers=self.h).status_code, 404)
        self.assertEqual(self.c.get("/api/models/toy:1b/file").status_code, 401)
        self.file.write_bytes(b"GGUF" + b"\xff" * 40)
        weights.model.cache_clear()
        self.assertEqual(self.get("file").status_code, 422)


class Plumbing(Base):
    def test_token_is_private(self):
        ensure_token(self.cfg.conf_dir)
        mode = os.stat(self.cfg.conf_dir / "token").st_mode
        self.assertEqual(stat.S_IMODE(mode), 0o600)

    def test_bad_config_falls_back(self):
        d = Path(self._tmp.name)
        (d / "config.toml").write_text('port = "x"\nlab_ctx = 4096\nextra_gpus = [{name="a"}]\n')
        old, config.CONF_DIR = config.CONF_DIR, d
        try:
            cfg = config.load()
        finally:
            config.CONF_DIR = old
        self.assertEqual((cfg.port, cfg.lab_ctx, cfg.extra_gpus), (8402, 4096, []))

    def test_bus_drops_oldest_when_full(self):
        async def go():
            b = Bus()
            b.bind(asyncio.get_running_loop())
            q = b.subscribe()
            for i in range(1500):
                b._deliver({"i": i})
            return q.qsize(), q.get_nowait()["i"]
        self.assertEqual(asyncio.run(go()), (1000, 500))


if __name__ == "__main__":
    unittest.main()
