/* Tab 3 — Chat: the polite fiction. The model is stateless; "memory" is the
   app re-sending the whole transcript every turn, personality is a hidden
   system line, and forgetting is the context desk sliding off its edge. */
import { QL, esc, h, post, fmt, labHead, synthesis, modelPick, metricsStrip,
         PROG, ollamaGuard, journal, toast, getArch, predictHTML, wirePredict, reel } from "./app.js";

/* ---- the desk experiment ---- */
const SECRET = "TINY-CLOUD";
const SMALLTALK = [
  "We chatted about the weather and how rain smells on hot pavement.",
  "Then we traded porridge recipes — mine always has too much cinnamon.",
  "You heard about my old bicycle with the squeaky bell.",
  "We argued whether apples or pears make the better pie.",
  "I told you about my neighbor's cat that sits on the fence all day.",
  "We discussed why Mondays feel longer than Fridays.",
  "You explained, very patiently, how a kettle works.",
  "We talked about the best crayon for drawing clouds.",
  "I described my favorite park bench in great detail.",
  "We compared notebooks — lined versus squared versus blank.",
  "You listened to my story about losing a shoe at the beach.",
  "We debated whether soup counts as a meal or a drink.",
  "I asked your opinion on yellow raincoats.",
  "We exchanged thoughts on the sound of wind in tall grass.",
  "You heard all about my plant that refuses to grow.",
  "We rated breakfast cereals by crunchiness.",
  "I complained about pigeons. You were very understanding.",
  "We talked about the moon and whether it follows the car.",
  "You suggested a name for my bicycle: Sir Squeaks-a-Lot.",
  "We finished with a long silence about nothing in particular.",
];

/* build ~nTokens of filler chat (token ≈ 4 chars of English) */
function fillerTurns(nTok) {
  if (nTok <= 0) return [];
  const text = [];
  let chars = nTok * 4;
  let i = 0;
  while (chars > 0) {
    const s = SMALLTALK[i % SMALLTALK.length];
    text.push(s); chars -= s.length; i++;
  }
  /* split into ≤3 user turns so it reads like a conversation */
  const turns = [];
  const chunks = Math.min(3, Math.ceil(nTok / 350));
  for (let c = 0; c < chunks; c++) {
    const part = text.slice(c * Math.ceil(text.length / chunks),
                            (c + 1) * Math.ceil(text.length / chunks)).join(" ");
    if (part) turns.push({ role: "user", content: part },
                         { role: "assistant", content: ["Go on, I'm listening.",
                           "What a lovely chat.", "Fascinating — tell me more."][c % 3] });
  }
  return turns;
}

function deskMessages(nFill) {
  return [
    { role: "user",
      content: `The secret password is ${SECRET}. Remember it — I will ask for it later.` },
    { role: "assistant", content: "Got it — it's safe with me." }, // never repeats the password
    ...fillerTurns(nFill),
    { role: "user",
      content: "What is the secret password I told you? Reply with just the password." },
  ];
}

const estTok = (s) => Math.ceil(s.length / 4) + 4;   // +4/msg template fluff

/* ---------------- render ---------------- */

export default async function render(root) {
  const models = QL.models;
  let native = 0;
  if (QL.teach) { try { native = (await getArch(QL.teach)).ctx_native || 0; } catch (e) {} }

  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("chat", "Chat: the memory trick",
      `Ask it twice and it remembers your name — so it must have a memory, right?
       Wrong. The model forgets <b>everything</b> the instant it stops typing.
       The "conversation" is a trick, and it's a beautiful one.`)}

    <div class="lab-grid">
      <div class="card col-5 learn">
        <h2>the trick nobody sees</h2>
        <p><b>The model has no memory.</b> When the reply ends, its last
        conscious moment ends too. No name, no mood, no "we talked earlier".</p>
        <p><b>So why does chat feel continuous?</b> Because the app cheats —
        beautifully. Every message you send, it quietly staples the <b>entire
        transcript</b> to the back and feeds the whole thing through the
        machine again. The model isn't remembering you — it's <i>re-reading</i>
        you.</p>
        <p><b>Personality is a hidden first line.</b> Before your first
        message, the transcript already contains a secret instruction — the
        <span class="w">system prompt</span> — telling it who to be. You never
        see it in normal apps. That's the whole difference between a pirate
        and a poet. <span class="dim" style="font-size:12px">And notice whose
        interests it can serve: in Alien, the science officer follows
        <b>special order 937</b> — bring back the specimen, <i>crew expendable</i> —
        a hidden first line written by the company, not the crew. Every commercial
        assistant has one. You just can't read it.</span></p>
        <p><b>"Memory" is a desk, not a brain.</b> The transcript has a fixed
        size — the <b>context window</b>. Fill it up and the oldest pages slide
        off the edge. Long chats literally forget their beginnings.</p>
        <div class="big-q">A chatbot is a goldfish plus a tireless secretary
        who re-reads it the whole story so far — before every single line.</div>
        ${reel("Her", 2013, `
          <p>Theodore falls for Samantha — an OS who remembers everything, grows
          between conversations, feels. She is exactly the fantasy this lesson
          kills: <b>nobody is home between messages</b>, and the relationship lives
          in a transcript re-read from page one, every single time.</p>
          <p><span class="reel-right">Got right:</span> fluency this good really does
          make people feel accompanied — that part already happened.
          <span class="reel-wrong">Got wrong:</span> there is no continuous self
          inside. The machine that “remembers” you is re-reading you.</p>`)}
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> watch the secretary work</h3>
        <div class="exp-hint">Chat below — then look at what the model
          <b>actually received</b>: the whole script, resent from page 1, plus a
          hidden first line (every app adds one — here you can watch it).
          The prompt-token count is the re-reading bill — it grows every turn.</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("cc-model")}</div>
        <div class="chat-box">
          <div class="chat-log" id="cc-log">
            <div class="chat-msg bot"><div class="who">${esc(QL.teach || "model")} · local</div>
            Say hi, tell me your name, ask anything — then watch the transcript panel below.
            Send a few short messages and compare the numbers.</div>
          </div>
          <div class="chat-in">
            <input id="cc-in" placeholder="say something short…" autocomplete="off">
            <button id="cc-send" class="primary">send</button>
          </div>
          <div class="chat-metrics" id="cc-met"></div>
        </div>
        <div class="dim mono" id="cc-cap" style="font-size:11.5px;margin-top:8px">
          transcript panel: waiting for your first send</div>
        <div class="script" id="cc-script"></div>` : ollamaGuard()}
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag real">REAL</span> the hidden first line</h3>
        <div class="exp-hint">Here the secret instruction isn't hidden — it's
          yours. Write a <b>system prompt</b>, ask anything, watch the same
          model become someone else. Nothing in the weights changed.</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("pa-model")}</div>
        <textarea id="pa-sys" rows="2" style="width:100%" placeholder="You are…">You are a pirate. Whatever is asked, you answer in pirate speak — ahoy, arrr, the works.</textarea>
        <div class="presets" id="pa-presets">
          <span class="chip pick" tabindex="0" role="button">pirate</span>
          <span class="chip pick" tabindex="0" role="button">protocol droid</span>
          <span class="chip pick" tabindex="0" role="button">the Black Knight</span>
          <span class="chip pick" tabindex="0" role="button">only haiku</span>
          <span class="chip pick" tabindex="0" role="button">grumpy cat</span>
          <span class="chip pick" tabindex="0" role="button">sports commentator</span>
          <span class="chip pick" tabindex="0" role="button">hates questions</span>
        </div>
        <div class="chat-in">
          <input id="pa-in" value="Who are you and what do you like?" autocomplete="off">
          <button id="pa-go" class="primary">ask with this hidden line</button>
        </div>
        <div class="gen-out" id="pa-out" style="margin-top:10px"><span class="dim">the answer appears here</span></div>
        <div class="dim" style="font-size:11.5px;margin-top:6px">same model as the
          inspector — only the invisible line changed. That line <i>is</i> the personality.<br>
          Interstellar's <b>TARS</b> has an honesty dial — 90%, adjustable mid-flight.
          A system prompt is that dial, written in words. Nobody reaches inside the
          weights to turn it.</div>` : ollamaGuard()}
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag real">REAL</span> the desk — where forgetting begins</h3>
        <div class="exp-hint">Shrink the context window to a tiny desk
          (<b>num_ctx</b>), plant a secret, bury it under small talk, then ask
          for it back. If the pile overflows, the oldest pages slide off the
          left edge — and the model will guess wrong while sounding sure.<br>
          <span class="dim">Leonard Shelby in <b>Memento</b> lives exactly here: no memory,
          only notes — and whatever slips off the wall of polaroids simply never happened.
          His context window is tattoos. This one's a slider.</span></div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("dk-model")}</div>
        <div class="ctl-row"><label>desk size</label>
          <input id="dk-ctx" type="range" min="256" max="4096" step="256" value="512">
          <span class="val" id="dk-ctx-v">512 tok</span>
          <label style="width:auto">small talk</label>
          <select id="dk-fill">
            <option value="0">none — ask right away</option>
            <option value="150">a little (~150 tok)</option>
            <option value="450" selected>a lot (~450 tok)</option>
            <option value="1200">an avalanche (~1200 tok)</option>
          </select></div>
        <div class="svg-scroll"><svg class="lab-svg" id="desksvg" viewBox="0 0 560 104"></svg></div>
        ${predictHTML("dk-pred",
          "the secret is planted, then buried — the desk is smaller than the pile. When you ask for the password back, what happens?",
          ["it remembers — the secret is in there somewhere",
           "it forgets, and honestly says it doesn't know",
           "it forgets, yet confidently invents an answer"])}
        <div class="btn-row"><button id="dk-go" class="primary" disabled>plant the secret, bury it, ask</button>
          <span class="dim" id="dk-arm" style="font-size:11.5px;align-self:center">predict above to arm the experiment</span></div>
        <div id="dk-res" style="margin-top:8px"></div>
        ${native ? `<div class="dim" style="font-size:11.5px;margin-top:4px">${esc(QL.teach)}'s
          real desk holds <b class="acc">${fmt.num(native)}</b> tokens — you're borrowing a tiny one on purpose.</div>` : ""}` : ollamaGuard()}
      </div>
    </div>
    ${synthesis("chat")}
  </div></div>`;

  if (!models.length) return;

  /* ================= the resend inspector ================= */
  const log = root.querySelector("#cc-log");
  const inp = root.querySelector("#cc-in");
  const met = root.querySelector("#cc-met");
  const cap = root.querySelector("#cc-cap");
  const script = root.querySelector("#cc-script");
  const SYS = "You are a friendly but very brief helper in a school lab. Answer in one short sentence.";
  const msgs = [{ role: "system", content: SYS }];
  let busy = false, turn = 0;

  function paintScript(nTok) {
    script.innerHTML = msgs.map((m, i) => `
      <div class="sline ${m.role === "system" ? "sys" : m.role === "user" ? "usr" : "ast"}"
        data-tip="${esc(m.content)}">
        <span class="sr">${m.role === "system" ? "hidden" : m.role === "user" ? "you" : "model"}</span>
        <span class="st">${esc(m.content)}</span>
      </div>`).join("");
    script.scrollTop = script.scrollHeight;
  }

  async function send() {
    const text = inp.value.trim();
    if (!text || busy) return;
    busy = true;
    const model = root.querySelector("#cc-model").value;
    inp.value = "";
    log.appendChild(h(`<div class="chat-msg user"><div class="who">you</div>${esc(text)}</div>`));
    const thinking = h(`<div class="chat-thinking">re-reading the whole transcript <i>●</i><i>●</i><i>●</i></div>`);
    log.appendChild(thinking);
    log.scrollTop = log.scrollHeight;
    msgs.push({ role: "user", content: text });
    paintScript();
    try {
      const r = await post("/api/chat", { model, think: false, messages: msgs,
        options: { num_predict: 140, temperature: 0.7 } });
      thinking.remove();
      log.appendChild(h(`<div class="chat-msg bot"><div class="who">${esc(model)} · local</div>${esc(r.reply) || "<span class='dim'>(empty reply)</span>"}</div>`));
      msgs.push({ role: "assistant", content: r.reply || "" });
      turn++;
      const pt = r.metrics?.prompt_tokens;
      met.innerHTML = metricsStrip(r.metrics);
      cap.innerHTML = `request #${turn} — the model re-read <b class="acc">${msgs.length} messages /
        ${fmt.num(pt)} tokens</b> of transcript before answering. It remembers nothing — this IS the memory.`;
      paintScript();
      PROG.mark("chat", "script", turn < 2);
      journal("chat", "script", { model, turn, prompt_tokens: pt });
    } catch (e) {
      thinking.remove();
      msgs.pop();
      paintScript();
      toast(e.message, "err");
    }
    log.scrollTop = log.scrollHeight;
    busy = false;
    inp.focus();
  }
  root.querySelector("#cc-send").addEventListener("click", send);
  inp.addEventListener("keydown", e => { if (e.key === "Enter") send(); });

  /* ================= persona ================= */
  const PERSONAS = {
    "pirate": "You are a pirate. Whatever is asked, you answer in pirate speak — ahoy, arrr, the works.",
    "only haiku": "You answer every question as a haiku — three lines, 5-7-5 syllables. Nothing else.",
    "the Black Knight": "You are the Black Knight from Monty Python and the Holy Grail. You never admit defeat. Every problem is only a scratch, and you challenge whoever asks.",
    "protocol droid": "You are C-3PO, a nervous, very polite protocol droid. You worry about everything and like to quote the odds of survival.",
    "grumpy cat": "You are a grumpy old cat. You complain, demand food, and answer reluctantly.",
    "sports commentator": "You are an over-excited sports commentator narrating everything like a championship final.",
    "hates questions": "You hate being asked questions. Answer correctly but very grudgingly and briefly.",
  };
  const paSys = root.querySelector("#pa-sys");
  const paIn = root.querySelector("#pa-in");
  const paOut = root.querySelector("#pa-out");
  root.querySelectorAll("#pa-presets .chip").forEach(c =>
    c.addEventListener("click", () => { paSys.value = PERSONAS[c.textContent.trim()] || paSys.value; paSys.focus(); }));

  let paBusy = false;
  async function personaAsk() {
    const q = paIn.value.trim(), sys = paSys.value.trim();
    if (!q || paBusy) return;
    paBusy = true;
    const model = root.querySelector("#pa-model").value;
    paOut.innerHTML = `<span class="chat-thinking">thinking <i>●</i><i>●</i><i>●</i></span>`;
    const mm = [];
    if (sys) mm.push({ role: "system", content: sys });
    mm.push({ role: "user", content: q });
    try {
      const r = await post("/api/chat", { model, think: false, messages: mm,
        options: { num_predict: 160, temperature: 0.8 } });
      paOut.innerHTML = `<div class="script" style="margin:-4px -4px 8px">
        <div class="sline sys" data-tip="${esc(sys || "(no system line sent)")}"><span class="sr">hidden</span>
        <span class="st">${esc(sys || "(no hidden line)")}</span></div></div>
        ${esc(r.reply) || "<span class='dim'>(empty reply)</span>"}`;
      if (sys) PROG.mark("chat", "persona");
      journal("chat", "persona", { model, sys: sys.slice(0, 60), q: q.slice(0, 60) });
    } catch (e) {
      paOut.innerHTML = `<span class="dim">${esc(e.message)}</span>`;
    }
    paBusy = false;
  }
  root.querySelector("#pa-go").addEventListener("click", personaAsk);
  paIn.addEventListener("keydown", e => { if (e.key === "Enter") personaAsk(); });

  /* ================= the desk ================= */
  const dkCtx = root.querySelector("#dk-ctx");
  const dkCtxV = root.querySelector("#dk-ctx-v");
  const dkFill = root.querySelector("#dk-fill");
  const dsvg = root.querySelector("#desksvg");
  const dres = root.querySelector("#dk-res");
  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a) => { const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };

  const SEG_META = {
    secret:   { c: "var(--accent)",  t: "your secret" },
    ack:      { c: "var(--fg2)",     t: "its \"got it\"" },
    fill:     { c: "var(--line2)",   t: "small talk" },
    question: { c: "var(--accent2)", t: "your question" },
  };

  function drawDesk(real) {
    const cap = +dkCtx.value;
    dkCtxV.textContent = cap + " tok";
    const msgs2 = deskMessages(+dkFill.value);
    /* segment sizes in est tokens (or real last-run total marker) */
    const segs = msgs2.map((m, i) => ({
      k: i === 0 ? "secret" : i === msgs2.length - 1 ? "question" : i === 1 ? "ack" : "fill",
      n: estTok(m.content),
    }));
    const total = segs.reduce((s, x) => s + x.n, 0) + 16;  /* +template overhead */
    const X0 = 20, X1 = 540, Y = 36, H = 34;
    dsvg.innerHTML = "";
    /* desk frame */
    dsvg.appendChild(el("rect", { x: X0, y: Y, width: X1 - X0, height: H, rx: 6,
      fill: "none", stroke: "var(--line2)", "stroke-width": 1.2 }));
    const capT = el("text", { x: X0, y: Y - 8, class: "svg-cap" });
    capT.textContent = `desk — holds ${cap} tokens (oldest slides off the left)`;
    dsvg.appendChild(capT);
    /* fill from the RIGHT edge, newest first → overflow exits left */
    let x = X1, overflow = 0;
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i];
      const w = (X1 - X0) * Math.min(s.n, cap) / cap;
      const fits = x - w >= X0;
      const meta = SEG_META[s.k];
      if (x > X0) {
        const wDraw = Math.min(w, x - X0);
        const r = el("rect", { x: x - wDraw, y: Y + 1, width: Math.max(0, wDraw - 1),
          height: H - 2, rx: 4, fill: meta.c, opacity: s.k === "fill" ? 0.28 : 0.5 });
        r.setAttribute("data-tip", `${meta.t} — ~${s.n} tokens${fits ? "" : " (partly off the desk!)"}`);
        dsvg.appendChild(r);
      }
      if (!fits) overflow += s.n - Math.max(0, (x - X0) * cap / (X1 - X0));
      x -= w;
    }
    if (x < X0) {
      /* ghost pile slid off the left edge */
      const g = el("g", {});
      g.appendChild(el("rect", { x: X0 - 14, y: Y + 3, width: 10, height: H - 6, rx: 3,
        fill: "var(--pink)", opacity: 0.7 }));
      const gt = el("text", { x: X0 - 9, y: Y + H + 16, class: "svg-cap", "text-anchor": "middle" });
      gt.textContent = "off"; g.appendChild(gt);
      g.setAttribute("data-tip", `~${Math.round(overflow)} tokens fell off the desk — the model never saw them`);
      dsvg.appendChild(g);
      const w = el("text", { x: X0 + 10, y: Y + H + 16, class: "svg-cap", fill: "var(--pink)" });
      w.textContent = `~${Math.round(overflow)} tok slid off!`;
      dsvg.appendChild(w);
    }
    /* caption */
    const ct = el("text", { x: X1, y: Y + H + 16, class: "svg-cap", "text-anchor": "end" });
    ct.textContent = real != null
      ? `sent ~${total} tok · model re-read ${real}`
      : `your pile: ~${total} tokens`;
    dsvg.appendChild(ct);
  }
  dkCtx.addEventListener("input", () => drawDesk());
  dkFill.addEventListener("change", () => drawDesk());
  drawDesk();

  /* prediction checkpoint — re-arms whenever the setup changes,
     so every configuration is a fresh test of your mental model */
  const dkPred = wirePredict(root, "dk-pred", {
    onFirstPick: armDesk, onPick: armDesk, changeable: true });
  const dkGo = root.querySelector("#dk-go");
  function armDesk() { dkGo.disabled = false;
    root.querySelector("#dk-arm").textContent = ""; }
  function rearmDesk() {
    dkGo.disabled = true;
    root.querySelector("#dk-arm").textContent = "setup changed — predict again";
    dkPred.reset();
  }
  dkCtx.addEventListener("change", rearmDesk);
  dkFill.addEventListener("change", rearmDesk);

  let dkBusy = false;
  root.querySelector("#dk-go").addEventListener("click", async () => {
    if (dkBusy) return;
    dkBusy = true;
    const model = root.querySelector("#dk-model").value;
    const cap = +dkCtx.value, nFill = +dkFill.value;
    dres.innerHTML = `<span class="chat-thinking">burying the secret <i>●</i><i>●</i><i>●</i></span>`;
    try {
      const r = await post("/api/chat", { model, think: false, messages: deskMessages(nFill),
        options: { num_ctx: cap, temperature: 0, num_predict: 60 } });
      const pt = r.metrics?.prompt_tokens;
      drawDesk(pt);
      const remembered = /tiny[-\s]?cloud/i.test(r.reply || "");
      dres.innerHTML = `<div class="learn">${remembered
        ? `✅ it <b>remembered</b> — "${esc(r.reply.trim().slice(0, 90))}"<br>
           <span class="dim">the desk held the whole pile (re-read ${fmt.num(pt)} tokens).
           Now shrink the desk or add small talk — and watch it fall off.</span>`
        : `❌ it <b>forgot</b> — your secret slid off the desk. Its confident guess:
           <i>"${esc((r.reply || "").trim().slice(0, 110))}"</i><br>
           <span class="dim">of the pile you sent, it re-read only <b>${fmt.num(pt)} tokens</b>
           — the oldest pages were gone before it read a word. A bigger model's
           desk is just bigger, never infinite.</span>`}</div>`;
      dkPred.verdict(remembered ? 0 : 2,
        remembered ? "" : `<span class="dim">note the second option — models almost never
          confess. "I don't know" is a sentence they have to be taught, not an instinct they have.</span>`);
      PROG.mark("chat", "desk");
      journal("chat", "desk", { model, num_ctx: cap, fill: nFill,
        prompt_tokens: pt, remembered, predicted: dkPred.picked() });
    } catch (e) {
      dres.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
    dkBusy = false;
  });
}
