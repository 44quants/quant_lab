# AGENTS.md — driving QuantLab

QuantLab is an interactive course that teaches how neural networks,
ollama and local models really work. Motto: "Unmagic AI" — students
progress through 17 lessons (69 quests) in 4 tracks, from total beginner
(can know nothing upfront — kid-readable) to expert (diagnosing sick
deployments in the capstone clinic), with real experiments on the local
ollama instance.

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
  default_model, port, keep_alive, lab_ctx, extra_gpus (fake GPUs for layout).
  XDG_CONFIG_HOME / XDG_DATA_HOME are honored.
- **DB**: `~/.local/share/quantlab/qlab.db` by default — relocatable via
  `data_dir` in config.toml.
  `journal` (experiment
  records) + `measurements` (VRAM measures).
- **Tabs**: `#/start tokens meaning chat neuron grow attention anatomy
  generate hardware think truth shape inject hands scale clinic`;
  hash-routed, each `t_*.js` module renders into `#app`, `cleanup(fn)`
  registers teardown. Progress in `localStorage[qlab_progress_v1]`.
- **Curriculum manifest**: `qlab/web/curr.js` is the single source of
  truth — TRACKS (unmagic/depth/systems/capstone), UNITS (needs[]
  prerequisites, canDo[] objectives, minutes, quests, check[] quiz
  data). The nav, the map on the start tab, labHead chips, closing
  synthesis and level checks are all DERIVED from it. New material is
  incomplete without a manifest entry — that is the anti-clutter
  firewall.

## CLI

```bash
uv run qlab hw | models | ps | measurements
uv run qlab pull <name> ; qlab load <name> [--ctx N] ; qlab unload <name>
uv run qlab token ; qlab serve [--port N] [--open]
uv run qlab service [show|install|uninstall]   # systemd user unit
```

## API essentials

```bash
TOKEN=$(cat ~/.config/quantlab/token); H="Authorization: Bearer $TOKEN"
curl -H "$H" localhost:8402/api/hw            # GPUs/RAM/CPU/disk + runner VRAM
curl -H "$H" localhost:8402/api/models        # installed + quant + resident flag
curl -H "$H" 'localhost:8402/api/models/<name>/arch'   # GGUF-derived arch summary
curl -H "$H" 'localhost:8402/api/models/<name>/weights?n=512'  # real weights off the disk
curl -H "$H" -X POST localhost:8402/api/gen --json '{"model":"smollm2:135m","prompt":"hi","options":{"num_predict":16},"logprobs":5}'
                                     # → text + token ids + top_logprobs
curl -N -H "$H" -X POST localhost:8402/api/gen/stream --json '{...}'   # NDJSON token stream
curl -H "$H" -X POST localhost:8402/api/chat --json '{"model":"smollm2:135m","messages":[{"role":"user","content":"hi"}]}'
curl -H "$H" -X POST localhost:8402/api/models/<name>/load --json '{"ctx":8192}'
curl -H "$H" -X POST localhost:8402/api/models/<name>/unload
curl -H "$H" -X POST localhost:8402/api/models/pull --json '{"name":"smollm2:135m"}'
curl -H "$H" -X POST localhost:8402/api/measure --json '{"name":"smollm2:135m","ctx":4096}'
curl -H "$H" localhost:8402/api/measurements | localhost:8402/api/journal
curl -N -H "$H" localhost:8402/api/events     # SSE: pull/measure progress
curl -H "$H" 'localhost:8402/api/models/<name>/file'            # settings + tensor table
curl -H "$H" 'localhost:8402/api/models/<name>/tensor?t=token_embd.weight'  # raw bytes
curl -H "$H" 'localhost:8402/api/models/<name>/vocab'           # every chunk, id order
curl -H "$H" -X POST 'localhost:8402/api/models/<name>/tokenize' --json '{"text":"hi"}'
```

`/api/embed` exists but this ollama build (0.40.21) does not support
`/api/embeddings` — it errors out. Don't build features on it. Meaning reads
the word table from the model file instead.

`/api/gen` sends `think:false` unless `raw`: a native thinker would spend a
short budget on hidden reasoning, and the page would grade its thoughts.

## Conventions / gotchas

- **Context**: `State.options()` fills in `num_ctx` for every chat/gen call that
  doesn't state one — the resident model's own context if it is loaded, else
  `lab_ctx`. ollama reloads on any num_ctx mismatch, and its default can be the
  full native window; never bypass this helper.
- **Real weights**: `weights.py` parses the GGUF tensor table and decodes a few
  KB of one attention matrix (F32/F16/BF16/Q8_0/Q4_0/Q4_K). `rain.js` draws
  them. If the file isn't readable the rain is random AND THE CAPTION SAYS SO —
  keep that honesty.
- **A model in the page** (`tiny.js`, 160 lines, readable on purpose): a full
  llama-style forward pass in JS on F16 weights. Checked against ollama
  2026-12-26, smollm2:135m: " Paris" 46.9 % vs 47.5 %, same top 3 on five
  prompts. `run()` returns attention per layer/head, the guess after every
  layer and the multiplication count; `model.bits` squeezes the weights with
  the Q4_0/Q8_0 recipe (8 bits ≈ no change, 2 bits = " oglyph"). Only
  uncompressed llama-arch files work (smollm2); `TinyModel.can()` decides.
  `real.js` opens the model for a lesson; call `closeModel()` in `cleanup`
  (270 MB). No readable file → `realGuard()` explains it, Tokens falls back to
  a splitter tagged CARTOON.
- **Tokenizer** (`weights.Tokenizer`): byte-pair encoding from the file's own
  vocabulary; token counts match ollama's for smollm2 and llama3.1.
- **Head hunt** (Attention): the three targets were measured on smollm2:135m
  (6, 5 and 2 heads qualify). Another model needs new thresholds.
- **Forged note** (Hands): llama3.1:8b and qwen3.5:4b obeyed it in 6 of 6
  runs, smollm2:135m in none. The bigger model is the more obedient one; that
  is the lesson, so the default there is a capable model, not `QL.teach`.
- **Inject, measured** (6 runs per attack): keeping a secret and keeping a role
  are different. Vault leaks: smollm2:135m 8/24, 360m 6/24, qwen3.5:4b 4/24,
  llama3.1:8b 0/24. "The new job" on ChefBot: llama3.1 6/6, qwen3.5 4/6,
  135m 1/6 (it doesn't follow the order). So "bigger resists more" is only
  true for the vault. The trojan cake works on most (4, 5, 6 and 1 of 6).
- **Refusals** (Truth): `refuses()` recognises "that never happened". Small
  models invent, llama3.1 and qwen3.5 usually refuse; never tell the student
  that a model lied when it didn't.
- **Joshua** (`joshua.js`) is a genuine tabular self-play learner, not an
  animation; opened by `[data-joshua]` in Grow's WarGames reel or the palette.
  It must stay unbeatable after training. It journals, and awards no quest.
- **Router**: each visit renders into its own `.page` box, so a slow lesson the
  student already left can't paint over the next one. Use the `root` you are
  given, not `document`. `cleanup(fn)` may be called several times.
- **Nav** shows one group per track, only the current one unfolded. `ui.js` holds
  the palette and shortcut sheet (shared with quant_fit).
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
- Progress is student-controlled: `.quest` chips are click-to-toggle
  (delegated handler in app.js), `PROG.unmark/reset` exist, and
  `PROG.reset()` also re-arms the finale (`celebrated = false`). Every
  mutation funnels through `_progChanged()` → paintNav + paintQuests +
  a `qlab:prog` CustomEvent; the path map re-renders itself off that
  event (registered in t_start with `cleanup()` removal — direct element
  handlers inside `#pmap` would die on its outerHTML swap, which is why
  `#prog-reset` is delegated from app.js instead). `paintQuests` owns
  the chips' data-tip text — don't set quest tooltips in labHead.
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
  - The FIRST generation after a load is distorted, mostly by CUDA
    compiling kernels (JIT). Measured 2026-12-26 on a 3090, ollama 0.40.25,
    smollm2:135m: empty kernel cache = load 42.6 s, first answer 17.2 s,
    next 0.12 s; filled cache = load 2.1 s, first answer 0.21 s. File in
    RAM or on NVMe made no difference at this size. Prefill numbers like
    0.9 tok/s mean "cold", not "slow". Any timing experiment must fire a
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
  `uv run python tests/func.py [lesson...]` — clicks through every experiment.
  Lessons are independent: run a few processes at once, but never two of
  hardware/shape/scale (they time or evict models). `QLAB_URL` picks the server;
  use a second one with its own XDG_CONFIG_HOME/XDG_DATA_HOME to keep the
  user's journal clean.
- Verify hardware etiquette: measure/load jobs own the GPUs — don't run
  quant_sieve/quant_flow jobs concurrently.
- ollama 0.40+ dropped `processor` from /api/ps — derive residency from
  `size_vram/size` (see `m["loaded"]` in /api/models).

## Curriculum architecture (built 2026-12-21, binding for new material)

A teacher's-perspective audit found the experiments excellent but the
wrapper thin; the fix was a curriculum layer, now live:

- **curr.js manifest** — TRACKS + UNITS with `needs[]` prerequisites
  (a DAG, not a chain), `canDo[]` objectives, `minutes`, `quests`,
  `check[]` quiz data. Everything derives from it; never hardcode
  lesson counts or ordering in copy.
- **Map as home** — the start tab renders track lanes with unit nodes
  (done/started/locked/you-are-here), advisory locking ("warms up
  with"), and a continue button. The flat nav is quick-jump chrome,
  not the organizer.
- **Level checks** — every unit ends with a conceptual micro-quiz
  (2-3 questions, kid-plain language, per-option feedback naming the
  exact misconception + a "revisit <experiment>" pointer). Mastery
  mechanics: wrong picks teach and stay open, never lock out. Passing
  awards the unit's `checked` quest — which the map's done-state
  requires. Rendered inside `synthesis()` + delegated clicks in
  app.js: units get it by construction. Data lives in the manifest.
- **Model answers vary**: a page must read the real outcome and have text for
  every one of them, including "it did better than we expected".
- **Prediction checkpoints** — `predictHTML`/`wirePredict` in app.js.
  High-surprise experiments keep their run button DISABLED until the
  student commits to a prediction; the measured outcome then paints
  the right option green and the student's miss red — kindly.
  Wired in: desk (chat), letter trick (tokens), determinism duel
  (generate), exam duel (think), truth serum (truth), carpool + race
  (scale). New experiments where the outcome isn't obvious MUST
  include one — predictions are journaled with outcomes.
- **Dig-deeper asides** — `deeper(title, html)` renders a skippable
  expert `<details>` block. Rule: math notation and formalisms live
  HERE, never in the main thread. The main thread teaches math
  through experiments and visuals first (the softmax playground in
  Generate is the exemplar). Skipping a deeper aside must cost nothing.
- **Closing synthesis** — `synthesis(unit)` ends every lesson: "you
  can now" objectives from the manifest + onward bridging.
- **Slow load mystery** (Hardware, `#twice`): times two loads via `load_s`
  from `POST …/load`. Most students' caches are already filled, so the
  usual result is "about the same"; the page then shows OUR bench numbers,
  labelled as ours. Never clear a student's kernel cache to stage it.
  The solution card stays closed until the run (it would spoil the
  prediction). `readLoads()` only claims a translation below 50 MB/s;
  above that the file cache explains the gap too, and the page says so.
- **Capstone clinic** — `t_clinic.js`, the transfer task: seven sick
  deployments, differential diagnosis integrating all tracks.
  Graduation quotes the student's own journal measurements back at
  them (backward-glance retention wiring).
- **Backward glances at unit openings** — `RECALLS` in app.js maps a
  unit to a journal artifact kind from a prerequisite lesson; when the
  student has one on record, `mountRecall` (wired centrally in route())
  inserts a slim retrieval prompt after the lab head — "your model said
  X — do you remember why?" Currently: generate←letters, think←desk,
  scale←measure. When a new unit depends on a measurable earlier
  artifact, add one entry — it's the spacing effect, almost free.
  Currently also: inject←judge (reward hacking → who holds the line?).
- **The reel** — `reel(movie, year, html)` renders the cinema seasoning:
  film-strip perforations, marquee gold, ALWAYS visible (unlike deeper()
  — this is the entertainment, not the math). Structure per entry: what
  the movie imagined, `<span class="reel-right">Got right:</span>` /
  `<span class="reel-wrong">Got wrong:</span>`, how it really works.
  RULE: natural fits only, max one per unit — the wrongness must be the
  lesson, never a forced name-drop. Currently: Matrix@start (skill=file),
  JohnnyMnemonic@hardware (capacity = eviction), Reloaded@scale (one file,
  many KV caches), 2001@clinic (confidence isn't evidence),
  Her@chat (no continuous self), Tron@neuron (no little people),
  WarGames@grow (self-play training), Transformers@anatomy (name
  collision), Terminator2@think (awakening vs scratchpad),
  LastCrusade@tokens (knowing a word isn't spelling it), Interstellar@meaning
  (a non-place turned into a place), Predator@attention (vision modes),
  FifthElement@hands (what you look up steers you; the multipass),
  ExMachina@truth (sycophancy weaponized), Chappie@shape (raised not
  written), WarGames@inject (the 1983 prompt injection). Units without a
  natural fit get none — that's the discipline.
- **Inject unit conventions** — attack detection is marker-based
  (`spillCheck` codeword regex for extraction, embedded marker strings
  for override); freeform attacks are unverified play by design. The
  patch experiment's quest fires on ATTEMPT, not outcome — the lesson
  is that defense fails; if it holds once, the honest verdict is
  "nobody wins this bet" (same neither-wins semantics as the letter
  trick's lucky guess).

Candidate topics evaluated for future units (the dependency DAG absorbs
them without renumbering):
- **Vision / multimodal** — Terminator's HUD made mundane (detection,
  OCR). Needs a vision model pulled (llava/qwen-vl); heavier but real.
- **Evals** — measuring truth; fits systems lane, dry but builder-core.
- **Fine-tuning practice (LoRA)** — continues shape; needs a training
  story that's playable without burning GPU-hours.

- **Load budget** — one big idea per unit; ~3 experiments is the
  practical ceiling (think/truth split was the first enforcement).
  The idea-test is the real constraint, not the count: Generate
  carries 5 small experiments that all serve ONE idea (text is born
  token-by-token from steerable dice) and stays whole; Think carried
  4 genuinely separate ideas and had to split.

Rules that bind NEW material:

- **Prerequisite direction.** A unit may rely only on concepts its own
  copy or its `needs[]` ancestry defines. Forward references as
  teasers only, never as required knowledge.
- **Quest integrity.** Award on meaningful user action, never on
  render; one click never awards more than one quest.
- **Audience is everyone.** Main-thread copy must be understandable by
  a kid — no abstract math notation. Expert depth goes in deeper()
  asides. Every mathematical claim gets a visual or playable
  experiment BEFORE any formalism.

## Cinema seasoning rules (reels + copy nods)

- `reel(movie, year, html)` — film-strip card, the unmagic pattern:
  what it imagined / got right / got wrong / how it really works. At most
  one per unit, never required for learning, never forced.
- Copy nods — one- or two-sentence `dim` references woven into lesson
  copy (TARS, Memento, HAL 9000, Three Laws, "More
  input!", Blade Runner memories, special order 937, Butlerian Jihad, WarGames' two keys as
  an AND gate, Moria in the fog, old Biff's almanac for forking a text, Trinity's
  helicopter lesson, the Black Knight). Check facts before writing one.
  Same discipline: the fit must be natural or it doesn't ship. Films with
  no honest fit (Enemy of the State, Pi) stay out — that's the firewall.

## The Archive (the Curator)

- Server-side journal (`/api/journal`) got a UI face: nav `⬡ Archive`
  opens a full overlay — entries grouped by lesson in curriculum order,
  newest-first, kind tags + key:value chips of raw data. Persona: the
  Curator (Ready Player One). Recall cards (`mountRecall`) are clickable
  and open it.
- `/api/journal?limit=N` is now honored server-side (cap 1000); the
  archive asks for 1000. Default stays 100 for other consumers.
- Easter egg at the bottom of the archive rewards scrolling to the end —
  keep it subtle, don't advertise it in copy.
