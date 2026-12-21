# AGENTS.md — driving QuantLab

QuantLab is an interactive course that teaches how neural networks,
ollama and local models really work. Motto: "Unmagic AI" — students
progress through 11 tabs (36 quests) from total beginner to expert, with
real experiments on the local ollama instance.

## Stack

`uv` + Python 3.11+, typer CLI `qlab`, FastAPI + uvicorn (port **8402**),
stdlib sqlite3, dependency-free vanilla JS + SVG. Same conventions as
quant_flow/quant_sieve/quant_fit — keep it dependency-free; new JS libs
need a reason.

## Orientation

- **Server**: `uv run qlab serve` → `http://127.0.0.1:8402`.
- **Auth**: Bearer or `qlab_token` cookie; token at
  `~/.config/quantlab/token` (`qlab token` prints it + login URL;
  `qlab token --rotate` invalidates it and mints a new one — applies to
  running daemons on the next request, no restart).
- **Manifest**: `GET /api/agent` — endpoints + concepts in one JSON.
- **Config**: `~/.config/quantlab/config.toml` — ollama_url,
  default_model, port, keep_alive, extra_gpus (fake GPUs for layout).
- **DB**: `~/.local/share/quantlab/qlab.db` by default — relocatable via
  `data_dir` in config.toml.
  `journal` (experiment
  records) + `measurements` (VRAM measures).
- **Tabs**: `#/start tokens chat neuron grow anatomy generate hardware
  think shape scale`;
  hash-routed, each `t_*.js` module renders into `#app`, `cleanup(fn)`
  registers teardown. Progress in `localStorage[qlab_progress_v1]`.

## CLI

```bash
uv run qlab hw | models | ps | measurements
uv run qlab pull <name> ; qlab load <name> [--ctx N] ; qlab unload <name>
uv run qlab token ; qlab serve
```

## API essentials

```bash
TOKEN=$(cat ~/.config/quantlab/token); H="Authorization: Bearer $TOKEN"
curl -H "$H" :8402/api/hw            # GPUs/RAM/CPU/disk + runner VRAM
curl -H "$H" :8402/api/models        # installed + quant + resident flag
curl -H "$H" ':8402/api/models/<name>/arch'   # GGUF-derived arch summary
curl -H "$H" -X POST :8402/api/gen -d '{"model":"smollm2:135m","prompt":"hi","options":{"num_predict":16},"logprobs":5}'
                                     # → text + token ids + top_logprobs
curl -N -H "$H" -X POST :8402/api/gen/stream -d '{...}'   # NDJSON token stream
curl -H "$H" -X POST :8402/api/chat -d '{"model":"smollm2:135m","messages":[{"role":"user","content":"hi"}]}'
curl -H "$H" -X POST :8402/api/models/<name>/load -d '{"ctx":8192}'
curl -H "$H" -X POST :8402/api/models/<name>/unload
curl -H "$H" -X POST :8402/api/models/pull -d '{"name":"smollm2:135m"}'
curl -H "$H" -X POST :8402/api/measure -d '{"name":"smollm2:135m","ctx":4096}'
curl -H "$H" :8402/api/measurements | :8402/api/journal
curl -N -H "$H" :8402/api/events     # SSE: pull/measure progress
```

`/api/embed` exists but this ollama build (0.40.21) does not support
`/api/embeddings` — it errors out. Don't build features on it.

## Conventions / gotchas

- **Restart pattern**: `pkill -f 'qlab [s]erve'` — a plain `qlab serve`
  pattern self-matches the invoking shell's cmdline and kills it
  (learned the hard way).
- `/api/gen` uses ollama `/api/generate` with `raw:false` → prompt token
  ids include the **chat template wrapper** (35 ids for a 5-word prompt
  is correct — teaching point, noted in t_tokens.js).
- `modelPick()` selects default to `QL.teach` = smallest installed model
  unless `default_model` is configured — smollm2:135m loads in <1s.
- `refreshModels()` sets `QL.ollamaUp` (false on 502/throw) — the
  `ollamaGuard()` widget branches on it: down → "start ollama", empty →
  offers a `[data-pull]` starter button (delegated handler + SSE
  progress live in app.js, registered AFTER `listeners` exists — an
  `onEvent` call before `const listeners` is a TDZ ReferenceError).
- `PROG.mark(tab, quest)` awards quests; `paintQuests(tab)` re-checks
  `.quest` chips. Award on *user action*, not on render — auto-firing on
  load defeats the point (was a bug in t_tokens).
- Clicking below-the-fold elements in selenium: `scrollIntoView` first —
  plain `.click()` fails silently (see `clk()` in tests/func.py).
- `fmt.gb` takes GiB (binary); `fmt.gbS` takes GB (ollama's decimal
  `size/1e9`). Pick the right one.
- Anatomy quant lab syncs `#qsel` to the model's real
  `quantization_level` via `quantIdx()` — keep QUANTS order in sync.
- `t_grow.js` caps `losses` at 6000 pts and rescales the loss curve to
  the last 1500 — long training would otherwise flatten the visible
  curve.
- `node --check qlab/web/*.js` for JS syntax. `uv run python -c
  "import qlab.server"` for backend.
- `qlab/web/apple-touch-icon.png` is GENERATED from `logo.svg` (Omarchy
  webapp icon auto-detect) — after changing the logo, regenerate:
  `rsvg-convert -w 512 -h 512 qlab/web/logo.svg | magick png:- -trim
  +repage -resize 240x240 -gravity center -background none -extent
  256x256 qlab/web/apple-touch-icon.png`
- **Advanced tabs (think/shape/scale)** — hard-won rules:
  - ALWAYS pass `think: false` in `/api/chat` experiments that cap
    num_predict or compare visible answers: native-thinking models
    (qwen3.5, qwen4…) burn the whole budget on hidden reasoning and the
    visible reply comes back EMPTY. Only the Think tab's dissection
    passes `think: true` deliberately.
  - The FIRST generation after a model load is 10-15× distorted (memory
    organization) — prefill numbers like 0.9 tok/s on a warm-capable
    machine mean "cold", not "slow". Any timing experiment must fire a
    throwaway warm-up generation first (t_scale does this everywhere).
  - `ollama tok_per_s` measures decode once the sequence RUNS — it hides
    queue wait. For concurrency cost use tokens/wall-clock per user.
  - Modern aligned models (llama3.1, qwen3.5) actively RESIST sycophancy
    bait even on subjective questions — the experiment teaches all three
    outcomes (flip / held / never-stood) rather than promising a flip.
  - MoE speed is host-dependent: qwen4-256k:35b-a3b measured 95.9 tok/s
    vs llama3.1:8b's 136.8 (the canonical lesson) only with ctx 8192 on
    clean VRAM; at its default 256k context the same model managed 17.6.
    256k of KV cache cost ~7 GB extra VRAM here.
  - qwen4-256k counts as a thinking model too — generations can return
    empty `response` with all tokens in hidden reasoning.
  - `/api/journal` POST requires `data` to be a dict — arrays 422.
- Selenium harness: `uv run python tests/shot.py [WxH] [tab...]` →
  `tests/shots/<tab>@WxH.png` (chromium+chromedriver at /usr/bin;
  reads the token itself, navigates `/#/<tab>`). Functional driver:
  `uv run python tests/func.py` — clicks through every experiment.
- Verify hardware etiquette: measure/load jobs own the GPUs — don't run
  quant_sieve/quant_flow jobs concurrently.
- ollama 0.40+ dropped `processor` from /api/ps — derive residency from
  `size_vram/size` (see `m["loaded"]` in /api/models).

## Curriculum design rules (from the 2026-12-21 pedagogy audit)

A full teacher's-perspective audit found the experiments excellent but
the curriculum wrapper thin: quests measure clicks, not understanding;
nothing checks prediction, retention, or transfer; and levels 8-10 are
independent pillars (reasoning / alignment / systems), not a sequence.
More material is planned — these rules exist so additions make the
whole MORE coherent instead of more cluttered. New material MUST follow
them:

- **Prerequisite direction.** A level may rely only on concepts its own
  copy or earlier levels define. Forward references may exist as
  teasers ("you'll watch this in the next tab") never as required
  knowledge. (Violations found and fixed: anatomy referenced the
  Generate loop a level early; embedding-geometry arithmetic sits in
  level-1 Tokens as decoration — flagged, not yet moved.)
- **Load budget.** Max 3 experiments per level, one big idea each. A
  4th idea means the level splits. (think currently carries 5 and is
  the first split candidate; shape carries 3 heavy ones + the
  four-lives lecture.)
- **Quest integrity.** Award on meaningful user action, never on render
  or page view; one click never awards more than one quest; a quest
  certifies something the STUDENT did. Known remaining violations:
  hardware:mapped auto-fires silently in drawMachine() (needs a real
  trigger or removal); start:met is a redundant side-effect of
  start:chat.
- **Prediction before reveal.** Experiments that can surprise (the
  desk, the duel, truth serum, the race, the reward model) should make
  the student commit to a prediction first — the single highest-value
  missing mechanic. New experiments MUST include a checkpoint where
  outcome isn't obvious.
- **Structure is a DAG, not a chain.** Topics planned but not yet
  present (embeddings/RAG, fine-tuning/LoRA, agents & tool use, evals,
  serving) don't fit a linear integer sequence. Before adding them:
  introduce the curriculum-as-data manifest (units with prerequisites,
  objectives, time estimates), tracks (literacy / depth / systems), and
  a map home view — the flat nav strip already scrolls at 11 tabs.
- **Synthesis is mandatory.** Every level must end with a closing
  "now you know / can do / used next" block, not just the nextUp arrow.
