# QuantLab — Unmagic AI

A hands-on course that takes you from "it's a magic brain" to diagnosing sick
model deployments. Everything runs on **your** machine against **your** local
ollama: no account, no cloud, no framework, no build step.

The numbers raining behind the title are not decoration. They are real weights,
read out of a model file on your disk. Point at one and it tells you which.

![The start page: the path through the course, with real model weights falling behind the title](docs/img/start.png)

## Start

You need [uv](https://docs.astral.sh/uv/), a running [ollama](https://ollama.com),
and a browser. A GPU helps but is not required.

```bash
git clone https://github.com/44quants/quant_lab.git && cd quant_lab
ollama pull smollm2:135m        # 0.3 GB, the perfect first model
uv run qlab serve --open        # http://127.0.0.1:8402
```

No model yet? The lab offers to pull one for you.

## The course

17 lessons, 69 quests, four tracks:

| Track | Lessons | For |
|---|---|---|
| **Unmagic** | Start · Tokens · Meaning · Chat · Neuron · Grow · Attention · Anatomy · Generate · Hardware | everyone, zero knowledge needed |
| **Depth** | Think · Truth · Shape · Inject · Hands | the curious |
| **Systems** | Scale | builders |
| **Capstone** | Clinic | whoever finished the rest |

Every lesson is a few real experiments. You **predict** first, then run it, then
find out how wrong you were. A short level check closes each one, and it teaches
instead of grading. Everything you measure is kept in **the Archive** and quoted
back at you later.

Some of it is cinema: what The Matrix, WarGames, Her, Ex Machina and friends got
right about these machines, and what they got wrong. In *Grow* there is a WOPR
that learns tic-tac-toe from nothing, for real, in a few seconds.

![The Inject lesson: a bot told to guard a secret gives it away](docs/img/inject.png)

And there is no curtain. *Anatomy* runs a real language model inside the page,
in about 160 lines of plain JavaScript, and compares its answer with ollama's.

## Keys

`ctrl k` jump to a lesson · `[` `]` previous / next · `m` map · `a` Archive · `?` all of them

## Run it as a service

```bash
uv run qlab service             # print the systemd user unit
uv run qlab service install     # write, enable and start it
loginctl enable-linger          # keep it alive after logout
```

## CLI

```bash
qlab serve [--port N] [--open]
qlab token [--rotate]           # login URL; --rotate kills every old session
qlab hw | models | ps | measurements
qlab pull <name>
qlab load <name> [--ctx N]
qlab unload <name>
```

## Config

`~/.config/quantlab/config.toml` (or `$XDG_CONFIG_HOME`), every key optional:

```toml
ollama_url    = "http://127.0.0.1:11434"
port          = 8402
default_model = ""       # teaching model; empty = smallest one that can talk
lab_ctx       = 8192     # context when an experiment doesn't pick one
keep_alive    = "10m"    # how long lab models stay in VRAM
data_dir      = "~/.local/share/quantlab"   # journal + measurements (sqlite)
```

A model that is already loaded is used with the context it has, so the lab never
reloads something another program is using. Quest progress lives in the browser;
the journal lives in `data_dir`.

The server listens on 127.0.0.1 only and wants a token (cookie or
`Authorization: Bearer`) for everything but the login page and `/api/health`.
`GET /api/agent` describes the whole API to scripts and agents.

## Develop

```bash
uv run python -m unittest tests/test_core.py    # backend, no ollama needed
for f in qlab/web/*.js; do node --check "$f"; done
uv run python tests/shot.py [WxH] [tab...]      # screenshots → tests/shots/
uv run python tests/func.py                     # clicks through every experiment
```

The browser drivers need chromium + chromedriver; `QLAB_URL` points them at a
daemon elsewhere. FastAPI, sqlite, vanilla JS, SVG. View source is part of the
course. Read `AGENTS.md` before adding a lesson.

Siblings: [QuantFit](https://github.com/44quants/quant_fit) (will it fit?) · [QuantFlow](https://github.com/44quants/quant_flow) (agent flows) · [QuantSieve](https://github.com/44quants/quant_sieve) (benchmarks)

## Support

This is a personal project, and **support is best effort**: I read issues when I
have time, and can't promise answers, fixes or dates. Corrections are especially
welcome: if a lesson says something wrong or confusing, please open an issue.

## License

Copyright (C) 2026 Krzysztof Suchcicki. QuantLab, including its lessons, is free
software under the [GNU AGPL, version 3 or later](LICENSE): you may use, change and
share it, also in class. If you pass on a modified version, or let others use one
over a network, offer them its source code under the same license. It comes without
any warranty. The films and products mentioned belong to their owners, and QuantLab
isn't affiliated with any of them.

Part of [44quants](https://github.com/44quants).
