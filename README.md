# QuantLab — Unmagic AI

A hands-on lab that teaches how neural networks, ollama and local models
really work — because AI isn't magic, it's a program (and a very large
pile of numbers).

```bash
uv run qlab serve    # → http://127.0.0.1:8402
uv run qlab token    # prints the login URL / auth token
```

Eight tabs, beginner → expert (progress tracked as 26 quests):

1. **Start** — what a model actually is (a file of numbers) + your first
   local chat.
2. **Tokens** — text → numbers; real token ids and next-token
   probabilities from a live model, plus the letter-counting blindfold test.
3. **Chat** — the polite fiction: statelessness, transcript re-sending,
   system-prompt personas, and the context desk where forgetting begins.
4. **Neuron** — one neuron, weights, bias, activation — with sliders.
5. **Grow** — train a tiny neural network in your browser; watch it learn.
6. **Anatomy** — the transformer inside your real ollama models +
   quantization lab.
7. **Generate** — the token-by-token loop; temperature, seeds,
   determinism, speed, hallucination.
8. **Hardware** — where models live: VRAM, RAM, loading, and measuring
   the real footprint with nvidia-smi.

## Auth / config / data

- Token at `~/.config/quantlab/token` (auto-generated); Bearer header or
  `qlab_token` cookie, `/login` page.
- Config `~/.config/quantlab/config.toml` (ollama_url, default_model,
  port, keep_alive, extra_gpus).
- Experiment journal + measurements: `~/.local/share/quantlab/qlab.db`
  by default (`data_dir` in config.toml relocates it).

## CLI

```bash
uv run qlab hw | models | ps | measurements
uv run qlab pull <name> ; qlab load <name> [--ctx N] ; qlab unload <name>
uv run qlab token ; qlab serve
```

## Tests / QA

```bash
for f in qlab/web/*.js; do node --check "$f"; done
uv run python tests/shot.py [WxH] [tab...]   # screenshots → tests/shots/
uv run python tests/func.py                  # scripted click-through
```

Same stack as QuantFit/QuantFlow/QuantSieve: FastAPI + sqlite + vanilla
JS + SVG, no JS dependencies.
