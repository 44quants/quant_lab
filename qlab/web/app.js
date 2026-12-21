/* QuantLab — core: router, api, tips, toast, dialogs, progress, shared widgets */
"use strict";

export const QL = {
  models: [], ps: [], teach: null, hw: null,
  archCache: {},
  route: "start",
};

/* ---------------- api ---------------- */

export async function api(path, opts = {}) {
  const r = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401) { location.href = "/login"; throw new Error("auth"); }
  let data = null;
  try { data = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok) {
    const msg = (data && (data.error || data.detail)) || `HTTP ${r.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

export const get = (p) => api(p);
export const post = (p, body) => api(p, { method: "POST", body });

/* NDJSON stream reader (POST /api/gen/stream) */
export async function apiStream(path, body, onChunk, signal) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal,
  });
  if (r.status === 401) { location.href = "/login"; throw new Error("auth"); }
  if (!r.ok || !r.body) {
    let data = null;
    try { data = await r.json(); } catch (e) {}
    const msg = (data && (data.error || data.detail)) || `HTTP ${r.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { onChunk(JSON.parse(line)); } catch (e) {}
    }
  }
  if (buf.trim()) { try { onChunk(JSON.parse(buf)); } catch (e) {} }
}

/* ---------------- dom helpers ---------------- */

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function svgEl(tag, attrs = {}) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export function debounce(fn, ms) {
  let t = null;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/* ---------------- fmt ---------------- */

export const fmt = {
  gb: (x) => x == null ? "?" : (x >= 10 ? x.toFixed(1) : x.toFixed(2)) + " GiB",
  gbS: (x) => x == null ? "?" : x.toFixed(1) + " GB",
  num: (x) => x == null ? "?" : Number(x).toLocaleString("en-US"),
  big: (x) => {
    if (x == null) return "?";
    if (x >= 1e9) return (x / 1e9).toFixed(x >= 1e10 ? 0 : 1) + "B";
    if (x >= 1e6) return (x / 1e6).toFixed(x >= 1e8 ? 0 : 1) + "M";
    if (x >= 1e3) return (x / 1e3).toFixed(0) + "k";
    return String(x);
  },
  ctx: (x) => x ? (x >= 1024 ? Math.round(x / 1024) + "k" : String(x)) : "?",
  pct: (x) => x == null ? "?" : x.toFixed(0) + "%",
  s: (x) => x == null ? "?" : x.toFixed(2) + " s",
};

/* ---------------- toast ---------------- */

let toastTimer = null;
export function toast(msg, cls = "") {
  let t = document.getElementById("toast");
  if (!t) {
    t = h(`<div id="toast" class="toast"></div>`);
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = "toast in " + cls;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("in"), 3400);
}

/* ---------------- tooltip (delegate, sieve-style) ---------------- */

(function initTip() {
  const tip = h(`<div id="tip" class="hidden"></div>`);
  document.addEventListener("DOMContentLoaded", () => document.body.appendChild(tip));
  if (document.body) document.body.appendChild(tip);
  let cur = null;
  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("[data-tip]");
    if (t === cur) return;
    cur = t;
    if (!t) { tip.classList.add("hidden"); return; }
    tip.textContent = t.getAttribute("data-tip");
    tip.classList.remove("hidden");
  });
  document.addEventListener("mousemove", (e) => {
    if (!cur) return;
    const w = tip.offsetWidth, hh = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 16;
    if (x + w > innerWidth - 8) x = e.clientX - w - 10;
    if (y + hh > innerHeight - 8) y = e.clientY - hh - 10;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  });
  document.addEventListener("mouseout", (e) => {
    if (cur && !e.relatedTarget?.closest?.("[data-tip]")) {
      cur = null; tip.classList.add("hidden");
    }
  });
})();

/* ---------------- dialogs ---------------- */

export function dlg(title, bodyHtml, buttons = [{ label: "ok", cls: "primary" }]) {
  return new Promise((resolve) => {
    const ovl = h(`<div class="ovl"><div class="dlg">
      <div class="dlg-t">${esc(title)}</div>
      <div class="dlg-b">${bodyHtml}</div>
      <div class="dlg-a"></div></div></div>`);
    const a = ovl.querySelector(".dlg-a");
    buttons.forEach((b, i) => {
      const btn = h(`<button class="${b.cls || ""}">${esc(b.label)}</button>`);
      btn.onclick = () => { ovl.remove(); resolve(b.value ?? i); };
      a.appendChild(btn);
    });
    ovl.addEventListener("mousedown", (e) => {
      if (e.target === ovl) { ovl.remove(); resolve(-1); }
    });
    document.body.appendChild(ovl);
  });
}

export const confirmDlg = (title, body, go = "do it") =>
  dlg(title, body, [
    { label: "cancel", value: false },
    { label: go, cls: "go", value: true },
  ]);

/* ---------------- progress (quests) ---------------- */

import { UNITS, UNIT, TRACKS, QUESTS, QUEST_TEXT, trackPos, unlockedBy, needsMet } from "./curr.js";

export { UNITS, UNIT, TRACKS, QUESTS, QUEST_TEXT, trackPos, unlockedBy, needsMet };

const PROG_KEY = "qlab_progress_v1";

function _progRead() {
  try { return JSON.parse(localStorage.getItem(PROG_KEY) || "{}"); }
  catch (e) { return {}; }
}
function _progWrite(p) { localStorage.setItem(PROG_KEY, JSON.stringify(p)); }

function _progChanged(tab) {
  paintNav();
  paintQuests(tab);
  document.dispatchEvent(new CustomEvent("qlab:prog"));
}

export const PROG = {
  has: (tab, q) => !!_progRead()[tab + ":" + q],
  when: (tab, q) => _progRead()[tab + ":" + q] || 0,
  mark(tab, q, silent = false) {
    const p = _progRead();
    const k = tab + ":" + q;
    if (p[k]) return;
    p[k] = Date.now();
    _progWrite(p);
    _progChanged(tab);
    if (!silent) toast(`✦ quest done — ${QUEST_TEXT[tab]?.[q] || q}`, "achv");
    if (allDone()) setTimeout(() => celebrate(), 600);
  },
  unmark(tab, q) {
    const p = _progRead();
    if (!p[tab + ":" + q]) return;
    delete p[tab + ":" + q];
    _progWrite(p);
    _progChanged(tab);
  },
  reset() {
    _progWrite({});
    celebrated = false;
    _progChanged("");
  },
  tabDone: (tab) => (QUESTS[tab] || []).filter(q => PROG.has(tab, q)),
  all: () => _progRead(),
};

function allDone() {
  return Object.keys(QUESTS).every(t => PROG.tabDone(t).length === QUESTS[t].length);
}

let celebrated = false;
function celebrate() {
  if (celebrated) return;
  celebrated = true;
  dlg("You unmagicked it ✦",
    `<div class="finale-perf"></div>
     <p class="finale-line">You ran the whole path — from "it's a magic brain in a box" to
     "it's a file of numbers run through matrix multiplication on my GPU".</p>
     <p>That's the whole secret. The rest is scale.</p>
     <p class="dim" style="font-size:11.5px">Hollywood promised conscious machines.
     You got the truth instead — arithmetic, arranged carefully. It was always
     better than the movie.</p>
     <div class="finale-perf"></div>`,
    [{ label: "roll credits", cls: "primary" }]);
}

export function paintQuests(tab) {
  document.querySelectorAll(`.quest[data-quest]`).forEach(q => {
    const id = q.getAttribute("data-quest");
    const tb = q.getAttribute("data-qtab") || tab;
    const ts = PROG.when(tb, id);
    q.classList.toggle("done", !!ts);
    q.setAttribute("data-tip", ts
      ? `done ${new Date(ts).toLocaleDateString()} — click to un-mark it and redo the experiment`
      : "not done yet — the experiment below earns it. click to mark it done by hand instead");
  });
}

export function paintNav() {
  let done = 0, total = 0;
  for (const [tab, qs] of Object.entries(QUESTS)) {
    total += qs.length;
    done += PROG.tabDone(tab).length;
    const el = document.querySelector(`nav a[data-nav="${tab}"] .nav-q`);
    if (el) {
      const n = PROG.tabDone(tab).length;
      el.className = "nav-q" + (n === qs.length ? " done" : n > 0 ? " some" : "");
    }
  }
  const np = document.getElementById("nav-prog");
  if (np) np.innerHTML = `<b>${done}</b>/${total} quests`;
}

/* ---------------- shared widgets ---------------- */

export function labHead(tab, title, sub) {
  const quests = (QUESTS[tab] || []).map(q =>
    `<span class="quest" data-quest="${q}" data-qtab="${tab}">${esc(QUEST_TEXT[tab][q])}</span>`).join("");
  const pos = trackPos(tab);
  const u = UNIT[tab];
  const chip = pos && u
    ? `<span class="lvl" style="color:${pos.track.color}">${esc(pos.track.short)} · lesson ${pos.n} of ${pos.of} · ~${u.minutes} min</span>`
    : "";
  return `<div class="lab-head">
    <div class="crumbs"><h1>${esc(title)}</h1>${chip}</div>
    <div class="lab-sub">${sub}</div>
    <div class="quests">${quests}</div>
  </div>`;
}

export function nextUp(tab, label) {
  return `<div class="next-up"><a href="#/${tab}">next: ${esc(label)} <span class="arr">→</span></a></div>`;
}

/* closing synthesis — the teaching moment at the end of every unit.
   "Now you can…" objectives from the manifest, then where it gets used. */
/* ================= level check =================
   Conceptual micro-quiz at the end of every unit — the assessment layer
   of the blueprint. Questions live in the manifest (curriculum-as-data).
   Wrong answers teach: per-option feedback names the exact misconception
   and points back at the experiment that cures it. Passing awards the
   unit's `checked` quest — which the map's done-state requires. */
function chkQHtml(unit, qi) {
  const q = UNIT[unit].check[qi];
  return `<div class="chk-steps">${qi + 1} / ${UNIT[unit].check.length}</div>
    <div class="chk-q">${esc(q.q)}</div>
    <div class="chk-opts">${q.options.map((o, i) =>
      `<span class="chip pick chk-opt" tabindex="0" role="button" data-i="${i}">${esc(o.t)}</span>`).join("")}
    </div>
    <div class="chk-fb"></div>`;
}

export function checkHTML(tab) {
  const u = UNIT[tab];
  if (!u || !u.check || !u.check.length) return "";
  if (PROG.has?.(tab, "checked")) {
    return `<div class="card col-12 chk chk-done" data-unit="${esc(tab)}">
      <span class="chk-badge">✓ level check passed</span>
      <span class="dim" style="font-size:11px">the concepts are yours — retake any time:</span>
      <button class="chk-retake">retake</button>
    </div>`;
  }
  return `<div class="card col-12 chk" data-unit="${esc(tab)}" data-qi="0" data-fails="0">
    <div class="chk-h">level check — prove it to yourself</div>
    <div class="chk-body">${chkQHtml(tab, 0)}</div>
  </div>`;
}

export function synthesis(tab) {
  const u = UNIT[tab];
  if (!u) return "";
  const lane = UNITS.filter(x => x.track === u.track);
  const idx = lane.findIndex(x => x.id === tab);
  const nxt = lane[idx + 1] || null;
  const t = TRACKS[u.track];
  /* lane-enders bridge onward: unmagic → the two advanced lanes;
     everything else → back to the map */
  let onward = "";
  if (nxt) {
    onward = `<a class="syn-next" href="#/${nxt.id}">
        <span class="syn-next-k" style="color:${t.color}">next in ${esc(t.short)}</span>
        <b>${esc(nxt.title)}</b> — ${esc(nxt.tagline)}
        <span class="dim">~${nxt.minutes} min →</span></a>`;
  } else if (u.track === "unmagic") {
    const other = Object.keys(TRACKS).filter(k => k !== "unmagic")
      .map(k => UNITS.find(x => x.track === k)).filter(Boolean);
    onward = `<div class="syn-bridge">the basics are yours. two deeper lanes open now —
        pick either order:` +
      other.map(o => `<a class="syn-next" href="#/${o.id}">
        <span class="syn-next-k" style="color:${TRACKS[o.track].color}">${esc(TRACKS[o.track].short)}</span>
        <b>${esc(o.title)}</b> — ${esc(o.tagline)} <span class="dim">~${o.minutes} min →</span></a>`).join("") + `</div>`;
  } else {
    onward = `<a class="syn-next" href="#/start">
      <span class="syn-next-k">end of this lane</span>
      <b>back to your path</b> — see what opened up <span class="dim">→</span></a>`;
  }
  return `${checkHTML(tab)}
  <div class="synth">
    <div class="syn-can">
      <div class="syn-h">before you go — you can now:</div>
      ${u.canDo.map(c => `<div class="syn-item"><span class="syn-check" style="color:${t.color}">✓</span>${esc(c)}</div>`).join("")}
    </div>
    <div class="syn-onward">${onward}</div>
  </div>`;
}

/* dig deeper — a skippable expert aside. Nothing inside is ever required
   for quests or for understanding the main thread; math notation lives
   here after the visual/experiment has done the teaching. */
export function deeper(title, innerHtml) {
  return `<details class="deeper"><summary><span class="deeper-tag">dig deeper</span>${esc(title)}<span class="deeper-skip">skippable — the story doesn't need it</span></summary><div class="deeper-body">${innerHtml}</div></details>`;
}

/* the reel — pop culture held up to the light. Movies imagined these machines
   decades early and mostly got them wrong; naming exactly what they got wrong
   is the unmagic, and recognizing a scene you already know is the hook.
   Seasoning, never the meal: one per unit at most, short, always visible —
   unlike deeper() nothing here is ever formal or required. */
export function reel(movie, year, innerHtml) {
  return `<div class="reel"><div class="reel-perf"></div><div class="reel-in">
    <div class="reel-title"><span class="reel-tag">as seen in the movies</span>
      <span class="reel-movie">${esc(movie)}</span><span class="reel-year">${year}</span></div>
    <div class="reel-body">${innerHtml}</div>
  </div><div class="reel-perf"></div></div>`;
}

/* prediction checkpoint — commit before the reveal. The single most
   evidence-backed mechanic in conceptual-change teaching: a prediction
   you have to stand behind turns "watching a demo" into a test of your
   mental model. Being wrong is the good outcome — it's the update. */
export function predictHTML(id, question, options) {
  return `<div class="pred" id="${id}">
    <div class="pred-q"><span class="pred-tag">predict first</span>${esc(question)}</div>
    <div class="pred-opts">${options.map((o, i) =>
      `<span class="chip pick pred-opt" tabindex="0" role="button" data-i="${i}">${esc(o)}</span>`).join("")}
    </div>
    <div class="pred-note" id="${id}-note"></div>
  </div>`;
}

/* wire the chips inside a predictHTML block.
   opts.onFirstPick(idx) — fires once, use it to arm the run button.
   Returns an object with picked() and verdict(correctIdx, html):
   paints the right/wrong chips and appends the reflection line. */
export function wirePredict(root, id, opts = {}) {
  const box = root.querySelector("#" + id);
  if (!box) return { picked: () => null, verdict: () => {} };
  let idx = null, first = true;
  box.querySelectorAll(".pred-opt").forEach(c =>
    c.addEventListener("click", () => {
      if (idx !== null && !opts.changeable) return;   // commitment means locking in
      idx = +c.dataset.i;
      box.querySelectorAll(".pred-opt").forEach(x =>
        x.classList.toggle("acc", +x.dataset.i === idx));
      if (first) { first = false; opts.onFirstPick?.(idx); }
      else opts.onPick?.(idx);
    }));
  return {
    picked: () => idx,
    reset: () => { idx = null; first = true;
      box.querySelectorAll(".pred-opt").forEach(x => x.classList.remove("acc", "good", "bad"));
      const n = box.querySelector(".pred-note"); if (n) n.innerHTML = ""; },
    verdict: (correctIdx, html) => {
      box.querySelectorAll(".pred-opt").forEach(x => {
        const xi = +x.dataset.i;
        if (correctIdx != null && xi === correctIdx) x.classList.add("good");
        if (xi === idx && correctIdx != null && xi !== correctIdx) x.classList.add("bad");
      });
      const n = box.querySelector(".pred-note");
      if (!n) return;
      /* correctIdx === null means: no option cleanly won — the honest teaching
         is the custom note (e.g. a blindfolded model that lucks into the right
         answer validates neither "it can read" nor "it will miscount"). */
      const hit = correctIdx != null && idx === correctIdx;
      const stdline = correctIdx == null || idx == null ? "" :
        hit ? `<span class="pred-hit">you called it — nice mental model.</span> `
            : `<span class="pred-miss">you predicted otherwise — even better:
               the experiment just updated your model of the machine. That's the point of predicting.</span> `;
      n.innerHTML = stdline + (html || "");
    },
  };
}

export function modelPick(id, opts = {}) {
  const ms = QL.models;
  const sel = `<select id="${id}" class="mpick">${ms.map(m =>
    `<option value="${esc(m.name)}" ${m.name === (opts.value || QL.teach) ? "selected" : ""}>${esc(m.name)} (${fmt.gbS(m.size_gb)}${m.loaded ? ", loaded" : ""})</option>`).join("")}</select>`;
  return sel;
}

export function metricsStrip(m) {
  if (!m) return "";
  const parts = [];
  if (m.tok_per_s != null) parts.push(`<span class="good"><b>${m.tok_per_s}</b> tok/s</span>`);
  if (m.prompt_tokens) parts.push(`<span><b>${m.prompt_tokens}</b> prompt tok</span>`);
  if (m.gen_tokens) parts.push(`<span><b>${m.gen_tokens}</b> gen tok</span>`);
  if (m.load_s) parts.push(`<span><b>${fmt.s(m.load_s)}</b> load</span>`);
  if (m.gen_s != null) parts.push(`<span><b>${fmt.s(m.gen_s)}</b> gen</span>`);
  if (m.done_reason) parts.push(`<span>stop: <b>${esc(m.done_reason)}</b></span>`);
  return `<div class="mstrip">${parts.join("")}</div>`;
}

export function probBars(topList, max = 8) {
  /* topList: [{token, logprob}] → normalize to probabilities */
  const rows = (topList || []).slice(0, max).map(t => ({
    tok: t.token ?? "", p: Math.exp(t.logprob ?? -20),
  }));
  if (!rows.length) return `<div class="dim" style="font-size:11px">no alternatives reported</div>`;
  return `<div class="pbars">${rows.map((r, i) => `
    <div class="pbar${i === 0 ? " top1" : ""}">
      <span class="pt">${esc(r.tok) || "⟨eot⟩"}</span>
      <span class="ptr"><i style="width:${Math.max(0.5, r.p * 100)}%"></i></span>
      <span class="pv">${(r.p * 100).toFixed(1)}%</span>
    </div>`).join("")}</div>`;
}

export async function refreshModels() {
  try {
    const d = await get("/api/models");
    QL.ollamaUp = !d.error;
    QL.models = d.models || [];
    QL.ps = d.ps || [];
    QL.teach = d.teach_model || (QL.models[0] && QL.models[0].name);
  } catch (e) {
    QL.ollamaUp = false;
    throw e;
  }
  return QL;
}

export async function getArch(name) {
  const k = name;
  if (!QL.archCache[k]) {
    QL.archCache[k] = await get(`/api/models/${encodeURIComponent(name)}/arch`);
  }
  return QL.archCache[k];
}

export async function journal(tab, kind, data) {
  try { await post("/api/journal", { tab, kind, data }); _journalCache = null; } catch (e) {}
}

/* ---------- backward glances: the journal remembers the student ----------
   When a unit opens, surface one artifact the student personally produced
   in an earlier lesson, phrased as a retrieval question. Retrieval practice
   is what makes memory stick — and the bench is theirs, not a textbook's. */
const RECALLS = {
  generate: {
    kind: "letters", from: "tokens",
    text: d => `In Tokens, your ${esc(d.model)} said “${esc(d.word)}” has ${esc(d.said)}
      ‘${esc(d.letter)}’ — ${String(d.said) === String(d.truth)
        ? `a lucky hit (even blind dice land sometimes)`
        : `the truth was ${d.truth}`}. <b>Do you remember why it can't count
      letters?</b> Today you'll watch it write beautiful text anyway — one dice-roll at a time.`,
  },
  think: {
    kind: "desk", from: "chat",
    text: d => `In Chat, your ${esc(d.model)} ${d.remembered ? "remembered" : "<b>forgot</b>"} your
      name once the desk filled up. Do you remember where the name went? Today the question is
      different: what does the machine do when the problem is <b>hard</b>?`,
  },
  inject: {
    kind: "judge", from: "shape",
    text: d => `In Shape you trained a reward model with your own clicks —
      and watched it learn to hack <i>you</i>. Now the deeper cut: if the
      machine's manners are only a pressure, <b>who holds the line when the
      pressure is pushed?</b> Nobody inside. Let us show you.`,
  },
  scale: {
    kind: "measure", from: "hardware",
    text: d => `Your own bench measured it: ${esc(d.model)} at ${fmt.ctx(d.ctx)} context costs
      <b>${fmt.gb(d.ps_vram_gb)}</b> of VRAM. Today: what those gigabytes buy — and what
      happens when users arrive in a crowd.`,
  },
};
let _journalCache = null;
async function journalItems() {
  if (_journalCache) return _journalCache;
  try {
    const d = await get("/api/journal?limit=1000");
    _journalCache = d.items || [];
  } catch (e) { _journalCache = []; }
  return _journalCache;
}
export async function mountRecall(appEl, tab) {
  const cfg = RECALLS[tab];
  if (!cfg) return;
  const items = await journalItems();
  const hit = items.find(e => e.kind === cfg.kind);   /* journal is newest-first */
  if (!hit || !hit.data) return;
  const head = appEl.querySelector(".lab-head");
  if (!head) return;
  const div = document.createElement("div");
  div.className = "recall";
  div.innerHTML = `<span class="recall-tag">backward glance — from your own ${cfg.from} bench
      <span class="recall-arch">⬡ the Curator keeps it — open the archive</span></span>
    <span class="recall-body">${cfg.text(hit.data)}</span>`;
  div.addEventListener("click", openArchive);
  div.style.cursor = "pointer";
  head.after(div);
}

/* ollama-down / empty-library guard for experiments */
export function ollamaGuard() {
  if (QL.models.length) return "";
  if (QL.ollamaUp === false) {
    return `<div class="notice warn">Ollama isn't reachable — experiments are asleep.
      Start <code>ollama serve</code> and refresh.</div>`;
  }
  /* up but no models — offer a starter pull */
  return `<div class="notice">Ollama is running but has <b>no models yet</b> —
    the lab needs one to play with.<br>
    <button class="primary" data-pull="smollm2:135m" style="margin-top:10px">
      pull smollm2:135m — 0.3 GB, the perfect first model</button>
    <div class="dim" style="font-size:10.5px;margin-top:6px" id="pull-status">
      downloads from ollama.com once, then lives on your disk forever</div></div>`;
}

/* keyboard support for clickable chips (tabindex set at template sites) */
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") &&
      e.target.classList?.contains("pick") &&
      e.target.classList.contains("chip")) {
    e.preventDefault(); e.target.click();
  }
});

/* delegated pull-button handler (works inside guards anywhere) */
/* level check clicks — delegated so re-renders never need re-wiring */
document.addEventListener("click", (e) => {
  const opt = e.target.closest(".chk-opt");
  if (opt && opt.closest(".chk")) {
    const box = opt.closest(".chk");
    if (box.classList.contains("chk-done")) return;
    const unit = box.dataset.unit;
    const u = UNIT[unit];
    if (!u || !u.check) return;
    const qi = +box.dataset.qi || 0;
    const q = u.check[qi];
    if (!q) return;
    if (opt.classList.contains("dead") || opt.classList.contains("good")) return;
    if (box.dataset.locked === "1") return;   /* correct already found — waiting for next */
    const fb = box.querySelector(".chk-fb");
    const o = q.options[+opt.dataset.i];
    if (o.right) {
      opt.classList.add("good");
      box.dataset.locked = "1";
      const last = qi + 1 >= q_len(u);
      fb.innerHTML = `<div class="chk-fbline ok">✓ ${esc(o.fb)}</div>
        <button class="primary chk-next" style="margin-top:8px">${last ? "finish the check" : "next question →"}</button>`;
    } else {
      opt.classList.add("bad", "dead");
      box.dataset.fails = String((+box.dataset.fails || 0) + 1);
      fb.innerHTML = `<div class="chk-fbline nope">✗ ${esc(o.fb)}
        <span class="chk-replay">the cure: revisit <b>${esc(q.replay)}</b> above — then pick again.</span></div>`;
    }
    return;
  }
  const nx = e.target.closest(".chk-next");
  if (nx) {
    const box = nx.closest(".chk");
    const unit = box.dataset.unit;
    const u = UNIT[unit];
    const qi = +box.dataset.qi || 0;
    if (qi + 1 >= u.check.length) {
      const fails = +box.dataset.fails || 0;
      PROG.mark(unit, "checked");
      journal(unit, "levelcheck", { questions: u.check.length, wrong_first_picks: fails });
      box.classList.add("chk-done");
      box.innerHTML = `<span class="chk-badge">✓ level check passed${fails ? ` — with ${fails} correction${fails > 1 ? "s" : ""} along the way` : " — flawless"}</span>
        <span class="dim" style="font-size:11px">${fails
          ? "corrections are learning — the wrong picks are where the model updated."
          : "first try on every question. this level is truly yours."}</span>
        <button class="chk-retake">retake</button>`;
    } else {
      box.dataset.qi = String(qi + 1);
      delete box.dataset.locked;
      box.querySelector(".chk-body").innerHTML = chkQHtml(unit, qi + 1);
    }
    return;
  }
  const rt = e.target.closest(".chk-retake");
  if (rt) {
    const box = rt.closest(".chk");
    const unit = box.dataset.unit;
    box.classList.remove("chk-done");
    box.dataset.qi = "0";
    box.dataset.fails = "0";
    delete box.dataset.locked;
    box.innerHTML = `<div class="chk-h">level check — prove it to yourself</div>
      <div class="chk-body">${chkQHtml(unit, 0)}</div>`;
    return;
  }
});
function q_len(u) { return u.check.length; }

/* quest chips are student-controlled: click toggles done/not-done.
   honor system — un-marking is the honest move when a quest fired
   but the concept didn't land; marking by hand is the student's call. */
document.addEventListener("click", (e) => {
  const qel = e.target.closest(".quest[data-quest]");
  if (!qel) return;
  const tab = qel.getAttribute("data-qtab");
  const id = qel.getAttribute("data-quest");
  if (!tab || !id) return;
  if (PROG.has(tab, id)) {
    PROG.unmark(tab, id);
    toast(`unmarked — ${QUEST_TEXT[tab]?.[id] || id}. the experiment is yours to redo`);
  } else {
    PROG.mark(tab, id, true);
    toast(`marked done by hand — ${QUEST_TEXT[tab]?.[id] || id}. your call`);
  }
});

/* progress reset — lives on the path map; delegated because the map
   repaints itself (outerHTML swap) whenever progress changes */
document.addEventListener("click", async (e) => {
  if (!e.target.closest("#prog-reset")) return;
  const yes = await dlg("Reset all progress?",
    `<p>Every quest in every lesson goes back to undone — the path closes up again
     and you walk it fresh.</p>
     <p class="dim" style="font-size:11.5px">Your lab journal stays untouched: the record of
     experiments you actually ran is history, and history isn't erased. Only the
     "what have I mastered" marks reset.</p>`,
    [{ label: "keep my progress", value: 0 },
     { label: "reset everything", cls: "primary", value: 1 }]);
  if (yes !== 1) return;
  PROG.reset();
  toast("progress reset — the path is new again");
});

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pull]");
  if (!b || b.disabled) return;
  const name = b.dataset.pull;
  b.disabled = true;
  b.textContent = `pulling ${name}…`;
  post("/api/models/pull", { name }).catch(e => {
    b.disabled = false; b.textContent = `pull ${name}`; toast(e.message, "err");
  });
});

/* ---------------- events (SSE) ---------------- */

const listeners = new Set();
export function onEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
(function startSSE() {
  let es = null;
  const open = () => {
    es = new EventSource("/api/events");
    es.onmessage = (e) => {
      let ev = null;
      try { ev = JSON.parse(e.data); } catch (err) {}
      if (ev) listeners.forEach(fn => { try { fn(ev); } catch (err) {} });
    };
    es.onerror = () => { es.close(); setTimeout(open, 4000); };
  };
  if (document.readyState !== "loading") open();
  else document.addEventListener("DOMContentLoaded", open);
})();

/* pull-button progress (must register after `listeners` exists) */
onEvent((ev) => {
  if (ev.kind !== "pull") return;
  const b = document.querySelector(`[data-pull="${CSS.escape(ev.name)}"]`);
  const st = document.getElementById("pull-status");
  if (ev.status === "done") {
    if (b) { b.textContent = `✓ ${ev.name} is on your disk`; b.classList.add("ok"); }
    if (st) st.innerHTML = "refresh the tab — your experiments are awake now";
    refreshModels().catch(() => {});
    toast(`${ev.name} pulled — ready for experiments`);
  } else if (ev.status === "error") {
    if (b) { b.disabled = false; b.textContent = `pull ${ev.name} — retry`; }
    if (st) st.textContent = ev.error || "pull failed";
  } else if (b && ev.pct != null) {
    b.textContent = `pulling ${ev.name} — ${ev.pct}%`;
    if (st && ev.total_gb) st.textContent = `${ev.done_gb}/${ev.total_gb} GB`;
  }
});

/* ---------------- router ---------------- */

const ROUTES = {
  start:    () => import("./t_start.js"),
  tokens:   () => import("./t_tokens.js"),
  chat:     () => import("./t_chat.js"),
  neuron:   () => import("./t_neuron.js"),
  grow:     () => import("./t_grow.js"),
  anatomy:  () => import("./t_anatomy.js"),
  generate: () => import("./t_generate.js"),
  hardware: () => import("./t_hardware.js"),
  think:    () => import("./t_think.js"),
  truth:    () => import("./t_truth.js"),
  shape:    () => import("./t_shape.js"),
  inject:   () => import("./t_inject.js"),
  scale:    () => import("./t_scale.js"),
  clinic:   () => import("./t_clinic.js"),
};

let currentCleanup = null;
export function cleanup(fn) { currentCleanup = fn; }

async function route() {
  const hash = (location.hash || "#/start").replace(/^#\/?/, "").split("?")[0];
  const tab = ROUTES[hash] ? hash : "start";
  QL.route = tab;
  document.querySelectorAll("nav a[data-nav]").forEach(a =>
    a.classList.toggle("active", a.dataset.nav === tab));
  const app = document.getElementById("app");
  if (currentCleanup) { try { currentCleanup(); } catch (e) {} currentCleanup = null; }
  app.innerHTML = `<div class="loading">loading…</div>`;
  try {
    const mod = await ROUTES[tab]();
    app.innerHTML = "";
    await mod.default(app);
    paintQuests(tab);
    mountRecall(app, tab);
  } catch (e) {
    app.innerHTML = `<div class="lab"><div class="lab-inner">
      <div class="notice warn">tab failed to load: ${esc(e.message || e)}</div></div></div>`;
    console.error(e);
  }
}

/* ---------------- boot ---------------- */

async function pollStatus() {
  const el = document.getElementById("ollama-status");
  try {
    const h = await get("/api/health");
    QL.version = h.version;
    if (el) {
      el.className = "nav-right " + (h.ollama ? "ok" : "down");
      el.textContent = h.ollama ? `ollama ${h.ollama}` : "ollama down";
      el.title = h.ollama ? `ollama ${h.ollama} — local model server` : "ollama unreachable";
    }
  } catch (e) {
    if (el) { el.className = "nav-right down"; el.textContent = "api down"; }
  }
}

/* ---------------- the Archive — the Curator keeps your journal ---------------- */
/* Ready Player One: the Curator preserves every moment of Halliday's life so
   gunters can study it. QuantLab's journal is the same idea inverted — every
   experiment the STUDENT ran, preserved for the student. Backward glances
   already quote it; this is the vault itself. */
function _archEntry(e) {
  const d = new Date(e.ts * 1000);
  const when = d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const data = e.data && typeof e.data === "object" ? e.data : {};
  const skip = new Set(["predicted"]);
  const chips = Object.entries(data)
    .filter(([k, v]) => !skip.has(k) && v != null && typeof v !== "object")
    .slice(0, 6)
    .map(([k, v]) => {
      if (typeof v === "boolean") return `<span class="arch-kv ${v ? "ok" : "no"}">${esc(k)}: ${v ? "yes" : "no"}</span>`;
      return `<span class="arch-kv"><i>${esc(k)}</i> ${esc(String(typeof v === "number" && !Number.isInteger(v) ? +v.toFixed(2) : v).slice(0, 42))}</span>`;
    }).join("");
  return `<div class="arch-row">
    <span class="arch-when">${when}</span>
    <span class="arch-kind">${esc(e.kind)}</span>
    <span class="arch-data">${chips}</span>
  </div>`;
}
async function openArchive() {
  const items = await journalItems();
  const order = UNITS.map(u => u.id);
  const byTab = {};
  for (const e of items) {
    if (!byTab[e.tab]) byTab[e.tab] = [];
    byTab[e.tab].push(e);
  }
  const orphans = Object.keys(byTab).filter(t => !order.includes(t));
  const sections = order.filter(t => byTab[t]).concat(orphans).map(t => {
    const u = UNIT[t];
    const rows = byTab[t].slice(0, 30).map(_archEntry).join("");
    const more = byTab[t].length > 30 ? `<div class="dim" style="font-size:10px;padding:2px 0">…and ${byTab[t].length - 30} older entries, still kept</div>` : "";
    return `<div class="arch-sec">
      <div class="arch-sec-h"><b>${esc(u?.title || t)}</b>
        <span class="dim">${byTab[t].length} ${byTab[t].length === 1 ? "entry" : "entries"}</span></div>
      ${rows}${more}
    </div>`;
  }).join("");
  const body = items.length ? sections : `<div class="arch-empty">
      <p>The vault is empty — not one experiment on record.</p>
      <p class="dim">Every experiment you run is preserved here, automatically:
      the desks that overflowed, the vaults you breached, the measurements your
      bench produced. Run one and the Curator begins his work.</p></div>`;
  const ovl = h(`<div class="ovl arch-ovl"><div class="dlg arch">
    <div class="arch-head">
      <div class="arch-title">⬡ the Archive</div>
      <div class="arch-sub">kept by <b>the Curator</b> — ${items.length} ${items.length === 1 ? "entry" : "entries"} preserved</div>
    </div>
    <div class="arch-reel">
      <span class="reel-tag" style="font-size:9.5px">as seen in the movies</span>
      <b>Ready Player One</b> <span class="dim">2018</span> —
      in Halliday's archive the Curator keeps every moment of a life, and the gunters
      who study it become the ones who understand it. Your bench has such an archive too.
      Nothing you measure here is ever lost — <b>the glance backward is half the course.</b>
    </div>
    <div class="arch-body">${body}${items.length ? `<div class="arch-egg">the Curator
      notes that you read the archive all the way to the end. That's exactly how
      the first clue was ever found — nobody looks at what everyone else scrolls past.</div>` : ""}</div>
    <div class="dlg-a"><button class="primary">back to the lab</button></div>
  </div></div>`);
  ovl.querySelector("button").onclick = () => ovl.remove();
  ovl.addEventListener("mousedown", (e) => { if (e.target === ovl) ovl.remove(); });
  const onKey = (e) => { if (e.key === "Escape") { ovl.remove(); document.removeEventListener("keydown", onKey); } };
  document.addEventListener("keydown", onKey);
  document.body.appendChild(ovl);
}

function about() {
  dlg("QuantLab", `
    <div style="text-align:center">
      <div class="ab-t">Unmagic AI</div>
      <div class="ab-s">v${esc(QL.version || "?")} — part of the quant_* suite</div>
      <div class="ab-s" style="margin-top:10px;text-align:left">
        Kids think AI is magic. Adults think it's a brain. It's neither —
        it's a file of numbers, run through matrix multiplication,
        inside a program called ollama, on your GPU. This lab proves it,
        one experiment at a time.<br><br>
        A full course: four lanes from <i>zero knowledge</i> to
        <i>reading sick deployments like an engineer</i>. Predict before
        every experiment, prove every level in the checks, break a bot's
        rules, cure all six patients in the clinic — and nothing about
        these machines will ever feel like magic again. Everything runs
        on your own hardware; no account, no cloud, no leaving the
        building. A little cinema along the way, because Hollywood's
        version needed correcting anyway.<br><br>
        The lab itself practices what it preaches: dependency-free vanilla
        JavaScript, no build step, no framework — view source and read every
        line. The machine is yours; so is the lens.</div>
      <div class="ab-c">siblings: quant_fit&nbsp;(sizing) · quant_flow&nbsp;(agents) · quant_sieve&nbsp;(bench)</div>
    </div>`, [{ label: "back to the lab", cls: "primary" }]);
}

function buildNav() {
  const nav = document.getElementById("topnav");
  const prog = document.getElementById("nav-prog");
  if (!nav || !prog) return;
  let prevTrack = null;
  for (const u of UNITS) {
    const a = document.createElement("a");
    a.href = `#/${u.id}`;
    a.dataset.nav = u.id;
    if (u.track !== prevTrack) {
      a.dataset.trackstart = u.track;
      a.style.setProperty("--trackc", TRACKS[u.track].color);
    }
    a.innerHTML = `${esc(u.title)}<span class="nav-q" data-q="${esc(u.id)}"></span>`;
    nav.insertBefore(a, prog);
    prevTrack = u.track;
  }
}

/* nav scroll affordance — toggle edge fades based on overflow direction */
function navFade() {
  const nav = document.getElementById("topnav");
  if (!nav) return;
  const upd = () => {
    const more = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4;
    const before = nav.scrollLeft > 4;
    nav.classList.toggle("nav-more", more);
    nav.classList.toggle("nav-before", before);
  };
  nav.addEventListener("scroll", upd, { passive: true });
  new ResizeObserver(upd).observe(nav);
  upd();
}

async function boot() {
  buildNav();
  navFade();
  // one-click login: /?token=<tok> → trade for the cookie, scrub the URL
  const tok = new URLSearchParams(location.search).get("token");
  if (tok) {
    try {
      await fetch("/api/login", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tok }) });
    } catch (e) {}
    history.replaceState(null, "", location.pathname + location.hash);
  }
  document.getElementById("nav-about")?.addEventListener("click", about);
  document.getElementById("nav-archive")?.addEventListener("click", openArchive);
  paintNav();
  pollStatus();
  setInterval(pollStatus, 9000);
  try { await refreshModels(); } catch (e) { /* ollama down — tabs handle */ }
  window.addEventListener("hashchange", route);
  route();
  // periodic ps refresh so "loaded" dots stay true
  setInterval(async () => {
    try { await refreshModels(); } catch (e) {}
  }, 20000);
}

boot();
