/* Tab 5 — Anatomy: inside a real transformer, quantization, KV cache. */
import { QL, esc, h, fmt, labHead, synthesis, modelPick, PROG, getArch, get, deeper,
         ollamaGuard, toast, reel, predictHTML, wirePredict, cleanup, probBars, journal, post } from "./app.js";
import { realModel, realGuard, closeModel, heat } from "./real.js";
import { top } from "./tiny.js";

const QUANTS = [
  { k: "FP32", b: 4, note: "full precision — what training uses" },
  { k: "FP16/BF16", b: 2, note: "half precision — the classic runtime format" },
  { k: "Q8_0", b: 1.06, note: "8 bits/weight + tiny overhead — near-lossless" },
  { k: "Q6_K", b: 0.80, note: "6.5 bits — sweet spot for quality/space" },
  { k: "Q4_K_M", b: 0.60, note: "≈4.8 bits — what most local models ship as" },
  { k: "Q2_K", b: 0.35, note: "≈2.8 bits — squished hard, quality suffers" },
];

const KV_B = { f16: 2, q8_0: 1.0625, q4_0: 0.5625 };

/* map a real quantization_level (F16, Q4_K_M, Q8_0...) onto a QUANTS index */
function quantIdx(q) {
  q = (q || "").toUpperCase();
  if (q.startsWith("F32")) return 0;
  if (q.startsWith("F16") || q.startsWith("BF16")) return 1;
  if (q.startsWith("Q8")) return 2;
  if (q.startsWith("Q6")) return 3;
  if (q.startsWith("Q2")) return 5;
  if (q.startsWith("Q")) return 4;   /* Q3/Q4/Q5 → nearest common bucket */
  return -1;
}

export default async function render(root) {
  const models = QL.models;
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("anatomy", "Anatomy of a model",
      `Enough metaphors — here is the actual shape of the file on your disk:
       a lookup table, a stack of identical transformer blocks, and a big
       softmax at the end. These are <b>your model's real numbers</b> — measured, not metaphorical.`)}

    ${models.length ? "" : `<div class="card">${ollamaGuard()}</div>`}

    <div class="lab-grid" id="agrid" ${models.length ? "" : "hidden"}>
      <div class="card col-8 exp">
        <h3><span class="exp-tag real">REAL</span> dissect a model</h3>
        <div class="ctl-row"><label>model</label>${modelPick("a-model")}</div>
        <div class="svg-scroll"><svg class="lab-svg an-svg" id="asvg" viewBox="0 0 640 300"></svg></div>
        <div id="an-detail"></div>
        ${reel("Transformers", 2007, `
          <p>No relation. The movie robots are alien metal with souls; the
          transformer inside your model file is the stack of identical blocks you
          just dissected — gather what matters, transform it, repeat. The name
          comes from a 2017 paper, <i>“Attention Is All You Need”</i>, not from
          Cybertron.</p>
          <p>Though the tagline accidentally fits: <b>robots in disguise</b> —
          nobody expects a file of decimal numbers to write poetry.</p>`)}
      </div>

      <div class="col-4" style="display:flex;flex-direction:column;gap:12px">
        <div class="card learn" id="an-facts"><h2>numbers</h2><p class="dim">pick a model…</p></div>
        <div class="card exp">
          <h3><span class="exp-tag sim">LAB</span> squeeze the numbers</h3>
          <div class="exp-hint">Weights are just decimals. <b>Quantization</b>
            stores each in fewer bits, so the file shrinks. Your models ship
            this way already. What it does to the answers, you'll test on the engine below.</div>
          <div class="ctl-row"><label>format</label>
            <select id="qsel">${QUANTS.map((q, i) =>
              `<option value="${i}">${q.k} — ${q.b} B/param</option>`).join("")}</select></div>
          <div class="qbits" id="qbits"></div>
          <div id="qsize"></div>
        </div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> start the engine</h3>
        <div class="exp-hint" id="en-src">You've seen all the parts: the table, the neurons, attention. Put them together
          and you get a complete language model. This one runs <b>inside this page</b>. No ollama, no GPU, just
          a small file of JavaScript (<span class="mono">tiny.js</span>) doing the sums.</div>
        <div class="ctl-row"><label>text</label><input id="en-in" type="text" maxlength="120" style="flex:1;min-width:200px" value="The capital of France is">
          <button id="en-go" class="primary">run all the layers</button></div>
        <div class="presets" id="en-pre">${["The capital of France is", "Water is made of hydrogen and", "Twinkle twinkle little", "May the Force be with"].map(t =>
          `<span class="chip pick" tabindex="0" role="button">${t}</span>`).join("")}</div>
        <div class="dim" id="en-say" style="font-size:12.5px;min-height:19px"></div>
        <div class="eng" id="en-lay"></div>
        <div id="en-res" style="margin-top:10px"></div>
        <div id="en-sq" hidden>
          <h3 style="margin-top:16px">now squeeze it until it breaks</h3>
          <div class="exp-hint">Every weight here takes 16 bits, so it can have 65,536 different values. Your bigger models ship
            with about 4 bits: only 16 values. That's <b>quantization</b>. Can a brain survive that?</div>
          ${predictHTML("en-pred", "You throw away half of every number in the model (16 bits → 8 bits). Its answer will…",
            ["fall apart", "hardly change", "come out exactly the same, to the last digit"])}
          <div class="presets" id="en-bits">${[8, 5, 4, 3, 2].map(b =>
            `<button class="mini" data-b="${b}" disabled>${b} bits<span class="dim"> · ${2 ** b} values</span></button>`).join("")}</div>
          <div class="cmp" id="en-cmp"></div>
          <div class="learn" id="en-les" style="margin-top:8px"></div>
        </div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag sim">LAB</span> the KV cache — why long chats eat VRAM</h3>
        <div class="exp-hint">Each token already read leaves "notes" (K and V
          vectors) in every layer so the next token can look back. The bill:
          <span class="mono acc">ctx × layers × kv-heads × head-dim × 2 × bytes</span>.</div>
        <div class="ctl-row"><label>context</label>
          <input id="ctx-sl" type="range" min="512" max="131072" step="512" value="8192">
          <span class="val" id="ctx-v">8k</span>
          <label style="width:auto">kv dtype</label>
          <select id="kvt">${Object.keys(KV_B).map(k => `<option>${k}</option>`).join("")}</select>
        </div>
        <div id="kv-out"></div>
      </div>
    </div>
    ${synthesis("anatomy")}
  </div></div>`;

  if (!models.length) return;

  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a) => { const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const svg = root.querySelector("#asvg");
  const detail = root.querySelector("#an-detail");
  const facts = root.querySelector("#an-facts");
  let arch = null, selBlock = -1;

  async function loadArch() {
    const name = root.querySelector("#a-model").value;
    detail.innerHTML = `<div class="chat-thinking">reading ${esc(name)}'s header <i>●</i><i>●</i><i>●</i></div>`;
    try {
      arch = await getArch(name);
      drawAnatomy();
      drawFacts();
      drawKV();
      const qi = quantIdx(arch.quant);
      if (qi >= 0) root.querySelector("#qsel").value = qi;
      drawQuant();
      detail.innerHTML = `<div class="dim" style="font-size:12px;margin-top:8px">
        ↑ click a part of the pipeline to inspect it</div>`;
    } catch (e) {
      detail.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
  }

  function drawFacts() {
    const a = arch;
    facts.innerHTML = `<h2>${esc(a.name)}</h2>
      <div class="learn">
      <p><span class="w">${esc(a.param_label || fmt.big(a.params))}</span> parameters
         · <span class="w">${fmt.num(a.params)}</span> numbers<br>
         <span class="w">${a.layers}</span> stacked blocks ·
         <span class="w">${a.heads}</span> attention heads
         (kv: <span class="w">${a.kv_heads}</span>)<br>
         embedding width <span class="w">${a.emb}</span> ·
         head dim <span class="w">${a.head_dim}</span><br>
         vocabulary <span class="w">${fmt.num(a.vocab)}</span> tokens ·
         native context <span class="w">${fmt.num(a.ctx_native)}</span><br>
         quant <span class="w">${esc(a.quant)}</span> · arch
         <span class="w">${esc(a.arch)}</span></p>
      ${a.expert_count ? `<p><span class="w">${a.expert_count}</span> experts,
        ${a.experts_used} used per token — a Mixture-of-Experts: only a slice of
        the brain answers each token (that's how it's fast for its size).</p>` : ""}
      </div>`;
  }

  function drawAnatomy() {
    const a = arch;
    svg.innerHTML = "";
    const W = 640;
    /* flow: tokens → embed → [blocks ×N] → unembed → probs */
    const blocks = [
      { x: 14,  w: 92, t: "token ids", s: "integers in", k: "ids" },
      { x: 120, w: 96, t: "embedding", s: `${fmt.big(a.vocab)} × ${a.emb}`, k: "emb",
        d: `The token id picks <b>one row</b> out of a ${fmt.num(a.vocab)} × ${a.emb}
          table — so each chunk of text becomes a vector of ${a.emb} numbers.
          Similar tokens sit near each other in this space (it was learned!).` },
      { x: 230, w: 180, t: `× ${a.layers} blocks`, s: "the stack", k: "stack",
        d: `The same block repeated <b>${a.layers} times</b>. Each block: attention
          (tokens exchange notes — "which earlier words matter for me?") then a
          feed-forward net (the actual transformation). This is where
          ~all the weights live.` },
      { x: 424, w: 96, t: "unembed", s: `→ ${fmt.big(a.vocab)} scores`, k: "unemb",
        d: `The final vector is compared against <b>every</b> vocabulary entry —
          producing ${fmt.num(a.vocab)} scores (logits).` },
      { x: 534, w: 92, t: "next token", s: "softmax pick", k: "pick",
        d: `Softmax turns scores into probabilities; sampling picks one
          (temperature controls how brave). One token out — then the whole
          machine runs again for the next. <b>Every single word costs a full
          pass through all ${fmt.num(a.params)} weights.</b>` },
    ];
    for (const [i, b] of blocks.entries()) {
      const g = el("g", { class: "blk" + (selBlock === i ? " sel" : ""), "data-i": i });
      g.appendChild(el("rect", { x: b.x, y: 30, width: b.w, height: 74, rx: 9,
        class: "nnode" + (b.k === "stack" ? " lit" : "") }));
      const t = el("text", { x: b.x + b.w / 2, y: 58, "text-anchor": "middle", class: "svg-label" });
      t.textContent = b.t; g.appendChild(t);
      const s = el("text", { x: b.x + b.w / 2, y: 78, "text-anchor": "middle", class: "svg-cap" });
      s.textContent = b.s; g.appendChild(s);
      if (i < blocks.length - 1) {
        const nx = blocks[i + 1];
        g.appendChild(el("line", { x1: b.x + b.w + 2, y1: 67, x2: nx.x - 4, y2: 67,
          class: "wire" }));
        g.appendChild(el("polygon", { points: `${nx.x - 4},63 ${nx.x - 4},71 ${nx.x + 1},67`,
          fill: "var(--dim)" }));
      }
      g.addEventListener("click", () => { selBlock = i; drawAnatomy(); drawDetail(); });
      svg.appendChild(g);
    }
    /* inside a block — mini diagram */
    const bx = 230, bw = 180;
    const gb = el("g", { class: "blk", "data-i": "detail" });
    gb.appendChild(el("rect", { x: bx, y: 140, width: bw, height: 130, rx: 9,
      class: "nnode" + (selBlock === "detail" ? " lit" : "") }));
    const t1 = el("text", { x: bx + bw / 2, y: 158, "text-anchor": "middle", class: "svg-title" });
    t1.textContent = "inside each block"; gb.appendChild(t1);
    /* attention heads */
    const nh = Math.min(a.heads, 8);
    for (let i = 0; i < nh; i++) {
      const hx = bx + 20 + i * ((bw - 40) / Math.max(1, nh - 1));
      gb.appendChild(el("circle", { cx: hx, cy: 196, r: 9, fill: "var(--accent)",
        opacity: 0.75, class: "blk" }));
      gb.appendChild(el("line", { x1: hx, y1: 206, x2: bx + bw / 2, y2: 224,
        stroke: "var(--line2)", "stroke-width": 1 }));
    }
    const th = el("text", { x: bx + bw / 2, y: 177, "text-anchor": "middle", class: "svg-cap" });
    th.textContent = `${a.heads} attn heads`; gb.appendChild(th);
    gb.appendChild(el("rect", { x: bx + 30, y: 224, width: bw - 60, height: 26, rx: 6,
      fill: "var(--bg3)", stroke: "var(--line2)" }));
    const tf = el("text", { x: bx + bw / 2, y: 241, "text-anchor": "middle", class: "svg-cap" });
    tf.textContent = `feed-forward (≈${fmt.big(a.emb * 4)} wide)`; gb.appendChild(tf);
    gb.addEventListener("click", () => {
      selBlock = "detail"; drawAnatomy();
      detail.innerHTML = `<div class="learn" style="margin-top:10px">
        <b>Attention</b>: every position looks back at earlier tokens
        (<i>earlier only</i> — it may never peek ahead; prediction is
        left-to-right) and asks "who's relevant to me?" —
        <b>${a.heads} heads</b> do this in parallel
        with different tastes${a.kv_heads < a.heads ? ` (only <b>${a.kv_heads}
        KV heads</b> store the notes — grouped-query attention, a VRAM saver)` : ""}.
        <b>Feed-forward</b>: a dense little network (the neurons from the
        previous tabs) that transforms each position's vector.<br>
        Around each part sits a <b>residual connection</b> — the signal also
        flows around the block unchanged, so early layers' work never gets
        washed out over ${a.layers} passes — plus <b>normalization</b>, which
        keeps the numbers in a sane range.</div>`;
      PROG.mark("anatomy", "toured");
    });
    svg.appendChild(gb);
    const zz = el("text", { x: bx + bw / 2, y: 290, "text-anchor": "middle", class: "svg-cap" });
    zz.textContent = `repeated ${a.layers}× — click parts to inspect`;
    svg.appendChild(zz);
  }

  function drawDetail() {
    const i = selBlock;
    if (typeof i !== "number" || !arch) return;
    const texts = [
      `Text in, ids out — see the <b>Tokens</b> tab to watch this happen
       for real.`,
      `The token id picks <b>one row</b> out of a ${fmt.num(arch.vocab)} ×
       ${arch.emb} table — each chunk becomes a point in a
       ${arch.emb}-dimensional space. Positions carry meaning: learned during
       training, just like weights.`,
      `The same block repeated <b>${arch.layers} times</b>. Attention lets
       positions share information; the feed-forward transforms each position.
       ~All ${fmt.num(arch.params)} weights live in these blocks.`,
      `Compares the final vector with every vocabulary row →
       ${fmt.num(arch.vocab)} scores.`,
      `Probability distribution → sample one token → feed it back in —
       a loop you will watch running live in the next tab.`,
    ];
    detail.innerHTML = `<div class="learn" style="margin-top:10px">${texts[i] || ""}</div>`;
    PROG.mark("anatomy", "toured");
  }

  /* ---------------- quant lab ---------------- */
  const qbits = root.querySelector("#qbits");
  const qsize = root.querySelector("#qsize");
  function drawQuant() {
    const qi = +root.querySelector("#qsel").value;
    const q = QUANTS[qi];
    const bits = Math.round(q.b * 8);
    qbits.innerHTML = QUANTS.map((qq, i) => {
      const bb = Math.round(qq.b * 8);
      return `<div class="qb" data-tip="${qq.note}">
        <div class="bx" style="${i === qi ? "border-color:var(--accent);color:var(--accent)" : ""}">
          ${"|".repeat(Math.min(8, bb))}${bb > 8 ? "+" : ""}</div>
        <div class="qcap">${qq.k.split("/")[0]}<br>${bb} bit</div></div>`;
    }).join("");
    const p = arch?.params || 0;
    if (p) {
      const gib = p * q.b / 1024 ** 3;
      const f16 = p * 2 / 1024 ** 3;
      const real = QL.models.find(m => m.name === arch.name);
      qsize.innerHTML = `<div class="learn"><b>${esc(arch.name)}</b> stored as
        <b class="acc">${q.k}</b> ≈ <b class="acc">${gib.toFixed(1)} GiB</b>${qi > 1 ? ` (vs ${f16.toFixed(1)} GiB at FP16 — ${(100 - 100 * gib / f16).toFixed(0)}% smaller)` : ""}.
        <div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, gib / f16 * 100)}%"></i>
        <span class="bar-mark" style="left:100%"></span></div>
        ${real ? `<div class="dim" style="font-size:11.5px;margin-top:4px">
          the real file on your disk: <b class="acc">${fmt.gbS(real.size_gb)}</b>
          (shipped as ${esc(real.quant || arch.quant)})</div>` : ""}
        <div class="dim" style="font-size:11.5px;margin-top:4px">${esc(q.note)}</div></div>`;
    }
  }
  root.querySelector("#qsel").addEventListener("change", () => {
    drawQuant();
  });

  /* ---------------- KV lab ---------------- */
  const kvOut = root.querySelector("#kv-out");
  let gpuTotal = 0;
  try {
    const hw = await get("/api/hw");
    gpuTotal = (hw.gpus || []).reduce((s, g) => s + g.vram_gb, 0);
  } catch (e) {}
  function drawKV() {
    if (!arch) return;
    const ctx = +root.querySelector("#ctx-sl").value;
    const kvB = KV_B[root.querySelector("#kvt").value];
    root.querySelector("#ctx-v").textContent =
      ctx >= 1024 ? (ctx / 1024) + "k" : ctx;
    const gib = ctx * arch.layers * arch.kv_heads * arch.head_dim * 2 * kvB / 1024 ** 3;
    const share = gpuTotal ? Math.min(100, gib / gpuTotal * 100) : 0;
    kvOut.innerHTML = `<div class="learn">
      <b class="acc">${fmt.num(ctx)}</b> tokens of context on <b>${esc(arch.name)}</b>
      → KV cache ≈ <b class="acc">${gib.toFixed(2)} GiB</b>
      ${gpuTotal ? ` = ${share.toFixed(1)}% of your ${gpuTotal.toFixed(0)} GiB VRAM` : ""}
      — <i>before the weights are even counted</i>.
      <div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, share * 3)}%"></i></div>
      <div class="dim" style="font-size:11.5px;margin-top:4px">
        formula: ${fmt.num(ctx)} × ${arch.layers} layers × ${arch.kv_heads} kv-heads
        × ${arch.head_dim} dim × 2 (K+V) × ${kvB} B</div></div>`;
  }
  root.querySelector("#ctx-sl").addEventListener("input", () => {
    drawKV(); PROG.mark("anatomy", "kvd");
  });
  root.querySelector("#kvt").addEventListener("change", () => {
    drawKV(); PROG.mark("anatomy", "kvd");
  });
  root.querySelector("#a-model").addEventListener("change", loadArch);

  await loadArch();
  drawQuant();
  engine(root);
}

/* a whole model, running in the page: watch the guess form, then squeeze it */
function engine(root) {
  const $ = (q) => root.querySelector(q);
  let gone = false, busy = false, base = null, M = null;
  cleanup(() => { gone = true; if (M) M.model.bits = 16; closeModel(); });
  const pred = wirePredict(root, "en-pred", { changeable: true, onFirstPick: () =>
    root.querySelectorAll("#en-bits button").forEach(b => { b.disabled = false; }) });
  const show = (id) => M.vocab[id].trim() || "␣";

  async function run(text, bits) {
    const ids = await M.ids(text), t0 = performance.now();
    if (bits === 16) $("#en-lay").innerHTML = "";
    M.model.bits = bits;
    const r = await M.model.run(ids, async (l, g, mults) => {
      $("#en-say").textContent = `layer ${l + 1} of ${M.model.L}${mults ? ` · ${(mults / 1e9).toFixed(2)} billion multiplications so far` : ""}`;
      if (bits === 16) $("#en-lay").insertAdjacentHTML("beforeend",
        `<div style="${heat(g.p)}" data-tip="after layer ${l + 1} its best guess is “${esc(show(g.id))}”, ${(g.p * 100).toFixed(1)}% sure"><i>layer ${l + 1}</i>${esc(show(g.id))}</div>`);
      await new Promise(f => setTimeout(f));
      return !gone;
    }, bits === 16);
    M.model.bits = 16;
    return r && { ...r, n: ids.length, s: (performance.now() - t0) / 1000, top: top(r.logits, 5) };
  }
  const bars = (t) => probBars(t.map(x => ({ token: M.vocab[x.id], logprob: Math.log(x.p) })));
  const lock = (on) => { busy = on; root.querySelectorAll("#en-go, #en-bits button").forEach(b => {
    b.disabled = on || (b.dataset.b && pred.picked() == null); }); };

  async function first() {
    const text = $("#en-in").value.trim();
    if (busy || !text) return;
    lock(true); base = null; $("#en-res").innerHTML = $("#en-cmp").innerHTML = $("#en-les").innerHTML = "";
    $("#en-say").textContent = "opening the model file…";
    try {
      M = await realModel();
      const r = await run(text, 16);
      if (gone || !r) return;
      base = { text, top: r.top, logits: r.logits };
      $("#en-say").innerHTML = `${r.n} chunks in, ${M.model.L} layers, <b>${(r.mults / 1e9).toFixed(1)} billion</b> multiplications, ${r.s.toFixed(1)} seconds. That's one single guess.`;
      let o = null;
      try { o = (await post("/api/gen", { model: M.name, prompt: text, raw: true, logprobs: 5, options: { num_predict: 1, temperature: 0 } })).logprobs?.[0]?.top_logprobs; } catch (e) {}
      if (gone) return;
      $("#en-res").innerHTML = `<div class="duel"><div class="duel-col"><div class="duel-h">this page</div><div class="duel-b">${bars(r.top)}</div></div>
        <div class="duel-col"><div class="duel-h">${esc(M.name)} in ollama</div><div class="duel-b">${o ? probBars(o) : "ollama didn't answer"}</div></div></div>
        <div class="learn" style="margin-top:8px">Read the squares from layer 1 on. Early layers guess nonsense, and the answer only forms near the end.
          <b class="acc">Two different programs, one file, nearly the same numbers.</b> So the program isn't the magic part. There's no magic part.</div>`;
      $("#en-sq").hidden = false;
      PROG.mark("anatomy", "ran");
      journal("anatomy", "engine", { text: text.slice(0, 60), answer: show(r.top[0].id), seconds: +r.s.toFixed(1) });
    } catch (e) { $("#en-say").innerHTML = realGuard(e); }
    finally { lock(false); }
  }
  async function squeeze(bits) {
    if (busy || !base) return;
    lock(true);
    try {
      const r = await run(base.text, bits);
      if (gone || !r) return;
      $("#en-say").textContent = "";
      $("#en-cmp").querySelector(`[data-b="${bits}"]`)?.remove();
      const card = `<div class="card" data-b="${bits}"><div class="cmp-h">${bits} bits · the file would be ${Math.round(100 * (bits + .5) / 16)}% of its size</div>${bars(r.top)}</div>`;
      const after = [...$("#en-cmp").children].find(c => +c.dataset.b < bits);
      after ? after.insertAdjacentHTML("beforebegin", card) : $("#en-cmp").insertAdjacentHTML("beforeend", card);
      /* how much probability moved, over the words either version cares about */
      const was = new Map(top(base.logits, 50).map(x => [x.id, x.p])), now = new Map(top(r.logits, 50).map(x => [x.id, x.p]));
      let moved = 0; for (const id of new Set([...was.keys(), ...now.keys()])) moved += Math.abs((was.get(id) || 0) - (now.get(id) || 0)) / 2;
      $("#en-les").innerHTML = moved < .15 ? `Only <b>${(moved * 100).toFixed(0)}%</b> of the probability moved. One weight is a tiny vote among millions, so rounding it off hardly matters.`
        : moved < .6 ? `<b>${(moved * 100).toFixed(0)}%</b> of the probability moved. It still talks, but it's getting shaky. Bigger models stand this much better, because they have more votes.`
        : `<b>${(moved * 100).toFixed(0)}%</b> of the probability moved. The brain is gone. The file is still full of numbers and the program still runs. What the model knew was in the <b>exact</b> numbers.`;
      if (bits === 8) pred.verdict(moved < 1e-4 ? 2 : moved < .15 ? 1 : 0, "");
      PROG.mark("anatomy", "quantized");
      journal("anatomy", "squeeze", { bits, answer: show(r.top[0].id), moved_pct: +(moved * 100).toFixed(1), predicted: pred.picked() });
    } catch (e) { $("#en-say").innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; }
    finally { lock(false); }
  }
  $("#en-go").addEventListener("click", first);
  $("#en-in").addEventListener("keydown", e => { if (e.key === "Enter") first(); });
  $("#en-pre").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c && !busy) { $("#en-in").value = c.textContent; first(); } });
  $("#en-bits").addEventListener("click", e => { const b = e.target.closest("button"); if (b) squeeze(+b.dataset.b); });
}
