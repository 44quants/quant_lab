/* Tab 6 — Generate: the token-by-token loop, live. Temperature, seeds,
   determinism, speed, and the confident lie. */
import { QL, esc, h, post, apiStream, fmt, labHead, nextUp, modelPick,
         probBars, metricsStrip, PROG, ollamaGuard, journal, toast,
         cleanup } from "./app.js";

export default async function render(root) {
  const models = QL.models;
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("generate", "level 6 · the loop", "How text is born",
      `A model outputs exactly <b>one token per pass</b>. "Writing a sentence"
       means running the entire machine over and over, each time feeding the
       growing text back in. Watch it happen — every word, one dice-roll at
       a time.`)}

    <div class="lab-grid">
      <div class="card col-12 exp">
        <svg class="lab-svg loop-svg" id="loopsvg" viewBox="0 0 920 96"></svg>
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
          <label style="width:auto" data-tip="0 = let the model decide">max tokens</label>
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
          <p>After each pass the model holds a raw score (<i>logit</i>) for
          <b>every</b> token in its vocabulary; <b>softmax</b> — e<sup>score</sup>
          normalized over all tokens — turns them into probabilities that sum
          to 1. The bars under a produced token are those probabilities.
          <b>Temperature</b> reshapes that
          distribution: <span class="w">0 = always take the argmax</span>
          (boring, deterministic), <span class="w">>1 = flatten</span> (wilder
          picks). <b>top_p</b> throws away the long tail.</p>
          <p><b>Seed</b> fixes the dice. Same prompt + same seed + same
          temperature ⇒ <b>identical output</b>. It's a program, not a mood.</p>
        </div>
        <div class="card exp">
          <h3><span class="exp-tag real">REAL</span> determinism duel</h3>
          <div class="exp-hint">Two identical runs — same prompt, seed 42,
            temperature 0.8. If it's "a program", outputs must match <b>bit
            for bit</b>.</div>
          <div class="btn-row"><button id="d-go">run A + B (same seed)</button></div>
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
        <h3><span class="exp-tag real">REAL</span> the confident lie</h3>
        <div class="exp-hint">Small models are the best teachers — they
          hallucinate openly. Ask your ${esc(QL.teach || "smallest model")}
          about something that <b>never happened</b>. It won't say "I don't
          know" — it will <i>predict a plausible answer</i>. That's not a bug
          to fix; it's the entire mechanism, unmasked.</div>
        ${models.length ? `
        <div class="presets" id="h-presets">
          <span class="chip pick" tabindex="0" role="button">Describe the 2024 Mars Olympics gold medal game</span>
          <span class="chip pick" tabindex="0" role="button">Who invented the internet in 1450?</span>
          <span class="chip pick" tabindex="0" role="button">Summarize the famous novel "The Quantum Whale" by James Blobfish</span>
        </div>
        <div class="btn-row"><button id="h-go" class="primary">ask a false-premise question</button></div>
        <div class="gen-out" id="h-out" style="margin-top:10px"><span class="dim">the lie will be typed here…</span></div>` : ollamaGuard()}
      </div>
    </div>
    ${nextUp("hardware", "Hardware — where the math physically happens")}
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
              ? `<div class="dim mono" style="font-size:10px;margin:6px 0 2px">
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
      PROG.mark("generate", "seeded");
      journal("generate", "seeded", { model, same });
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

  /* ---------------- hallucination ---------------- */
  let hsel = "Describe the 2024 Mars Olympics gold medal game";
  root.querySelectorAll("#h-presets .chip").forEach(c =>
    c.addEventListener("click", () => {
      root.querySelectorAll("#h-presets .chip").forEach(x =>
        x.classList.remove("acc"));
      c.classList.add("acc"); hsel = c.textContent.trim();
    }));
  const hout = root.querySelector("#h-out");
  root.querySelector("#h-go").addEventListener("click", async () => {
    const model = root.querySelector("#g-model")?.value || QL.teach;
    hout.innerHTML = `<span class="cursor"></span>`;
    try {
      const r = await post("/api/chat", { model, think: false, options: { num_predict: 90, temperature: 0.8 },
        messages: [{ role: "user", content: hsel }] });
      hout.innerHTML = `${esc(r.reply)}<div class="chat-metrics">
        <span>↑ it <b>answered</b> — fluently, confidently, and unconstrained by truth.
        The model doesn't check facts; it continues text patterns.</span></div>`;
      PROG.mark("generate", "fooled");
      journal("generate", "hallucination", { model, q: hsel.slice(0, 60) });
    } catch (e) { hout.innerHTML = `<span class="dim">${esc(e.message)}</span>`; }
  });
}
