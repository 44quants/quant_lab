/* Tab 1 — Start: "AI, unmagicked". What a model is + first local chat. */
import { QL, esc, h, post, fmt, labHead, nextUp, modelPick, metricsStrip,
         PROG, ollamaGuard, journal, toast, getArch } from "./app.js";

const CELLS = 80;   // cells in the "file of numbers" strip

function fileViz(models) {
  return `<div class="learn" style="margin-bottom:8px">
      Every model on your disk is literally <b>one file of decimal numbers</b>
      called <b>weights</b>. Pick one — each lit cell is a slice of the numbers
      inside:
    </div>
    <div id="mrows">${models.slice(0, 8).map((m, i) => `
      <div class="mrow${m.loaded ? " loaded" : ""}" data-i="${i}">
        <span class="mdot" data-tip="${m.loaded ? "resident in VRAM right now" : "on disk, asleep"}"></span>
        <span class="mname">${esc(m.name)}</span>
        <span class="mmeta">
          <span class="chip">${fmt.gbS(m.size_gb)}</span>
          <span class="chip">${esc(m.param_size || "?")}</span>
          <span class="chip acc">${esc(m.quant || "?")}</span>
        </span>
      </div>`).join("")}</div>
    ${models.length > 8 ? `<div class="dim" style="font-size:10.5px;margin-top:6px">
      +${models.length - 8} more — full list on the <a class="inline" href="#/hardware">Hardware</a> tab</div>` : ""}
    <div class="cellgrid" id="cells">${"<i></i>".repeat(CELLS)}</div>
    <div class="dim mono" id="cell-cap" style="font-size:10.5px">pick a model ↑</div>`;
}

export default async function render(root) {
  const models = QL.models;
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("start", "level 0 · you just installed ollama", "AI, unmagicked",
      `AI isn't a mind and it isn't magic — it's a <b>computer program</b> plus a
       very large <b>file of numbers</b>. ChatGPT is that too; it just runs in
       someone's datacenter. Yours runs <i>here</i>. Eleven levels, left to
       right — eight unmagic the basics, three go deeper than most engineers
       ever look. Let's prove it.`)}

    <div class="lab-grid">
      <div class="card col-7 learn">
        <h2>the thing nobody tells you</h2>
        <p>An LLM ("large language model") is two things and only two things:</p>
        <ul>
          <li><b>a file</b> — billions of decimal numbers ("weights"), shaped by
              training on text, <span class="w">grown, not written</span>;</li>
          <li><b>a program</b> — plain math (multiply, add, repeat) that reads
              those numbers. On your machine that program is <b>ollama</b>.</li>
        </ul>
        <div class="big-q">No network needed. No "cloud brain". No consciousness.
          When you chat with a local model, the GPU in front of you is doing
          arithmetic — nothing else.</div>
        <p>By the end of this lab you'll have <b>loaded</b> these files,
        <b>measured</b> them eating VRAM, <b>watched</b> them guess the next
        word, and <b>grown</b> a tiny neural network yourself.</p>
      </div>

      <div class="card col-5 exp">
        <h3><span class="exp-tag real">REAL</span> open the box</h3>
        ${models.length ? fileViz(models) : ollamaGuard()}
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag real">REAL</span> your first local conversation</h3>
        <div class="exp-hint">This talks to <b>your</b> machine only — pull the
          network cable and it still works (don't actually, the page itself is local too).</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("chat-model")}</div>
        <div class="chat-box">
          <div class="chat-log" id="chat-log">
            <div class="chat-msg bot"><div class="who">${esc(QL.teach || "model")} · local</div>
            Try one of the prompts below — or ask anything. I'm small, so expect charm, not genius.</div>
          </div>
          <div class="presets" id="presets">
            <span class="chip pick" tabindex="0" role="button">Explain what you are in one sentence</span>
            <span class="chip pick" tabindex="0" role="button">Is AI magic? Answer honestly.</span>
            <span class="chip pick" tabindex="0" role="button">Write a haiku about a GPU</span>
            <span class="chip pick" tabindex="0" role="button">Who lives in your computer?</span>
          </div>
          <div class="chat-in">
            <input id="chat-in" placeholder="ask something… (runs 100% locally)" autocomplete="off">
            <button id="chat-send" class="primary">send</button>
          </div>
          <div class="chat-metrics" id="chat-met"></div>
        </div>` : ollamaGuard()}
      </div>

      <div class="card col-6 learn">
        <h2>three honest sentences</h2>
        <p><b>1. It doesn't think — it predicts.</b> A language model's whole job
        is "given the text so far, what word-chunk probably comes next?".
        Impressive answers are the side-effect of doing that absurdly well.</p>
        <p><b>2. It doesn't know — it remembers patterns.</b> Facts come out
        because similar text was in the training data. Where data is thin,
        it guesses — confidently and sometimes wrongly (you'll watch it lie
        in the Generate tab).</p>
        <p><b>3. It wasn't written — it was grown.</b> Nobody decided the
        numbers inside. Training nudged billions of weights until the
        predictions got good. You'll do exactly this, at toy scale, in
        <a class="inline" href="#/grow">Grow</a>.</p>
        <div class="big-q">Magic is just engineering you haven't opened yet.
        Welcome to the lab.</div>
      </div>
    </div>
    ${nextUp("tokens", "Tokens — how text becomes numbers")}
  </div></div>`;

  if (!models.length) return;

  /* ---- model file viz ---- */
  const cells = [...root.querySelectorAll("#cells i")];
  const cap = root.querySelector("#cell-cap");
  let selIdx = -1;
  async function pick(i) {
    selIdx = i;
    root.querySelectorAll(".mrow").forEach((r, j) =>
      r.classList.toggle("sel", j === i));
    const m = models[i];
    const maxGB = Math.max(...models.map(x => x.size_gb)) || 1;
    const lit = Math.round(CELLS * Math.sqrt(m.size_gb / maxGB));
    cells.forEach((c, j) => c.className = j < lit ? "on" : "");
    cap.innerHTML = `<b class="acc">${esc(m.name)}</b> — ${m.size_gb.toFixed(2)} GB file
      ≈ <b>${esc(m.param_size || "?")} parameters</b>. Each lit cell ≈ a slice of the file.`;
    PROG.mark("start", "peek");
    /* enrich with real param count from arch */
    try {
      const a = await getArch(m.name);
      if (selIdx === i && a.params) {
        const per = a.params / lit;
        cap.innerHTML = `<b class="acc">${esc(m.name)}</b> — <b>${fmt.num(a.params)} numbers</b>
          inside a ${m.size_gb.toFixed(2)} GB file (quant ${esc(a.quant)}).
          Each lit cell ≈ <b>${fmt.big(per)} weights</b>.`;
      }
    } catch (e) {}
  }
  root.querySelectorAll("#mrows .mrow").forEach(r =>
    r.addEventListener("click", () => pick(+r.dataset.i)));

  /* ---- chat ---- */
  const log = root.querySelector("#chat-log");
  const inp = root.querySelector("#chat-in");
  const btn = root.querySelector("#chat-send");
  const met = root.querySelector("#chat-met");
  const msgs = [];
  let busy = false;

  root.querySelectorAll("#presets .chip").forEach(c =>
    c.addEventListener("click", () => { inp.value = c.textContent.trim(); inp.focus(); }));

  async function send() {
    const text = inp.value.trim();
    if (!text || busy) return;
    busy = true;
    const model = root.querySelector("#chat-model").value;
    inp.value = "";
    log.appendChild(h(`<div class="chat-msg user"><div class="who">you</div>${esc(text)}</div>`));
    const thinking = h(`<div class="chat-thinking">${esc(model)} is computing <i>●</i><i>●</i><i>●</i>
      (first reply may take seconds — the model is being loaded into VRAM)</div>`);
    log.appendChild(thinking);
    log.scrollTop = log.scrollHeight;
    msgs.push({ role: "user", content: text });
    try {
      const r = await post("/api/chat", { model, think: false, messages: msgs,
        options: { num_predict: 220, temperature: 0.7 } });
      thinking.remove();
      log.appendChild(h(`<div class="chat-msg bot"><div class="who">${esc(model)} · local</div>${esc(r.reply) || "<span class='dim'>(empty reply)</span>"}</div>`));
      met.innerHTML = metricsStrip(r.metrics) +
        `<span>answered by <b>${esc(model)}</b> on this machine — zero internet</span>`;
      msgs.push({ role: "assistant", content: r.reply });
      PROG.mark("start", "chat");
      if (r.metrics) PROG.mark("start", "met");
      journal("start", "chat", { model, q: text.slice(0, 80),
        tok_s: r.metrics?.tok_per_s });
    } catch (e) {
      thinking.remove();
      msgs.pop();              // don't keep a failed message in context
      toast(e.message, "err");
    }
    log.scrollTop = log.scrollHeight;
    busy = false;
    inp.focus();
  }
  btn.addEventListener("click", send);
  inp.addEventListener("keydown", e => { if (e.key === "Enter") send(); });
}
