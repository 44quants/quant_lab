/* Tab 1 — Start: "AI, unmagicked". What a model is + first local chat. */
import { QL, esc, h, post, fmt, labHead, synthesis, modelPick, metricsStrip,
         PROG, ollamaGuard, journal, toast, getArch, UNITS, TRACKS, QUESTS, QUEST_TEXT,
         reel, cleanup } from "./app.js";
import { rain, realWeights, num } from "./rain.js";

const CELLS = 80;   // cells in the "file of numbers" strip

/* ---------------- the path map ---------------- */
function unitState(u) {
  const qs = QUESTS[u.id] || [];
  const done = qs.filter(q => PROG.has(u.id, q)).length;
  const needsMissing = u.needs.filter(n => {
    const nqs = QUESTS[n] || [];
    return nqs.some(q => !PROG.has(n, q));
  });
  return {
    done: done === qs.length && qs.length > 0,
    started: done > 0 && done < qs.length,
    nDone: done, nTotal: qs.length,
    locked: needsMissing.length > 0,
    needsMissing,
  };
}

function pathMap() {
  const states = Object.fromEntries(UNITS.map(u => [u.id, unitState(u)]));
  /* you-are-here: first unit in path order not fully done, warm-ups complete */
  const cur = UNITS.find(u => !states[u.id].done && !states[u.id].locked)
           || UNITS.find(u => !states[u.id].done);
  const allDone = UNITS.every(u => states[u.id].done);
  const lanes = Object.entries(TRACKS).map(([tk, t]) => {
    const units = UNITS.filter(u => u.track === tk);
    const nodes = units.map((u, i) => {
      const st = states[u.id];
      const cls = st.done ? "done" : st.started ? "started" : st.locked ? "locked" : "";
      const isCur = cur && u.id === cur.id && !st.done;
      return `
        <a class="pnode ${cls}${isCur ? " cur" : ""}" href="#/${u.id}"
           style="${isCur ? `--nodec:${t.color}` : ""}">
          ${isCur ? `<span class="pcur-tag" style="background:${t.color}">you are here</span>` : ""}
          <span class="pn-num" style="color:${t.color}">${i + 1}</span>
          <div class="pn-t">${esc(u.title)}</div>
          <div class="pn-tag">${esc(u.tagline)}</div>
          <div class="pn-meta">
            <span class="pn-q${st.done ? " ok" : ""}" data-tip="${esc((QUESTS[u.id] || []).map(q => {
              const ts = PROG.when(u.id, q);
              return `${ts ? "●" : "○"} ${QUEST_TEXT[u.id]?.[q] || q}${ts ? "  ·  " + new Date(ts).toLocaleDateString() : ""}`;
            }).join("\n"))}">${st.nDone}/${st.nTotal} quests</span>
            <span class="pn-min">~${u.minutes} min</span>
          </div>
          ${st.locked ? `<div class="pn-need">do first: ${st.needsMissing.map(esc).join(", ")}</div>` : ""}
        </a>`;
    }).join("");
    return `<div class="plane">
      <div class="plane-h">
        <span class="plane-dot" style="background:${t.color}"></span>
        <b>${esc(t.title)}</b>
        <span class="plane-aud">${esc(t.audience)}</span>
      </div>
      <div class="plane-nodes">${nodes}</div>
    </div>`;
  }).join("");
  const anyProgress = UNITS.some(u => states[u.id].nDone > 0);
  return `<div class="pmap" id="pmap">
    <div class="pmap-head">
      <h2>your path</h2>
      ${allDone ? `<span class="pmap-cont pmap-all-done" data-tip="every quest on every lane — the whole path is yours">path complete — welcome, operator ⬡</span>`
        : anyProgress && cur ? `<a class="pmap-cont" href="#/${cur.id}">continue: ${esc(cur.title)} →</a>` : ""}
      ${!anyProgress ? `<span class="dim" style="font-size:12px">begin at Start — everything else unlocks naturally. You can peek anywhere; the order is a suggestion, not a wall.</span>` : ""}
    </div>
    ${lanes}
    <div class="pmap-foot">
      <span class="dim">progress here is <b>yours</b>, not the machine's: click any quest chip
      inside a lesson to mark or un-mark it — un-mark whatever you haven't truly mastered.</span>
      <button class="pmap-reset" id="prog-reset">reset all progress</button>
    </div>
  </div>`;
}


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
          <span class="chip acc" data-tip="quantization — how tightly the weights are packed. The Anatomy lesson squeezes them with your hands">${esc(m.quant || "?")}</span>
        </span>
      </div>`).join("")}</div>
    ${models.length > 8 ? `<div class="dim" style="font-size:11.5px;margin-top:6px">
      +${models.length - 8} more — full list on the <a class="inline" href="#/hardware">Hardware</a> tab</div>` : ""}
    <div class="cellgrid" id="cells">${"<i></i>".repeat(CELLS)}</div>
    <div class="dim mono" id="cell-cap" style="font-size:11.5px">pick a model ↑</div>
    <div class="peek" id="peek"></div>`;
}

export default async function render(root) {
  const models = QL.models;
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    <div class="hero"><canvas aria-hidden="true"></canvas>
    ${labHead("start", "AI, unmagicked",
      `AI isn't a mind and it isn't magic — it's a <b>computer program</b> plus a
       very large <b>file of numbers</b>. ChatGPT is that too; it just runs in
       someone's datacenter. Yours runs <i>here</i>. ${UNITS.length} lessons in
       ${Object.keys(TRACKS).length} tracks — take the first track in order,
       then wander. By the end, nothing about these machines will feel like
       magic. Let's prove it.`)}
    <div class="hero-cap" id="rain-cap"></div></div>

    ${pathMap()}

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
        ${reel("The Matrix", 1999, `
          <p>Neo opens his eyes: <i>"I know kung fu."</i> A skill, downloaded as a
          file. That fantasy is literally your disk — a model file <b>is</b>
          downloadable skill, frozen numbers that become behavior the moment a
          program loads them.</p>
          <p><span class="reel-right">Got right:</span> skill can be a file.
          <span class="reel-wrong">Got wrong:</span> a file is nothing without the
          machine built to run it — there is no universal jack. Tank at his
          terminal is your ollama; the construct program is the transformer
          engine. Skill = file. What wakes it = program. Nothing else.</p>`)}
      </div>

      <div class="card col-5 exp">
        <h3><span class="exp-tag real">REAL</span> open the box</h3>
        ${models.length ? fileViz(models) : ollamaGuard()}
        <p class="dim" style="font-size:11.5px;margin-top:8px">Every file above is
        <b>open weights</b> — inspectable, copyable, yours. The open-source dream
        that Antitrust (2001) made a thriller out of? It quietly happened.</p>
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
        it guesses — confidently and sometimes wrongly (you'll measure the
        confidence of a lie in the Truth lesson).</p>
        <p><b>3. It wasn't written — it was grown.</b> Nobody decided the
        numbers inside. Training nudged billions of weights until the
        predictions got good. You'll do exactly this, at toy scale, in
        <a class="inline" href="#/grow">Grow</a>.</p>
        <div class="big-q">Magic is just engineering you haven't opened yet.
        Welcome to the lab.</div>
        <p class="dim" style="font-size:12px;margin-top:8px">Dune imagined the other
        answer to thinking machines: the Butlerian Jihad — <i>"thou shalt not make a
        machine in the likeness of a human mind"</i> — ban them all and never look
        inside. Fear is what magic feels like from the outside. This lab is the
        opposite bet: open it, measure it, and the fear goes where the magic went.</p>
      </div>
    </div>
    ${synthesis("start")}
  </div></div>`;

  cleanup(rain(root.querySelector(".hero canvas"), root.querySelector("#rain-cap"), QL.teach));
  if (!models.length) { liveMap(); return; }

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
    /* not a picture of numbers — the numbers */
    const peek = root.querySelector("#peek");
    realWeights(m.name, 24).then(w => {
      if (selIdx !== i) return;
      peek.innerHTML = `<div>${w.values.map(v => `<i class="${v < 0 ? "neg" : ""}">${num(v)}</i>`).join("")}</div>
        <span class="dim">24 of them, just read from the file: <b>${esc(w.tensor)}</b>, stored as ${esc(w.type)}</span>`;
    }).catch(() => { if (selIdx === i) peek.innerHTML = ""; });
    /* enrich with real param count from arch */
    try {
      const a = await getArch(m.name);
      if (selIdx === i && a.params) {
        const per = a.params / lit;
        cap.innerHTML = `<b class="acc">${esc(m.name)}</b> — <b>${fmt.num(a.params)} numbers</b>
          inside a ${m.size_gb.toFixed(2)} GB file.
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

  liveMap();
}

/* ---- live map repaint when progress changes anywhere ---- */
function liveMap() {
  function repaintMap() {
    const el = document.getElementById("pmap");
    if (el) el.outerHTML = pathMap();
  }
  const onProg = () => repaintMap();
  document.addEventListener("qlab:prog", onProg);
  cleanup(() => document.removeEventListener("qlab:prog", onProg));
}
