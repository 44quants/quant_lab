/* Attention — looking back. The real attention numbers of a small model,
   computed in the page (tiny.js), seen like a thermal camera. */
import { QL, esc, labHead, synthesis, PROG, ollamaGuard, journal, toast, deeper,
         predictHTML, wirePredict, reel, cleanup } from "./app.js";
import { realModel, realGuard, closeModel, heat } from "./real.js";

const SENTENCES = [
  ["WALL-E", "The robot found a small plant. The robot"],
  ["Alien", "The alien chased the cat because it was hungry"],
  ["Aliens", "Ripley met Newt. Then Ripley met"],
  ["Star Wars", "May the Force be with"],
];
/* the hunt, always from the last word of the WALL-E sentence */
const HUNT = [
  { id: "echo", name: "the Echo", to: " robot", min: .5, text: "looks at the <b>same word</b>, earlier in the text" },
  { id: "next", name: "the Neighbour", to: -1, min: .6, text: "looks at the word <b>right before</b>" },
  { id: "plant", name: "the Gardener", to: " plant", min: .4, text: "looks at the <b>plant</b>" },
];

export default async function render(root) {
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("attention", "Looking back",
      `“The bat flew out of the cave.” “He swung the bat.” Same word, same row in
       the table, two different things. The model can only tell them apart by
       looking at the <b>other words</b>. That look has a name: attention. It's the
       idea that made today's AI possible, and you can watch it happen.`)}
    <div class="lab-grid">
      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> thermal vision</h3>
        <div class="exp-hint" id="at-src">opening the model file…</div>
        <div class="presets" id="at-pre">${SENTENCES.map(([f, s], i) =>
          `<span class="chip pick${i ? "" : " acc"}" tabindex="0" role="button" data-i="${i}" data-tip="${esc(s)}">${f}</span>`).join("")}</div>
        <div class="ctl-row"><input id="at-in" type="text" style="flex:1;min-width:200px" maxlength="160" value="${esc(SENTENCES[0][1])}" disabled>
          <button id="at-go" class="primary" disabled>scan it</button></div>
        <div id="at-words" class="at-words" aria-live="polite"></div>
        <div id="at-say" class="learn" style="min-height:44px"></div>
        <div id="at-heads" hidden>
          <div class="at-h">all <span id="at-n"></span> heads <span class="dim">— bright = this head stares hard at one word. click one to look through its eyes</span></div>
          <div class="at-grid" id="at-grid"></div>
          <div class="btn-row" style="margin-top:8px"><button class="mini" id="at-all">all heads together</button>
            <button class="mini" id="at-prev">◀ previous head</button><button class="mini" id="at-next">next head ▶</button></div>
        </div>
      </div>

      <div class="card col-5 learn">
        <h2>what a head does</h2>
        <p><b>1. Each word asks a question.</b> "I'm <i>it</i>. Who am I talking
        about?" Every earlier word holds up a sign. The better a sign fits the
        question, the more attention that word gets.</p>
        <p><b>2. The shares always add up to 100%.</b> A head may stare at one word
        or glance at many. Then the asking word collects a bit of meaning from
        each, in those shares. "Bat" soaks up some "cave" and becomes an animal.</p>
        <p><b>3. Many heads look at once.</b> Each one learned its own habit. Some
        copy, some check the word before. Many are hard to explain, and people
        still study them.</p>
        <p class="dim">Many heads stare at the very first word. It's a parking spot:
        the shares must add up to 100% even when a head finds nothing useful.</p>
        ${reel("Predator", 1987, `
          <p>The hunter sees the jungle in <b>heat</b>. Leaves vanish and only what
          matters glows. In the second film it flips through several kinds of
          vision to find people who hide from one of them.</p>
          <p><span class="reel-right">Got right:</span> the scene stays the same.
          Which filter you look through decides what you notice.</p>
          <p><span class="reel-wrong">Got wrong:</span> one mode at a time. A
          model looks through all its heads <b>at once</b>, for every word.</p>`)}
        ${deeper("query, key, value: the real names", `
          <p>The question is called a <b>query</b>, the sign is a <b>key</b>, and
          what gets collected is a <b>value</b>. All three are made from the word's
          own numbers with three grids of weights.</p>
          <div class="math">share = softmax( query · key ⁄ √d )</div>
          <p>Multiply the two lists, add up, and let <b>softmax</b> turn the scores
          into shares of 100%. You'll build softmax with your own hands in
          Generate. The grid above is this formula, worked out by the JavaScript in this
          page (<span class="mono">tiny.js</span>).</p>`)}
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag sim">GAME</span> head hunt</h3>
        <div class="exp-hint">Three heads are hiding in this model. Scan the <b>WALL-E</b>
          sentence, keep the last <b>robot</b> selected, and click through the bright
          squares until you catch all three.</div>
        <div id="at-hunt"></div>
        <h3 style="margin-top:18px"><span class="exp-tag real">REAL</span> can it look ahead?</h3>
        <div class="exp-hint">“The alien chased the cat because <b>it</b> was <b>hungry</b>.”
          Then it's the alien. “…because <b>it</b> was <b>scared</b>.” Then it's the cat.
          You knew that right away. What does the model's “it” look at?</div>
        ${predictHTML("la-pred", "Only the last word changes. What does “it” look at?",
          ["the alien in the first, the cat in the second", "exactly the same words in both", "the last word, to find out"])}
        <div class="btn-row"><button id="la-go" class="primary" disabled>scan both sentences</button></div>
        <div id="la-out" style="margin-top:10px"></div>
      </div>
    </div>
    ${synthesis("attention")}
  </div></div>`;

  const $ = (s) => root.querySelector(s);
  if (!QL.models.length) { $("#at-src").innerHTML = ollamaGuard(); return; }
  let M, A = null, busy = false, gone = false;
  cleanup(() => { gone = true; closeModel(); });
  const caught = new Set();

  function paintHunt() {
    $("#at-hunt").innerHTML = HUNT.map(x => `<div class="hunt${caught.has(x.id) ? " ok" : ""}"><span>${caught.has(x.id) ? "✓" : "○"}</span>
      <div><b>${x.name}</b> ${x.text} <span class="dim">(at least ${x.min * 100}%)</span></div></div>`).join("");
  }
  paintHunt();

  try {
    M = await realModel();
    $("#at-src").innerHTML = `Real numbers from <b>${esc(M.name)}</b>, worked out by this page. Scan a sentence,
      then <b>click a word</b> to see which earlier words it looks at. Hot = lots of attention.`;
  } catch (e) { $("#at-src").innerHTML = realGuard(e); return; }

  async function scan(text, say) {
    const c = await M.chunks(text);
    const w = c.map(x => x.text);
    const r = await M.model.run(c.map(x => x.id), async (l) => {
      say?.(`scanning layer ${l + 1} of ${M.model.L}…`);
      await new Promise(f => setTimeout(f));          // let the page breathe
      return !gone;
    }, false);
    return r && { text, w, attn: r.attn, from: w.length - 1, head: null };
  }
  /* what one word looks at: one head as it is, or all heads averaged.
     The average leaves the parking spot (word 0) out, or it would drown the rest. */
  function shares(S, from, head) {
    if (head) return Array.from(S.attn[head[0]][head[1]][from]);
    const s = new Array(from + 1).fill(0);
    for (const L of S.attn) for (const h of L) h[from].forEach((v, j) => { s[j] += v; });
    if (from) s[0] = 0;
    const t = s.reduce((a, b) => a + b, 0) || 1;
    return s.map(v => v / t);
  }
  const strip = (S, from, sh, click) => S.w.map((w, j) => {
    const v = j <= from ? sh[j] : 0;
    return `<span class="at-w${j === from ? " me" : ""}${j > from ? " later" : ""}" ${click ? `data-j="${j}" tabindex="0" role="button"` : ""} style="${heat(v)}">
      ${esc(w.trim() || "␣")}<i>${j > from ? "not yet" : `${Math.round(v * 100)}%`}</i></span>`;
  }).join("");

  function paint() {
    const sh = shares(A, A.from, A.head), me = A.w[A.from].trim();
    $("#at-words").innerHTML = strip(A, A.from, sh, true);
    let b = 0; sh.forEach((v, j) => { if (v > sh[b]) b = j; });
    const pct = Math.round(sh[b] * 100);
    const at = b === A.from ? "itself" : b === 0 ? `the first word, the parking spot` : `<b>${esc(A.w[b].trim())}</b>`;
    $("#at-say").innerHTML = A.from === 0 ? `<b>${esc(me)}</b> is the first word. It has nothing to look back at.`
      : A.head ? `Layer ${A.head[0] + 1}, head ${A.head[1] + 1}: <b>${esc(me)}</b> spends <b class="acc">${pct}%</b> of its look on ${at}.`
      : `All heads together: <b>${esc(me)}</b> looks most at ${at} (${pct}%). Mixed together it's a blur. Click a bright square below to look through a single head.`;
    root.querySelectorAll("#at-grid i").forEach(c => {
      const row = A.attn[+c.dataset.l][+c.dataset.h][A.from];
      let m = 0; for (let j = 1; j < A.from; j++) m = Math.max(m, row[j]);
      c.style.cssText = heat(m);
      c.classList.toggle("sel", !!A.head && +c.dataset.l === A.head[0] && +c.dataset.h === A.head[1]);
    });
  }
  function pick(l, h) {
    A.head = [l, h]; paint();
    if (A.text !== SENTENCES[0][1] || A.from !== A.w.length - 1) return;
    const row = A.attn[l][h][A.from];
    for (const x of HUNT) {
      const j = x.to === -1 ? A.from - 1 : A.w.indexOf(x.to);
      if (caught.has(x.id) || !(row[j] >= x.min)) continue;
      caught.add(x.id); paintHunt(); toast(`caught ${x.name}: layer ${l + 1}, head ${h + 1}`);
      if (caught.size === HUNT.length) { PROG.mark("attention", "hunted"); journal("attention", "hunt", { caught: caught.size }); }
    }
  }
  async function go() {
    const text = $("#at-in").value.trim();
    if (busy || !text) return;
    busy = true; $("#at-go").disabled = true;
    try {
      const S = await scan(text, t => { $("#at-say").textContent = t; });
      if (gone || !S) return;
      A = S;
      const g = $("#at-grid"), H = A.attn[0].length;
      g.style.gridTemplateRows = `repeat(${H}, 1fr)`;
      g.innerHTML = A.attn.map((L, l) => L.map((_, h) => `<i data-l="${l}" data-h="${h}" data-tip="layer ${l + 1}, head ${h + 1}"></i>`).join("")).join("");
      $("#at-n").textContent = A.attn.length * H;
      $("#at-heads").hidden = false;
      paint();
    } catch (e) { $("#at-say").innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; }
    finally { busy = false; if (!gone) $("#at-go").disabled = false; }
  }
  $("#at-in").disabled = $("#at-go").disabled = false;
  $("#at-go").addEventListener("click", go);
  $("#at-in").addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  $("#at-pre").addEventListener("click", e => {
    const c = e.target.closest(".chip"); if (!c || busy) return;
    root.querySelectorAll("#at-pre .chip").forEach(x => x.classList.toggle("acc", x === c));
    $("#at-in").value = SENTENCES[+c.dataset.i][1]; go();
  });
  const word = (e) => {
    const w = e.target.closest(".at-w"); if (!w) return;
    A.from = +w.dataset.j; paint();
    PROG.mark("attention", "xrayed"); journal("attention", "look", { word: A.w[A.from].trim(), text: A.text.slice(0, 60) });
  };
  $("#at-words").addEventListener("click", word);
  $("#at-words").addEventListener("keydown", e => { if (e.key === "Enter") word(e); });
  $("#at-grid").addEventListener("click", e => { const c = e.target.closest("i"); if (c) pick(+c.dataset.l, +c.dataset.h); });
  $("#at-all").addEventListener("click", () => { A.head = null; paint(); });
  const step = (d) => {
    const H = A.attn[0].length, n = A.attn.length * H, k = A.head ? A.head[0] * H + A.head[1] : d > 0 ? -1 : n;
    const i = (k + d + n) % n; pick(Math.floor(i / H), i % H);
  };
  $("#at-prev").addEventListener("click", () => step(-1));
  $("#at-next").addEventListener("click", () => step(1));

  /* ---------------- can it look ahead? ---------------- */
  const pred = wirePredict(root, "la-pred", { changeable: true, onFirstPick: () => { $("#la-go").disabled = false; } });
  $("#la-go").addEventListener("click", async () => {
    if (busy) return;
    busy = true; $("#la-go").disabled = true;
    const out = $("#la-out"), say = t => { out.innerHTML = `<div class="dim">${t}</div>`; };
    try {
      const two = [];
      for (const end of ["hungry", "scared"]) {
        const S = await scan(`The alien chased the cat because it was ${end}`, say);
        if (gone || !S) return;
        two.push(S);
      }
      const it = two[0].w.indexOf(" it"), cat = two[0].w.indexOf(" cat"), alien = two[0].w.indexOf(" alien");
      let diff = 0; const hard = { cat: 0, alien: 0 };
      two[0].attn.forEach((L, l) => L.forEach((h, k) => {
        h[it].forEach((v, j) => { diff = Math.max(diff, Math.abs(v - two[1].attn[l][k][it][j])); });
        if (h[it][cat] >= .4) hard.cat++;
        if (h[it][alien] >= .4) hard.alien++;
      }));
      out.innerHTML = two.map(S => `<div class="at-words small">${strip(S, it, shares(S, it, null), false)}</div>`).join("")
        + `<div class="learn" style="margin-top:8px"><b class="acc">${diff < 1e-4 ? "Not one number differs" : `The biggest difference is ${(diff * 100).toFixed(1)}%`}.</b>
          “It” is worked out before the ending is read, and the machine has no way to look
          forward. It takes a bet instead: <b>${hard.cat}</b> heads stare hard at the cat and <b>${hard.alien}</b> at
          the alien, in both sentences.
          <br>So who sorts it out? The later words do. “Hungry” and “scared” can both look back at everyone.
          That's why a model always reads your whole question before it writes a word.</div>`;
      pred.verdict(diff < 1e-4 ? 1 : null, "");
      PROG.mark("attention", "noahead");
      journal("attention", "lookahead", { biggest_difference: diff, predicted: pred.picked() });
    } catch (e) { out.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; }
    finally { busy = false; if (!gone) $("#la-go").disabled = false; }
  });
  go();
}
