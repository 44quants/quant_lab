"""Backend tests that need neither ollama nor a GPU.

uv run python -m unittest tests/test_core.py
"""
import asyncio
import os
import re
import stat
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from qlab import config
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
