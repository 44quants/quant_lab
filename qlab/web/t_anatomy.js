/* Tab 5 — Anatomy: inside a real transformer, quantization, KV cache. */
import { QL, esc, h, fmt, labHead, synthesis, modelPick, PROG, getArch, get, deeper,
         ollamaGuard, toast, reel } from "./app.js";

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
        ${deeper("attention, one level down — what the heads actually compute", `
          <p>Each position carries a vector. Attention lets positions <i>look at
          each other</i> — three learned projections give every position three
          roles: a <b>query</b> (what am I looking for?), a <b>key</b> (what do I
          advertise?), a <b>value</b> (what do I hand over if picked?).</p>
          <p>The score of position <i>j</i> for position <i>i</i> is a dot product
          <span class="mono" style="font-size:12px">qᵢ·kⱼ / √d</span> — high when
          what i seeks matches what j advertises. Softmax over those scores gives
          weights summing to 1, and position i receives the weighted sum of the
          <b>values</b>: a soft, differentiable lookup. "Soft" because it's a
          blend, not a choice — which is exactly why gradients can flow through
          it during training.</p>
          <p>Multi-head just means several of these in parallel with different
          projections — one head may track subject→verb, another matching
          brackets, another recency. Then the feed-forward network transforms
          whatever attention gathered, position by position. The whole trick,
          repeated 30-80 times: <b>gather, then transform</b>. Everything the
          model knows lives in the projection weights — the same multiply-add
          arithmetic from the Neuron lesson, arranged very carefully.</p>`)}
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
            stores each in fewer bits — the file shrinks, quality barely moves.
            Your models ship this way already.</div>
          <div class="ctl-row"><label>format</label>
            <select id="qsel">${QUANTS.map((q, i) =>
              `<option value="${i}">${q.k} — ${q.b} B/param</option>`).join("")}</select></div>
          <div class="qbits" id="qbits"></div>
          <div id="qsize"></div>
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
    drawQuant(); PROG.mark("anatomy", "quantized");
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
}
