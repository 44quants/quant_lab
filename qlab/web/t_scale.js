/* Tab 11 — Scale: the systems view. Prefill vs decode (compute vs bandwidth),
   micro-batching, concurrency economics, and Mixture-of-Experts vs dense. */
import { QL, reel, esc, get, post, fmt, labHead, modelPick,
         PROG, ollamaGuard, journal, getArch, cleanup,
         deeper, synthesis, predictHTML, wirePredict } from "./app.js";

/* filler prompt of ~nTokens — repetitive but natural text */
const FILLER_P = `The history of computing is a story of abstraction. First we moved
from wires and vacuum tubes to transistors, then to integrated circuits, then to
microprocessors. Each layer hid the one below it, and each layer let more people
build more things with less knowledge of what hums underneath. Software did the
same: machine code, assembly, compilers, interpreters, frameworks, and now models
that write the code themselves. The lesson is never that the lower layers stop
mattering — only that fewer people are forced to look at them. `;

function filler(nTok) {
  let s = "";
  const target = nTok * 4;
  while (s.length < target) s += FILLER_P;
  return s.slice(0, target);
}

export default async function render(root) {
  const models = QL.models;

  /* find MoE models + dense comparisons via arch metadata */
  let moeInfo = {};  // name → arch
  if (models.length) {
    try {
      const archs = await Promise.all(models.slice(0, 12).map(m => getArch(m.name).catch(() => null)));
      models.forEach((m, i) => { if (archs[i]) moeInfo[m.name] = archs[i]; });
    } catch (e) {}
  }
  const moeModels = models.filter(m => (moeInfo[m.name]?.expert_count || 0) > 0);
  const denseDefault = models.find(m => /llama3/.test(m.name))?.name ||
    models.filter(m => !moeModels.includes(m)).sort((a, b) => b.size_gb - a.size_gb)[0]?.name || QL.teach;
  const moeDefault = moeModels[0]?.name || null;
  const spec = moeDefault ? moeInfo[moeDefault] : null;

  /* VRAM for spill warning */
  let vramTotal = 0;
  try {
    const hw = await get("/api/hw");
    vramTotal = (hw.gpus || []).filter(g => !g.virtual).reduce((s, g) => s + g.vram_gb, 0);
  } catch (e) {}

  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("scale", "The speed of thought",
      `Why does a long document take forever to <i>start</i> answering, then
       stream steadily? Why do API providers charge less for input tokens than
       output? And how can a 56-billion-parameter model run on a gaming PC?
       Three tricks — batching, bandwidth, and sleeping experts — explain every
       speed you have measured in this lab.`)}

    <div class="lab-grid">
      <div class="card col-5 learn">
        <h2>two different jobs, two different bottlenecks</h2>
        <p><b>Reading (prefill)</b> is parallel. Your whole prompt — hundreds of
        tokens — is processed in <i>one</i> giant matrix multiplication. Every
        GPU lane has work; the limit is raw compute. Inside the engine the
        prompt is even chopped into <b>micro-batches</b>
        (<span class="w">ubatch</span>, typically 512–2048 tokens per bite) so a
        huge prompt can't exhaust memory — same math, digestible pieces.</p>
        <p><b>Writing (decode)</b> is strictly serial. One token per pass, no
        shortcuts — and each pass must <i>read every weight</i> from memory
        while doing almost no arithmetic with it. The limit is <b>memory
        bandwidth</b>, not compute. That's why your GPU's util% yawns during
        generation while its memory controller screams.</p>
        <p>Consequences you can feel: <b>time to first token</b> grows with the
        prompt (that's prefill happening); output tokens cost more than input
        tokens (serial vs parallel); and since decode underuses compute,
        <b>batching many users</b> into the same weight-read is nearly free
        throughput — the entire business model of inference serving.</p>
        <div class="big-q">Decode is a bandwidth problem wearing a compute
        costume. Everything in fast inference — KV cache, quantization, MoE,
        batching — is a way to read fewer bytes per token.</div>
        ${deeper("the arithmetic of why — bytes vs operations", `
          <p>An 8B model at 4-bit quantization is ~4 GB of weights. Every single
          decoded token must <b>read all of them</b> — but the math per token is
          only ~2 operations per parameter (~16 billion operations). Sounds like
          a lot? A 3090 does ~35 <i>trillion</i> operations per second — the
          arithmetic finishes in half a millisecond. Meanwhile its memory bus
          moves ~1 TB/s, so reading 4 GB takes ~4 milliseconds. <b>The memory
          bus is 8× slower to deliver the numbers than the lanes are to crunch
          them</b> — the lanes spend most of each token waiting for food.</p>
          <div class="math">decode time/token ≈ weight bytes ÷ memory bandwidth</div>
          <p>Precisely why quantization is a speed trick, not just a storage
          trick: 4-bit weights are 4× fewer bytes to read per token. And why
          batching works: feed 8 users' tokens in one pass and the same weight-read
          feeds 8 computations — nearly free throughput.</p>`)}
        ${reel("The Matrix Reloaded", 2003, `
          <p>Agent Smith fights one man with a hundred of himself.</p>
          <p><span class="reel-right">Got right:</span> it is the same mind in every
          suit. Everyone chatting with a model is talking to one file.</p>
          <p><span class="reel-wrong">Got wrong:</span> the hundred bodies. A server
          keeps <b>one</b> copy of the weights and gives each conversation only its
          own notes, the KV cache. A hundred full Smiths would need a hundred GPUs;
          the carpool test below needs one.</p>`)}
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> two speeds of thought — measure them</h3>
        <div class="exp-hint">Real runs with filler prompts of growing size.
          <b>Log scale</b> — the gap is that big. Watch prefill throughput
          (teal) tower over decode (purple), and time-to-first-token grow with
          the prompt.</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("sp-model")}
          <label style="width:auto">prompt size</label>
          <div class="presets" id="sp-sizes" style="margin:0">
            ${[64, 256, 1024, 4096].map((n, i) => `<span class="chip pick${i === 1 ? " acc" : ""}" tabindex="0" role="button" data-n="${n}">~${n}</span>`).join("")}
          </div>
          <button id="sp-go" class="primary" style="margin-left:auto">measure</button></div>
        <div class="svg-scroll"><svg class="speedchart" id="spchart" viewBox="0 0 640 252"></svg></div>
        <div class="sp-legend">
          <span><i style="background:var(--accent)"></i>prefill — reading, parallel</span>
          <span><i style="background:var(--accent2)"></i>decode — writing, serial</span>
          <span style="margin-left:auto" id="sp-ratio"></span>
        </div>
        <div id="sp-note" class="dim" style="font-size:12px;margin-top:6px"></div>` : ollamaGuard()}
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag real">REAL</span> the carpool test — what do concurrent users cost?</h3>
        <div class="exp-hint">Decode underuses the GPU — so a second user should
          nearly free-ride the same weight reads. Or not? Fire 1 generation,
          then 4 at once, and measure what your server actually does. Either
          outcome is the lesson.</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("cp-model")}</div>
        <div class="btn-row">
          <button id="cp-1">▶ 1 user</button>
          <button id="cp-4" class="primary" disabled>▶▶ 4 users at once</button>
        </div>
        ${predictHTML("cp-pred",
          "run 1 user first for the baseline. Then: 4 users type at the same time — the total wall-clock for all four will be…",
          ["about the same as one — a nearly free lunch",
           "about 4× as long — they wait in line",
           "somewhere in between"])}
        <div id="cp-rows" style="margin-top:10px"></div>
        <div id="cp-verdict" style="margin-top:8px"></div>` : ollamaGuard()}
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag sim">SIM+REAL</span> the sleeping brain — mixture of experts</h3>
        <div class="exp-hint">${spec
          ? `<b>${esc(moeDefault)}</b> on your disk is real: <b>${spec.expert_count} experts</b>
             per layer, only <b>${spec.experts_used} awake per token</b> —
             ${fmt.big(spec.params)} total weights, but each token touches a small slice.
             Feed tokens through the router:`
          : `A Mixture-of-Experts layer keeps many specialist feed-forward nets
             ("experts"); a tiny <b>router</b> network reads each token and wakes
             only a few of them. Total brain: huge. Cost per token: small.
             Feed tokens through the router:`}</div>
        <div class="svg-scroll"><svg class="lab-svg moe-svg" id="moesvg" viewBox="0 0 560 250"></svg></div>
        <div class="btn-row">
          <button id="moe-feed" class="primary">▶ feed tokens</button>
          <span class="dim mono" id="moe-cap" style="font-size:11.5px;align-self:center"></span>
        </div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> weigh the trick — MoE vs dense, live</h3>
        <div class="exp-hint">The claim: a huge MoE generates at the speed of
          its <i>active</i> slice, not its total size — because only the awake
          experts' weights are read per token. The catch: <b>all</b> the weights
          must still sit in memory, and if they spill to RAM, every read crosses
          the PCIe bridge at crawling speed. Measure yours. First load of a big
          model can take minutes, because the weights physically move. And the very
          first answer can be over 100× slower than the next if the GPU's code still
          has to be translated (the slow load mystery from Hardware). So this
          race warms up before timing, as every honest benchmark must.</div>
        ${models.length ? `
        <div class="ctl-row"><label>dense</label>${modelPick("mx-dense", { value: denseDefault })}
          <label style="width:auto">${moeModels.length ? "moe" : "vs"}</label>
          ${modelPick("mx-moe", { value: moeDefault || models[models.length - 1]?.name })}
          <button id="mx-go" class="primary" style="margin-left:auto" disabled>race them</button></div>
        ${predictHTML("mx-pred",
          "before the race — who writes faster, and why?",
          ["the smaller dense model — fewer weights to read",
           "the bigger one can win — if most of its weights sleep",
           "dead heat — size is all that matters"])}
        ${moeModels.length ? "" : `<div class="dim" style="font-size:11.5px;margin-top:2px">
          no mixture-of-experts model in your library — the race still teaches speed-vs-size
          with any two models. (a qwen "a3b" or mixtral-class model makes it dramatic.)</div>`}
        <div id="mx-out" style="margin-top:10px"></div>` : ollamaGuard()}
      </div>

      <div class="card col-12 learn" style="text-align:center">
        <div class="big-q">End of the advanced path. You have watched text become
        numbers, numbers become guesses, guesses become lies, lies become manners —
        and all of it become <b>throughput</b>, measured in tokens per second on
        your own silicon. The magic is not only dead; you know exactly what it
        costs.</div>
        <div class="dim" style="font-size:12px;margin-top:8px">where next:
          <b>quant_fit</b> predicts which models fit your VRAM before loading
          · <b>quant_flow</b> wires models into agent pipelines ·
          <b>quant_sieve</b> benchmarks them honestly</div>
      </div>
    </div>
    ${synthesis("scale")}
  </div></div>`;

  if (!models.length) return;

  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a) => { const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };

  /* ================= prefill vs decode ================= */
  const chart = root.querySelector("#spchart");
  const points = [];   // {model, promptTok, prefill, decode, ttft}
  const warmed = new Set();
  let spSize = 256;
  root.querySelectorAll("#sp-sizes .chip").forEach(c =>
    c.addEventListener("click", () => {
      root.querySelectorAll("#sp-sizes .chip").forEach(x => x.classList.remove("acc"));
      c.classList.add("acc"); spSize = +c.dataset.n;
    }));

  const LOGMIN = 1, LOGMAX = 5;   // y: 10^1 .. 10^5 tok/s
  function drawChart() {
    chart.innerHTML = "";
    const X0 = 46, X1 = 630, Y0 = 14, Y1 = 210;
    const xmax = Math.max(4096, ...points.map(p => p.promptTok)) * 1.08;
    /* grid: y log lines */
    for (let e = LOGMIN; e <= LOGMAX; e++) {
      const y = Y1 - (e - LOGMIN) / (LOGMAX - LOGMIN) * (Y1 - Y0);
      chart.appendChild(el("line", { x1: X0, y1: y, x2: X1, y2: y,
        stroke: "rgba(255,255,255,.05)", "stroke-width": 1 }));
      const t = el("text", { x: X0 - 6, y: y + 3, "text-anchor": "end", class: "svg-cap" });
      t.textContent = e >= 3 ? (Math.pow(10, e - 3)) + "k" : Math.pow(10, e);
      chart.appendChild(t);
    }
    /* x ticks */
    for (const xv of [64, 256, 1024, 2048, 4096]) {
      if (xv > xmax) continue;
      const x = X0 + xv / xmax * (X1 - X0);
      const t = el("text", { x, y: Y1 + 14, "text-anchor": "middle", class: "svg-cap" });
      t.textContent = xv >= 1024 ? (xv / 1024) + "k" : xv;
      chart.appendChild(t);
      chart.appendChild(el("line", { x1: x, y1: Y1, x2: x, y2: Y1 + 4, stroke: "var(--line2)" }));
    }
    const capX = el("text", { x: X1, y: Y1 + 28, "text-anchor": "end", class: "svg-cap" });
    capX.textContent = "prompt tokens →"; chart.appendChild(capX);
    const capY = el("text", { x: X0 + 4, y: Y0 - 4, class: "svg-cap" });
    capY.textContent = "tok/s (log) ↑"; chart.appendChild(capY);
    if (!points.length) {
      const t = el("text", { x: (X0 + X1) / 2, y: (Y0 + Y1) / 2, "text-anchor": "middle", class: "svg-label" });
      t.setAttribute("fill", "var(--dim)");
      t.textContent = "press measure — real points appear here";
      chart.appendChild(t);
      return;
    }
    const yOf = (v) => Y1 - (Math.log10(Math.max(10, v)) - LOGMIN) / (LOGMAX - LOGMIN) * (Y1 - Y0);
    const xOf = (v) => X0 + v / xmax * (X1 - X0);
    /* series lines — connected within a model only (mixing models would lie) */
    for (const [key, color] of [["prefill", "var(--accent)"], ["decode", "var(--accent2)"]]) {
      const byModel = {};
      for (const p of points) (byModel[p.model] = byModel[p.model] || []).push(p);
      for (const pts of Object.values(byModel)) {
        pts.sort((a, b) => a.promptTok - b.promptTok);
        if (pts.length > 1) {
          chart.appendChild(el("polyline", {
            points: pts.map(p => `${xOf(p.promptTok)},${yOf(p[key])}`).join(" "),
            fill: "none", stroke: color, "stroke-width": 1.4, opacity: 0.55 }));
        }
      }
      for (const p of points) {
        const c = el("circle", { cx: xOf(p.promptTok), cy: yOf(p[key]), r: 4.5,
          fill: color, stroke: "var(--bg)", "stroke-width": 1.5 });
        c.setAttribute("data-tip", `${p.model} · prompt ${fmt.num(p.promptTok)} tok\n` +
          `${key === "prefill" ? "prefill" : "decode"}: ${fmt.num(Math.round(p[key]))} tok/s` +
          (key === "prefill" ? `\ntime to first token: ${fmt.s(p.ttft)}` : ""));
        chart.appendChild(c);
      }
    }
  }
  drawChart();

  let spBusy = false;
  root.querySelector("#sp-go").addEventListener("click", async () => {
    if (spBusy) return;
    spBusy = true;
    const model = root.querySelector("#sp-model").value;
    const note = root.querySelector("#sp-note");
    note.innerHTML = `<span class="chat-thinking">running a ~${spSize}-token prompt + 24 tokens of output <i>●</i><i>●</i><i>●</i></span>`;
    try {
      /* first measurement of a freshly loaded model is load-distorted —
         warm it once per session before trusting the numbers */
      if (!warmed.has(model)) {
        note.innerHTML = `<span class="chat-thinking">warming ${esc(model)} — first-run numbers measure the load, not the model <i>●</i><i>●</i><i>●</i></span>`;
        await post("/api/gen", { model, prompt: "hi", options: { num_predict: 8, temperature: 0 } });
        warmed.add(model);
        note.innerHTML = `<span class="chat-thinking">running a ~${spSize}-token prompt + 24 tokens of output <i>●</i><i>●</i><i>●</i></span>`;
      }
      const r = await post("/api/gen", { model, prompt: filler(spSize),
        options: { num_predict: 24, temperature: 0 } });
      const m = r.metrics || {};
      if (!m.prompt_tok_per_s || !m.tok_per_s) throw new Error("no timing metrics returned");
      points.push({ model, promptTok: m.prompt_tokens || spSize,
        prefill: m.prompt_tok_per_s, decode: m.tok_per_s, ttft: m.prompt_s });
      drawChart();
      const last = points[points.length - 1];
      const ratio = last.prefill / last.decode;
      root.querySelector("#sp-ratio").innerHTML =
        `prefill is <b class="acc">${ratio.toFixed(0)}×</b> faster here`;
      note.innerHTML = `read <b>${fmt.num(last.promptTok)}</b> tokens in
        <b>${fmt.s(last.ttft)}</b> (that's the wait before the first answer token — TTFT) at
        <b class="acc">${fmt.num(Math.round(last.prefill))} tok/s</b>, then wrote at
        <b style="color:var(--accent2)">${fmt.num(Math.round(last.decode))} tok/s</b>.
        Same weights, same GPU — the only difference is parallel vs serial.
        ${points.length === 1 ? `<br><span class="dim">now pick another prompt size and measure again — the shape of the two lines is the lesson.</span>` : ""}
        ${points.filter(p => p.promptTok >= 1024).length
          ? `<br>Notice prefill throughput stay high as prompts grow — it's compute-bound
             and happy — while TTFT climbs linearly: reading is fast, not free.
             Inside, the prompt was chewed in micro-batches (ubatch) — parallel bites, never one giant mouthful.` : ""}`;
      if (points.length >= 2) PROG.mark("scale", "twospeeds");
      journal("scale", "speeds", { model, prompt: last.promptTok,
        prefill: Math.round(last.prefill), decode: Math.round(last.decode) });
    } catch (e) {
      note.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
    spBusy = false;
  });

  /* ================= carpool test ================= */
  const rowsEl = root.querySelector("#cp-rows");
  const verdictEl = root.querySelector("#cp-verdict");
  const results = {};
  const warmedCp = new Set();
  let cpBusy = false;

  function cpRow(n, agg, perStream, wall, toks) {
    const maxAgg = Math.max(1, ...Object.values(results).map(r => r.agg), agg);
    return `<div class="carprow">
      <span class="cp-tag">${n} user${n > 1 ? "s" : ""}</span>
      <span class="bar thin" style="align-self:center"><i style="width:${agg / maxAgg * 100}%"></i></span>
      <span class="cp-val"><b>${agg.toFixed(0)}</b> tok/s total · ${perStream.map(p => p.toFixed(0)).join("/")} each</span>
    </div>`;
  }

  async function carpool(n) {
    if (cpBusy) return;
    cpBusy = true;
    const model = root.querySelector("#cp-model").value;
    verdictEl.innerHTML = "";
    rowsEl.insertAdjacentHTML("beforeend",
      `<div class="dim mono" style="font-size:11.5px;padding:4px 0" id="cp-wip">${n} user${n > 1 ? "s" : ""} typing…</div>`);
    const fire = (seed) => post("/api/gen", { model,
      prompt: "Write a long, detailed story about a lighthouse keeper.",
      options: { num_predict: 160, temperature: 0.8, seed } }).catch(e => ({ error: e.message }));
    /* warm up cold models — first-run numbers measure the load, not the model */
    if (!warmedCp.has(model)) {
      await post("/api/gen", { model, prompt: "hi",
        options: { num_predict: 8, temperature: 0 } }).catch(() => null);
      warmedCp.add(model);
    }
    const t0 = performance.now();
    const rs = await Promise.all(Array.from({ length: n }, (_, i) => fire(1000 + i * 77 + Date.now() % 1000)));
    const wall = (performance.now() - t0) / 1000;
    root.querySelector("#cp-wip")?.remove();
    const ok = rs.filter(r => !r.error && r.metrics?.gen_tokens);
    if (!ok.length) {
      verdictEl.innerHTML = `<div class="notice warn">${esc(rs[0]?.error || "failed")}</div>`;
      cpBusy = false; return;
    }
    const toks = ok.reduce((s, r) => s + r.metrics.gen_tokens, 0);
    const agg = toks / wall;
    /* effective per-user speed = tokens / wall. ollama's own tok_per_s
       measures decode only once the sequence is RUNNING — it hides the
       queue wait, which is the whole point of this experiment. */
    const per = ok.map(r => r.metrics.gen_tokens / wall);
    results[n] = { agg, per, wall };
    rowsEl.innerHTML = Object.keys(results).sort().map(k =>
      cpRow(+k, results[k].agg, results[k].per, results[k].wall, 0)).join("");
    if (results[1] && results[4]) {
      const ratio = results[4].agg / results[1].agg;
      verdictEl.innerHTML = `<div class="learn">${ratio > 1.5
        ? `<b class="acc">Carpool confirmed: 4 users cost barely more than 1.</b>
           Aggregate throughput multiplied by ${ratio.toFixed(1)}× because decode
           is bandwidth-bound — the extra tokens free-rode weight reads the GPU
           was doing anyway. This is continuous batching, the trick every
           inference business is built on.`
        : `<b style="color:var(--yellow)">Your server made them queue.</b> 4 users
           aggregated ${ratio.toFixed(1)}× a single user — that's serialization,
           not batching. This ollama is running with
           <span class="w">OLLAMA_NUM_PARALLEL=1</span>: one sequence at a time,
           others wait in line. Real inference servers (and ollama with parallel
           enabled) pack the sequences into shared weight-reads — the carpool
           you're <i>not</i> seeing here is exactly what you're missing.`}</div>`;
      /* ratio ≈ 4 → perfect batching (same total time) · ≈ 1 → serialized queue */
      const cpOutcome = ratio > 2.5 ? 0 : ratio < 1.4 ? 1 : 2;
      cpPred.verdict(cpOutcome, "");
      PROG.mark("scale", "carpool");
      journal("scale", "carpool", { model, ratio: +ratio.toFixed(2),
        predicted: cpPred.picked() });
    } else {
      verdictEl.innerHTML = `<div class="dim" style="font-size:12px">now run the other count — the verdict needs both.</div>`;
    }
    cpBusy = false;
  }
  const cpPred = wirePredict(root, "cp-pred", {
    onFirstPick: () => { root.querySelector("#cp-4").disabled = false; },
    onPick: () => { root.querySelector("#cp-4").disabled = false; }, changeable: true });
  root.querySelector("#cp-1").addEventListener("click", () => carpool(1));
  root.querySelector("#cp-4").addEventListener("click", () => carpool(4));

  /* ================= MoE router sim ================= */
  const msvg = root.querySelector("#moesvg");
  const NEXP = spec?.expert_count || 64;
  const KEXP = spec?.experts_used || 8;
  const GRID = Math.ceil(Math.sqrt(NEXP));
  const TOKS = ["the", "cat", "7", "blue", "runs", "?"];
  let feedTimer = null, feedTok = 0;

  function drawMoe(active = [], tokI = -1) {
    msvg.innerHTML = "";
    /* token chips on the left */
    TOKS.forEach((t, i) => {
      const y = 30 + i * 32;
      const r = el("rect", { x: 12, y: y - 13, width: 52, height: 22, rx: 6,
        class: "nnode" + (i === tokI ? " lit" : "") });
      msvg.appendChild(r);
      const tx = el("text", { x: 38, y: y + 2, "text-anchor": "middle", class: "svg-label" });
      tx.textContent = `"${t}"`; msvg.appendChild(tx);
      if (i === tokI) {
        msvg.appendChild(el("line", { x1: 66, y1: y, x2: 118, y2: 118, class: "wire on" }));
      } else {
        msvg.appendChild(el("line", { x1: 66, y1: y, x2: 118, y2: 118,
          stroke: "var(--line)", "stroke-width": 1, opacity: .35 }));
      }
    });
    /* router */
    msvg.appendChild(el("rect", { x: 118, y: 96, width: 78, height: 44, rx: 8,
      class: "nnode" + (tokI >= 0 ? " lit" : "") }));
    const rt = el("text", { x: 157, y: 115, "text-anchor": "middle", class: "svg-label" });
    rt.textContent = "router"; msvg.appendChild(rt);
    const rt2 = el("text", { x: 157, y: 130, "text-anchor": "middle", class: "svg-cap" });
    rt2.textContent = "tiny net"; msvg.appendChild(rt2);
    /* expert grid */
    /* cell size must fit BOTH axes — 256 experts (16×16) would overflow vertically */
    const availW = 316, availH = 178;
    const cw = Math.min(20, availW / GRID, availH / Math.ceil(NEXP / GRID));
    const gridW = GRID * cw;
    const gx0 = 232 + Math.max(0, (availW - gridW) / 2), gy0 = 18;
    for (let e = 0; e < NEXP; e++) {
      const gx = gx0 + (e % GRID) * cw, gy = gy0 + Math.floor(e / GRID) * cw;
      const on = active.includes(e);
      const r = el("rect", { x: gx, y: gy, width: cw - 2.5, height: cw - 2.5, rx: 3,
        class: "expert-cell",
        fill: on ? "url(#moegrad)" : "var(--bg3)",
        stroke: on ? "var(--accent)" : "var(--line)", "stroke-width": on ? 1.2 : 0.7,
        opacity: on ? 1 : 0.5 });
      if (on) r.setAttribute("data-tip", `expert ${e} — awake for this token`);
      msvg.appendChild(r);
      if (on) msvg.appendChild(el("line", { x1: 198, y1: 118, x2: gx + cw / 2, y2: gy + cw / 2,
        stroke: "var(--accent)", "stroke-width": 0.8, opacity: 0.35 }));
    }
    const defs = el("defs", {});
    const lg = el("linearGradient", { id: "moegrad", x1: 0, y1: 0, x2: 1, y2: 1 });
    lg.appendChild(el("stop", { offset: "0", "stop-color": "#5eead4" }));
    lg.appendChild(el("stop", { offset: "1", "stop-color": "#a78bfa" }));
    defs.appendChild(lg); msvg.appendChild(defs);
    /* captions pinned to the bottom-left — the grid width varies with
       expert count, so anchoring them under the grid clips long text */
    const cap = el("text", { x: 12, y: 228, class: "svg-cap" });
    cap.textContent = `${NEXP} experts — ${KEXP} awake for this token, the rest of the brain sleeps`;
    msvg.appendChild(cap);
    if (spec && moeDefault) {
      const cap2 = el("text", { x: 12, y: 242, class: "svg-cap", fill: "var(--accent)" });
      cap2.textContent = `real numbers from your ${moeDefault} (${fmt.big(spec.params)} total weights)`;
      msvg.appendChild(cap2);
    }
  }
  drawMoe();

  root.querySelector("#moe-feed").addEventListener("click", () => {
    if (feedTimer) { clearInterval(feedTimer); feedTimer = null;
      root.querySelector("#moe-feed").textContent = "▶ feed tokens"; return; }
    root.querySelector("#moe-feed").textContent = "⏸ pause";
    const tick = () => {
      const tokI = feedTok % TOKS.length;
      /* deterministic-ish but varied expert picks per token */
      const act = [];
      let s = (tokI + 1) * 1337 + feedTok * 17;
      while (act.length < KEXP) {
        s = (s * 16807) % 2147483647;
        const e = s % NEXP;
        if (!act.includes(e)) act.push(e);
      }
      drawMoe(act, tokI);
      root.querySelector("#moe-cap").textContent =
        `"${TOKS[tokI]}" → experts ${act.slice(0, 4).join(", ")}${KEXP > 4 ? ", …" : ""}`;
      feedTok++;
      if (feedTok === 1) PROG.mark("scale", "experts");
    };
    tick();
    feedTimer = setInterval(tick, 1100);
  });
  cleanup(() => clearInterval(feedTimer));

  /* ================= MoE vs dense race ================= */
  const mxPred = wirePredict(root, "mx-pred", {
    onFirstPick: () => { const b = root.querySelector("#mx-go"); if (b) b.disabled = false; },
    onPick: () => { const b = root.querySelector("#mx-go"); if (b) b.disabled = false; },
    changeable: true });
  let mxBusy = false;
  root.querySelector("#mx-go")?.addEventListener("click", async () => {
    if (mxBusy) return;
    mxBusy = true;
    const dense = root.querySelector("#mx-dense").value;
    const moeSel = root.querySelector("#mx-moe");
    const moe = moeSel ? moeSel.value : null;
    const out = root.querySelector("#mx-out");
    const racers = moe && moe !== dense ? [dense, moe] : [dense];
    out.innerHTML = `<div class="chat-thinking">racing — big models may need minutes for their first load <i>●</i><i>●</i><i>●</i></div>`;
    const rows = [];
    for (const name of racers) {
      out.innerHTML = `<div class="chat-thinking">measuring ${esc(name)} — loading can take minutes, weights are physically moving <i>●</i><i>●</i><i>●</i></div>`;
      try {
        /* warm-up first: with an empty CUDA kernel cache the first generation
           compiles GPU code (measured: 17 s vs 0.12 s). With a filled one it
           is still about 2× slower. */
        await post("/api/gen", { model: name, prompt: "hi",
          options: { num_predict: 16, temperature: 0 } });
        out.innerHTML = `<div class="chat-thinking">measuring ${esc(name)} — warmed up, now timing <i>●</i><i>●</i><i>●</i></div>`;
        const r = await post("/api/gen", { model: name,
          prompt: "Write a detailed one-paragraph story about a clockmaker.",
          options: { num_predict: 90, temperature: 0.7 } });
        const a = moeInfo[name] || await getArch(name).catch(() => null);
        rows.push({ name, tok_s: r.metrics?.tok_per_s || 0,
          prefill: r.metrics?.prompt_tok_per_s || 0,
          params: a?.params || 0, experts: a?.expert_count || 0,
          used: a?.experts_used || 0, size_gb: QL.models.find(m => m.name === name)?.size_gb || 0 });
      } catch (e) {
        rows.push({ name, error: e.message });
      }
    }
    const mx = Math.max(...rows.filter(r => !r.error).map(r => r.tok_s), 1);
    out.innerHTML = rows.map(r => r.error
      ? `<div class="notice warn">${esc(r.name)}: ${esc(r.error)}</div>`
      : `<div class="carprow">
          <span class="cp-tag" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
            data-tip="${esc(r.name)}">${esc(r.name.length > 22 ? r.name.slice(0, 22) + "…" : r.name)}</span>
          <span class="bar thin" style="align-self:center"><i style="width:${r.tok_s / mx * 100}%"></i></span>
          <span class="cp-val"><b>${r.tok_s.toFixed(1)}</b> tok/s${r.experts
            ? ` · <span style="color:var(--accent2)">${r.experts} experts, ${r.used} awake</span>` : " · dense"}</span>
        </div>
        <div class="dim" style="font-size:11.5px;margin:-2px 0 8px">
          ${r.params ? `${fmt.big(r.params)} total weights` : ""}${r.experts
            ? ` but only ~${r.used}/${r.experts} of the expert brain reads memory per token` : ""}${r.size_gb > vramTotal * 0.85 && vramTotal
            ? ` · <span style="color:var(--yellow)">file (${r.size_gb.toFixed(0)} GB) is close to your total VRAM
               (${vramTotal.toFixed(0)} GiB) — spill to RAM may be dragging the measured speed; that drag IS the lesson</span>` : ""}
        </div>`).join("") +
      (rows.length === 2 && rows.every(r => !r.error) ? `
        <div class="learn" style="margin-top:6px">${rows[1].experts
          ? (rows[1].tok_s >= rows[0].tok_s * 0.5
            ? `Compare honestly: the MoE carries <b>${fmt.big(rows[1].params)}</b> weights —
               ${(rows[1].params / Math.max(1, rows[0].params)).toFixed(1)}× the dense one's —
               yet writes at <b>${rows[1].tok_s.toFixed(1)} tok/s</b> vs ${rows[0].tok_s.toFixed(1)}.
               The trick: decode cost is the bytes read per token, and the MoE reads only
               its awake slice. Total size buys knowledge; active size sets speed.`
            : `<b style="color:var(--yellow)">The trick didn't show on this host.</b>
               The MoE carries ${(rows[1].params / Math.max(1, rows[0].params)).toFixed(1)}×
               the weights but wrote <i>slower</i> (${rows[1].tok_s.toFixed(1)} vs
               ${rows[0].tok_s.toFixed(1)} tok/s). Usual suspects: weights spilled to host
               RAM, a huge context reservation inflating every pass, or expert slices
               straddling two GPUs over PCIe. The lesson survives the inversion: MoE speed
               is a <b>systems</b> property, not just a model property — which is exactly
               why inference engineering is a profession.`)
          + (rows[1].size_gb > vramTotal * 0.85 && vramTotal
            ? `<br><span style="color:var(--yellow)">Caveat: this MoE barely fits your VRAM —
               part of it lives in slow host RAM, so you're also watching the spill penalty
               eat some of the advantage. On bigger VRAM the gap widens in the MoE's favor.</span>` : "")
          : `two dense models — speed tracks size, because every token reads every weight.
             that's exactly the rule MoE exists to break.`}</div>` : "");
    /* prediction verdict: with two finishers, faster decode wins;
       a within-5% photo finish counts as the dead heat */
    if (rows.length === 2 && rows.every(r => !r.error)) {
      const rWin = rows[1].tok_s > rows[0].tok_s * 1.05 ? 1
                 : rows[0].tok_s > rows[1].tok_s * 1.05 ? 0 : 2;
      mxPred.verdict(rWin, "");
    }
    PROG.mark("scale", "experts");
    journal("scale", "race", { rows: rows.map(r => ({ name: r.name, tok_s: r.tok_s || 0 })),
      predicted: mxPred.picked() });
    mxBusy = false;
  });
}
