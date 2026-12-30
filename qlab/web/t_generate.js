/* Tab 6 — Generate: the token-by-token loop, live. Temperature, seeds,
   determinism, speed, and forking the timeline. */
import { QL, esc, h, post, apiStream, fmt, labHead, synthesis, modelPick,
         probBars, metricsStrip, PROG, ollamaGuard, journal, toast,
         cleanup, deeper, predictHTML, wirePredict, reel } from "./app.js";

export default async function render(root) {
  const models = QL.models;
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("generate", "How text is born",
      `A model outputs exactly <b>one token per pass</b>. "Writing a sentence"
       means running the entire machine over and over, each time feeding the
       growing text back in. Watch it happen — every word, one dice-roll at
       a time.`)}

    <div class="lab-grid">
      <div class="card col-12 exp">
        <div class="svg-scroll"><svg class="lab-svg loop-svg" id="loopsvg" viewBox="0 0 920 96"></svg></div>
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> the loop, live</h3>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("g-model")}</div>
        <div class="ctl-row"><label>prompt</label>
          <input id="g-prompt" type="text" style="flex:1" value="Explain gravity to a 10 year old:"></div>
        <div class="ctl-row"><label>temperature</label>
          <input id="g-temp" type="range" min="0" max="2" step="0.05" value="0.7">
          <span class="val" id="g-temp-v">0.7</span>
          <label style="width:auto">top_p</label>
          <input id="g-topp" type="range" min="0.05" max="1" step="0.05" value="0.9" style="width:90px">
          <span class="val" id="g-topp-v" style="width:44px">0.9</span></div>
        <div class="ctl-row"><label>seed</label>
          <input id="g-seed" type="number" value="42" style="width:80px">
          <label style="width:auto" data-tip="stop after this many, even mid-sentence">max tokens</label>
          <input id="g-max" type="number" value="80" style="width:80px">
        </div>
        <div class="btn-row">
          <button id="g-go" class="primary">▶ run the loop</button>
          <button id="g-stop" disabled>■ stop</button>
        </div>
        <div class="gen-out" id="g-out" style="margin-top:12px"><span class="dim">output appears here, one token at a time — click a token to see the dice it rolled</span></div>
        <div id="g-bars"></div>
        <div class="chat-metrics" id="g-met"></div>` : ollamaGuard()}
      </div>

      <div class="col-5" style="display:flex;flex-direction:column;gap:12px">
        <div class="card learn">
          <h2>reading the dice</h2>
          <p>After each pass the model holds a raw score (a <i>logit</i>) for
          <b>every</b> token in its vocabulary — how much it "wants" each one.
          Then a rule called <b>softmax</b> turns scores into chances: bigger
          score, much bigger chance — and all the chances together make
          exactly 100%. The bars under a produced token are those chances.
          <b>Temperature</b> bends the rule: <span class="w">cold = the top
          score wins everything</span> (boring, predictable),
          <span class="w">hot = chances flatten out</span> (even silly tokens
          get lucky). <b>top_p</b> crosses out the long tail before rolling.
          Don't take any of this on faith — build the rule with your hands
          in the dice factory below.</p>
          <p><b>Seed</b> fixes the dice. Same prompt + same seed + same
          temperature ⇒ <b>identical output</b>. It's a program, not a mood.</p>
          ${reel("Star Wars", 1977, `
            <p>C-3PO — <i>"fluent in over six million forms of communication"</i> —
            is accidentally the best mental model of an LLM in all of cinema: a
            protocol droid. Fluency is his entire job; truth isn't in the spec.
            He translates perfectly, complains constantly — and he would
            absolutely tell you a strawberry has two r's, with total confidence.</p>
            <p><span class="reel-right">What the movie never imagined:</span> the
            golden fluent talker became real — and it rolls dice for every
            single word it says.</p>`)}
        </div>
        <div class="card exp">
          <h3><span class="exp-tag sim">TOY</span> the dice factory — build softmax with your hands</h3>
          <div class="exp-hint">The model just read: <i>"the pet I want is a…"</i>
            and these are its raw scores for what comes next. <b>Drag the scores,
            bend the temperature, then roll the dice</b> — the machine underneath
            every answer you've ever seen is exactly this simple.</div>
          <div id="smx-rows" style="margin-top:8px"></div>
          <div class="ctl-row" style="margin-top:6px"><label>temperature</label>
            <input id="smx-t" type="range" min="0.2" max="2" step="0.05" value="1">
            <span class="val" id="smx-tv">1.0</span></div>
          <div id="smx-note" class="dim" style="font-size:12px;min-height:15px;margin:2px 0 6px"></div>
          <div class="btn-row">
            <button id="smx-roll" class="primary">🎲 roll the dice</button>
            <button id="smx-roll100">roll 100 times</button>
          </div>
          <div id="smx-hist" style="margin-top:8px"></div>
          ${deeper("the one formula — for when you want it", `
            <p>Each token's chance is its score, exponentiated, divided by the
            total of all exponentiated scores:</p>
            <div class="math">p(token) = e<sup>score ÷ T</sup> ⁄ Σ e<sup>all scores ÷ T</sup></div>
            <p>Why e? Because e<sup>x</sup> makes every score positive and makes
            <i>gaps</i> count multiplicatively: a score 2 higher isn't "2 better" —
            it's <b>e² ≈ 7.4× as likely</b>. Temperature T divides the scores first:
            small T stretches gaps (winner takes all), large T erases them.
            That's the entire formula — everything else in generation is bookkeeping.</p>`)}
        </div>
        <div class="card exp">
          <h3><span class="exp-tag real">REAL</span> determinism duel</h3>
          <div class="exp-hint">Two identical runs — same prompt, seed 42,
            temperature 0.8. If it's "a program", outputs must match <b>bit
            for bit</b>.</div>
          ${predictHTML("d-pred",
            "same prompt, same seed, same machine — run twice. The texts will be…",
            ["identical — it's a program, not a mood",
             "different — there's real randomness inside",
             "identical words, but random timing"])}
          <div class="btn-row"><button id="d-go" disabled>run A + B (same seed)</button></div>
          <div id="d-res" style="margin-top:8px"></div>
        </div>
        <div class="card exp">
          <h3><span class="exp-tag real">REAL</span> temperature ladder</h3>
          <div class="exp-hint">One prompt, three temperatures, different seeds.
            Watch the same machine go from robot to poet to chaos.</div>
          <div class="btn-row"><button id="t-go">cook 0 / 0.8 / 1.6</button></div>
          <div class="cmp" id="t-res" style="margin-top:8px"></div>
        </div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> fork the timeline</h3>
        <div class="exp-hint">Old Biff takes one sports almanac to 1955, and all of Hill Valley turns out
          different. Text works like that. Every word is built on all the words before it, so
          <b>change one</b> and everything after it changes. The dice are switched off here
          (temperature 0): whatever happens is your doing.</div>
        ${models.length ? `
        <div class="ctl-row"><label>story</label><input id="f-in" type="text" style="flex:1;min-width:200px" value="The old robot opened the door and saw">
          <button id="f-go" class="primary">write timeline A</button></div>
        <div id="f-a" class="gen-out" style="margin-top:10px"><span class="dim">the first timeline appears here</span></div>
        <div id="f-alt"></div>
        <div id="f-b"></div>` : ollamaGuard()}
      </div>
    </div>
    ${synthesis("generate")}
  </div></div>`;

  /* ---------------- loop diagram ---------------- */
  const lsvg = root.querySelector("#loopsvg");
  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a) => { const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const steps = [
    { x: 10,  w: 150, t: "context", s: "text so far → ids" },
    { x: 200, w: 150, t: "model", s: "all layers, once" },
    { x: 390, w: 160, t: "probabilities", s: "score every token" },
    { x: 590, w: 140, t: "sample", s: "temp + top_p + dice" },
    { x: 770, w: 140, t: "append", s: "token → context ↺" },
  ];
  const stepEls = [];
  steps.forEach((s, i) => {
    const g = el("g", { class: "loop-step", "data-i": i });
    g.appendChild(el("rect", { x: s.x, y: 14, width: s.w, height: 50, rx: 9, class: "nnode" }));
    const t = el("text", { x: s.x + s.w / 2, y: 36, "text-anchor": "middle", class: "svg-label" });
    t.textContent = s.t; g.appendChild(t);
    const c = el("text", { x: s.x + s.w / 2, y: 53, "text-anchor": "middle", class: "svg-cap" });
    c.textContent = s.s; g.appendChild(c);
    if (i < steps.length - 1) {
      const n = steps[i + 1];
      g.appendChild(el("line", { x1: s.x + s.w + 2, y1: 39, x2: n.x - 4, y2: 39, class: "wire" }));
      g.appendChild(el("polygon", { points: `${n.x - 4},35 ${n.x - 4},43 ${n.x + 1},39`, fill: "var(--dim)" }));
    }
    lsvg.appendChild(g);
    stepEls.push(g);
  });
  /* feedback arc from append back to context */
  lsvg.appendChild(el("path", { d: "M 840 66 C 840 80, 460 78, 90 78 L 90 66",
    fill: "none", stroke: "var(--accent2)", "stroke-width": 1.4, "stroke-dasharray": "4 4" }));
  const fb = el("text", { x: 465, y: 92, "text-anchor": "middle", class: "svg-cap" });
  fb.textContent = "repeat until done_reason — this whole loop ran for every word you ever got from a chatbot";
  fb.setAttribute("fill", "var(--accent2)");
  lsvg.appendChild(fb);
  let hot = -1;
  function pulse() {
    hot = (hot + 1) % stepEls.length;
    stepEls.forEach((g, i) => g.classList.toggle("hot", i === hot));
  }
  function stopPulse() { stepEls.forEach(g => g.classList.remove("hot")); hot = -1; }

  /* ---------------- softmax playground (pure math — works with zero models) ---------------- */
  const SMX_TOKS = [
    { t: " cat", s: 2.8 }, { t: " dog", s: 2.2 },
    { t: " fish", s: 0.4 }, { t: " rock", s: -1.2 },
  ];
  const smxRows = root.querySelector("#smx-rows");
  const smxHist = root.querySelector("#smx-hist");
  const counts = SMX_TOKS.map(() => 0);
  let totalRolls = 0;

  function smxProbs() {
    const T = +root.querySelector("#smx-t").value;
    const exps = SMX_TOKS.map(x => Math.exp(x.s / T));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map(e => e / sum);
  }
  function smxPaint() {
    const T = +root.querySelector("#smx-t").value;
    root.querySelector("#smx-tv").textContent = T.toFixed(2).replace(/0$/, "");
    const ps = smxProbs();
    smxRows.innerHTML = SMX_TOKS.map((x, i) => `
      <div class="smx-row">
        <span class="smx-tok mono">${esc(x.t)}</span>
        <input type="range" min="-4" max="4" step="0.1" value="${x.s}" data-i="${i}" class="smx-sl">
        <span class="smx-score mono">${x.s.toFixed(1)}</span>
        <span class="smx-barwrap"><i class="smx-bar" style="width:${(ps[i] * 100).toFixed(1)}%"></i></span>
        <span class="smx-pct mono">${(ps[i] * 100).toFixed(1)}%</span>
      </div>`).join("");
    smxRows.querySelectorAll(".smx-sl").forEach(sl =>
      sl.addEventListener("input", () => {
        SMX_TOKS[+sl.dataset.i].s = +sl.value;
        smxPaint();
      }));
    const top = ps.indexOf(Math.max(...ps));
    const note = root.querySelector("#smx-note");
    if (T <= 0.35) note.innerHTML = `cold dice — <b class="acc">"${esc(SMX_TOKS[top].t.trim())}" wins
      ${(ps[top] * 100).toFixed(0)}%</b> of everything. temperature 0 is this, frozen solid: same answer every time.`;
    else if (T >= 1.55) note.innerHTML = `hot dice — even <b>"rock"</b> has a real chance now.
      this is why high temperature rambles: the tail gets lucky.`;
    else note.innerHTML = `gaps rule: a score 1.0 higher is about <b>${Math.exp(1 / T).toFixed(1)}× as likely</b>
      — try dragging "fish" above "dog" and watch the bars swap.`;
    /* histogram */
    if (totalRolls) {
      smxHist.innerHTML = `<div class="dim mono" style="font-size:11.5px;margin-bottom:3px">
          ${totalRolls} rolls — the bars above are the law, the counts below are what luck actually did:</div>` +
        SMX_TOKS.map((x, i) => `
        <div class="smx-row" style="opacity:.85">
          <span class="smx-tok mono">${esc(x.t)}</span><span style="width:0"></span><span></span>
          <span class="smx-barwrap"><i class="smx-bar hist" style="width:${(counts[i] / totalRolls * 100).toFixed(1)}%"></i></span>
          <span class="smx-pct mono">${counts[i]}×</span>
        </div>`).join("");
    } else smxHist.innerHTML = "";
  }
  function smxRollOnce() {
    const ps = smxProbs();
    let r = Math.random(), i = 0;
    for (; i < ps.length - 1; i++) { r -= ps[i]; if (r <= 0) break; }
    counts[i]++; totalRolls++;
    return i;
  }
  root.querySelector("#smx-roll").addEventListener("click", () => {
    const i = smxRollOnce(); smxPaint();
    const rows = smxHist.querySelectorAll(".smx-row");
    if (rows[i]) { rows[i].style.opacity = "1"; rows[i].style.transition = "none"; }
  });
  root.querySelector("#smx-roll100").addEventListener("click", () => {
    for (let k = 0; k < 100; k++) smxRollOnce();
    smxPaint();
  });
  root.querySelector("#smx-t").addEventListener("input", smxPaint);
  smxPaint();

  if (!models.length) return;

  /* ---------------- live generation ---------------- */
  const out = root.querySelector("#g-out");
  const bars = root.querySelector("#g-bars");
  const met = root.querySelector("#g-met");
  const goBtn = root.querySelector("#g-go");
  const stopBtn = root.querySelector("#g-stop");
  let aborter = null, streaming = false, tokCount = 0, t0 = 0;

  root.querySelector("#g-temp").addEventListener("input", e =>
    root.querySelector("#g-temp-v").textContent = e.target.value);
  root.querySelector("#g-topp").addEventListener("input", e =>
    root.querySelector("#g-topp-v").textContent = e.target.value);

  const tokInfos = [];

  async function run() {
    if (streaming) return;
    const model = root.querySelector("#g-model").value;
    const prompt = root.querySelector("#g-prompt").value.trim();
    if (!prompt) { toast("type a prompt first", "warn"); return; }
    streaming = true;
    goBtn.disabled = true; stopBtn.disabled = false;
    out.innerHTML = `<span class="cursor"></span>`;
    bars.innerHTML = ""; met.innerHTML = "";
    tokInfos.length = 0; tokCount = 0; t0 = performance.now();
    const seedV = Math.trunc(+root.querySelector("#g-seed").value);
    const body = {
      model, prompt, logprobs: 6,
      options: {
        temperature: +root.querySelector("#g-temp").value,
        top_p: +root.querySelector("#g-topp").value,
        seed: Number.isFinite(seedV)
          ? Math.max(-2147483648, Math.min(2147483647, seedV)) : 0,
        num_predict: Math.min(2048, Math.max(1, +root.querySelector("#g-max").value || 80)),
      },
    };
    aborter = new AbortController();
    try {
      await apiStream("/api/gen/stream", body, (ev) => {
        if (ev.error) { toast(ev.error, "err"); return; }
        if (ev.response) {
          const i = tokCount++;
          const cur = out.querySelector(".cursor");
          const span = h(`<span class="gtok" data-i="${i}">${esc(ev.response)}</span>`);
          out.insertBefore(span, cur);
          const lp = ev.logprobs && ev.logprobs[0];
          tokInfos.push(lp || null);
          if (tokCount % 2 === 0) pulse();
          span.addEventListener("click", () => {
            out.querySelectorAll(".gtok").forEach(t => t.classList.toggle("sel", t === span));
            const info = tokInfos[i];
            bars.innerHTML = info && info.top_logprobs
              ? `<div class="dim mono" style="font-size:11.5px;margin:6px 0 2px">
                   token ${i + 1} — the dice had these faces:</div>` + probBars(info.top_logprobs)
              : "";
          });
          out.scrollTop = out.scrollHeight;
          met.innerHTML = `<span><b>${tokCount}</b> tokens</span>
            <span class="good"><b>${(tokCount / ((performance.now() - t0) / 1000)).toFixed(1)}</b> tok/s live</span>`;
        }
        if (ev.done) {
          PROG.mark("generate", "streamed");
          const m = { prompt_tokens: ev.prompt_eval_count, gen_tokens: ev.eval_count,
            tok_per_s: ev.eval_count && ev.eval_duration ?
              +(ev.eval_count / (ev.eval_duration / 1e9)).toFixed(1) : null,
            load_s: (ev.load_duration || 0) / 1e9, done_reason: ev.done_reason };
          met.innerHTML = metricsStrip(m) + `<span>click any token ↑</span>`;
          journal("generate", "stream", { model, toks: tokCount,
            temp: body.options.temperature });
        }
      }, aborter.signal);
    } catch (e) {
      if (e.name !== "AbortError") toast(e.message, "err");
    }
    out.querySelector(".cursor")?.remove();
    streaming = false;
    goBtn.disabled = false; stopBtn.disabled = true;
    stopPulse();
  }
  goBtn.addEventListener("click", run);
  root.querySelector("#g-prompt").addEventListener("keydown",
    e => { if (e.key === "Enter") run(); });
  stopBtn.addEventListener("click", () => aborter?.abort());
  cleanup(() => aborter?.abort());

  /* ---------------- determinism duel ---------------- */
  const dres = root.querySelector("#d-res");
  const dPred = wirePredict(root, "d-pred", {
    onFirstPick: () => { root.querySelector("#d-go").disabled = false; },
    onPick: () => { root.querySelector("#d-go").disabled = false; }, changeable: true });
  root.querySelector("#d-go").addEventListener("click", async () => {
    const model = root.querySelector("#g-model")?.value || QL.teach;
    const prompt = "Write one sentence about the moon.";
    dres.innerHTML = `<div class="chat-thinking">two identical runs <i>●</i><i>●</i><i>●</i></div>`;
    try {
      const opts = { num_predict: 30, temperature: 0.8, seed: 42 };
      const [a, b] = await Promise.all([
        post("/api/gen", { model, prompt, options: opts }),
        post("/api/gen", { model, prompt, options: opts }),
      ]);
      const same = a.response === b.response;
      dres.innerHTML = `<div class="cmp">
        <div class="card"><div class="cmp-h">run A</div><div class="cmp-b">${esc(a.response)}</div></div>
        <div class="card"><div class="cmp-h">run B</div><div class="cmp-b">${esc(b.response)}</div></div></div>
        <div class="learn" style="margin-top:8px">${same
          ? `<b class="acc">identical.</b> Same weights + same seed = same dice = same text.
             A "creative" model is a program replayable to the letter.`
          : `<b class="dim">outputs differed</b> — unusual; sampling uses GPU
             parallelism which can introduce tiny nondeterminism even with a
             fixed seed.`}</div>`;
      dPred.verdict(same ? 0 : 1,
        same ? "" : `<span class="dim">(GPU parallelism can genuinely introduce
          tiny nondeterminism — so if they differed, option two earned its point.)</span>`);
      PROG.mark("generate", "seeded");
      journal("generate", "seeded", { model, same, predicted: dPred.picked() });
    } catch (e) { dres.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; }
  });

  /* ---------------- temperature ladder ---------------- */
  const tres = root.querySelector("#t-res");
  root.querySelector("#t-go").addEventListener("click", async () => {
    const model = root.querySelector("#g-model")?.value || QL.teach;
    const prompt = "Describe a forest in one vivid sentence.";
    tres.innerHTML = `<div class="chat-thinking">three cooks, three heats <i>●</i><i>●</i><i>●</i></div>`;
    try {
      const runs = [];
      for (const temp of [0, 0.8, 1.6]) {
        runs.push(await post("/api/gen", { model, prompt,
          options: { num_predict: 26, temperature: temp, seed: 7 } }));
      }
      tres.innerHTML = runs.map((r, i) => `
        <div class="card"><div class="cmp-h">temp = ${[0, 0.8, 1.6][i]}</div>
        <div class="cmp-b">${esc(r.response)}</div></div>`).join("");
      PROG.mark("generate", "cooked");
      journal("generate", "temps", { model });
    } catch (e) { tres.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; }
  });

  /* ---------------- fork the timeline ---------------- */
  const fIn = root.querySelector("#f-in"), fA = root.querySelector("#f-a"), fAlt = root.querySelector("#f-alt"),
    fB = root.querySelector("#f-b"), fGo = root.querySelector("#f-go");
  const write = async (text) => (await post("/api/gen", { model: root.querySelector("#g-model").value, prompt: text, raw: true,
    logprobs: 6, options: { num_predict: 28, temperature: 0 } })).logprobs || [];
  let story = "", A = [], fBusy = false;
  async function fork(fn) {
    if (fBusy) return;
    fBusy = true; fGo.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, "err"); }
    fBusy = false; fGo.disabled = false;
  }
  fGo.addEventListener("click", () => fork(async () => {
    const text = fIn.value.trim(); if (!text) return;
    fA.innerHTML = `<span class="cursor"></span>`; fAlt.innerHTML = fB.innerHTML = "";
    A = await write(text); story = text;
    fA.innerHTML = `<span class="dim">${esc(story)}</span>` + (A.map((x, i) => `<span class="gtok" data-i="${i}">${esc(x.token)}</span>`).join("")
      || ` <span class="dim">(it had nothing to add. try another opening)</span>`);
    fAlt.innerHTML = `<div class="dim" style="margin-top:6px">click the word where history should change</div>`;
  }));
  fA.addEventListener("click", (e) => {
    const t = e.target.closest(".gtok"); if (!t || fBusy) return;
    const i = +t.dataset.i;
    fA.querySelectorAll(".gtok").forEach(x => x.classList.toggle("sel", x === t));
    const alts = (A[i].top_logprobs || []).filter(o => o.token !== A[i].token && o.token.trim());
    fAlt.innerHTML = `<div class="presets"><span class="dim" style="align-self:center">instead of “${esc(A[i].token.trim())}” it almost wrote:</span>${alts.map((o, k) =>
      `<span class="chip pick" tabindex="0" role="button" data-k="${k}">${esc(o.token.trim())} · ${(Math.exp(o.logprob) * 100).toFixed(1)}%</span>`).join("")}</div>`;
    fAlt.querySelectorAll(".chip").forEach(c => c.addEventListener("click", () => fork(async () => {
      const alt = alts[+c.dataset.k].token, kept = A.slice(0, i).map(x => x.token).join("");
      fB.innerHTML = `<div class="chat-thinking">history is changing <i>●</i><i>●</i><i>●</i></div>`;
      const B = await write(story + kept + alt), rest = B.map(x => x.token).join("");
      const same = A.slice(i + 1).map(x => x.token).join("").slice(0, 60) === rest.slice(0, 60);
      fB.innerHTML = `<div class="gen-out"><span class="dim">${esc(story + kept)}</span><b class="acc">${esc(alt)}</b>${esc(rest)}</div>
        <div class="learn" style="margin-top:8px">${same ? "This time history healed itself: the new word led back to the same story. Fork somewhere else."
          : "One word, and it's a different story. The model never had a plan to return to. It only ever continues the text in front of it."}
          That's also why the <b>first words</b> you give a model matter so much.</div>`;
      PROG.mark("generate", "forked");
      journal("generate", "fork", { from: A[i].token.trim(), to: alt.trim(), healed: same });
    })));
  });
}
