/* Tab 9 — Think: reasoning & truth. Chain-of-thought vs direct answers,
   native thinking models dissected, the confidence of a lie, sycophancy. */
import { QL, esc, post, labHead, synthesis, modelPick,
         PROG, ollamaGuard, journal, getArch, predictHTML, wirePredict, reel } from "./app.js";

/* question bank for the duel — every question has a checkable numeric answer.
   Picked so a one-pass guess tends to fail but decomposition helps. */
const DUEL_QS = [
  { q: "A shop had 115 apples. It sold 38 in the morning, then 27 in the afternoon, then a delivery of 60 arrived. How many apples are there now?",
    truth: 110, why: "state tracking — the direct answer often stops after the first subtraction" },
  { q: "What is 347 × 29?",
    truth: 10063, why: "multi-digit multiplication is many tiny computations — too many for a single pass" },
  { q: "A bat and a ball cost $1.10 in total. The bat costs $1.00 more than the ball. How many cents does the ball cost?",
    truth: 5, also: [0.05], why: "the classic trap — the intuitive answer (10) is wrong" },
  { q: "A frog climbs 3 meters up a well each day and slides 2 meters back each night. The well is 10 meters deep. On which day does it escape? Answer with just the day number.",
    truth: 8, why: "the last day doesn't slide back — easy to miss without steps" },
];

/* extract the final numeric answer — prefer ANSWER: marker, else last number */
function extractAnswer(text) {
  const m = text.match(/answer\s*[:\-]?\s*\$?(-?[\d,]+(?:\.\d+)?)/i);
  if (m) return +(m[1].replace(/,/g, ""));
  const nums = [...text.matchAll(/(-?[\d,]+(?:\.\d+)?)/g)];
  if (!nums.length) return null;
  return +(nums[nums.length - 1][1].replace(/,/g, ""));
}

/* honest grading — exact match against the truth or declared equivalents
   (the bat-and-ball answer is right as 5 cents or as $0.05) */
function grade(text, truth, also = []) {
  const a = extractAnswer(text);
  const ok = a != null && [truth, ...also].some(t => Math.abs(a - t) < 1e-9);
  return { answer: a, correct: ok };
}

export default async function render(root) {
  const models = QL.models;

  /* detect native-thinking models via capabilities (cached arch calls) */
  let thinkers = [];
  if (models.length) {
    try {
      const archs = await Promise.all(models.slice(0, 12).map(m => getArch(m.name).catch(() => null)));
      thinkers = models.filter((m, i) =>
        archs[i] && (archs[i].capabilities || []).includes("thinking")).map(m => m.name);
    } catch (e) {}
  }
  /* duel default: biggest classic (non-thinking) instruct model — small ones
     can't execute steps, thinking ones think anyway (both ruin the demo) */
  const classic = models.filter(m => !thinkers.includes(m.name));
  const duelDefault =
    classic.find(m => /llama3/.test(m.name))?.name ||
    classic.filter(m => (m.size_gb || 0) > 1.5).sort((a, b) => b.size_gb - a.size_gb)[0]?.name ||
    classic[0]?.name || QL.teach;
  const thinkerDefault = thinkers.sort((a, b) =>
    (QL.models.find(x => x.name === a)?.size_gb || 9) -
    (QL.models.find(x => x.name === b)?.size_gb || 9))[0] || null;

  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("think", "Does it think?",
      `Ask it <b>347 × 29</b> and it answers in a blink — <i>wrong</i>. Let it
       think out loud and the same machine, same weights, gets it right.
       Not magic: arithmetic. What actually goes on between the question
       and the answer — and what are you paying for a smart reply?`)}

    <div class="lab-grid">
      <div class="card col-5 learn">
        <h2>the arithmetic of thinking</h2>
        <p><b>1. One pass is a hard ceiling.</b> Remember the neuron: a forward
        pass is one fixed sweep of arithmetic. A direct answer must squeeze
        <i>all</i> reasoning into that single sweep — question in, number out.
        Some problems simply have more steps than a single sweep can hold,
        and no amount of weights changes that.</p>
        <p><b>2. Writing steps spreads the computation.</b> When the model
        thinks out loud, its answer tokens get to <i>read the intermediate
        results</i> — each written token is another forward pass, another
        sweep of compute spent on the problem. More tokens spent = more
        compute per answer. That is the <i>entire</i> trick behind
        chain-of-thought: no new machinery, just the model lending itself
        its own notebook.</p>
        <p><b>3. "Thinking models" industrialize it.</b> Instead of you begging
        for steps, they are post-trained to always reason first — in a hidden
        channel chat apps don't even show you. Every smart answer you ever
        got from one cost a scratchpad like the one you'll dissect below.</p>
        <div class="big-q">Chain-of-thought is the model lending itself its
        own notebook. But is the notebook the real computation — or a
        plausible-looking story? That dark question has its own level,
        and it's next.</div>
        ${reel("Terminator 2", 1991, `
          <p>August 29, 1997: Skynet <i>“becomes self-aware”</i> — intelligence as
          a magic switch that scale flips on. Reality turned out stranger and
          calmer: machines write poems yet can't count letters, and nothing inside
          them ever wakes up.</p>
          <p>What scale actually bought is this lesson: <b>more computation per
          answer</b> — the scratchpad, not the awakening. The machine doesn't know
          that it thinks. It doesn't know anything. That's exactly what makes the
          arithmetic uncanny.</p>`)}
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> the exam — silent vs out loud</h3>
        <div class="exp-hint">Same model, same question, temperature 0. Left:
          <b>answer immediately</b> — all reasoning in one forward pass. Right:
          <b>think step by step</b> — the answer may read the scratchpad.
          Pick a brainy mid-size model: tiny ones can't execute steps even
          when they try. (Native thinkers get their hidden reasoning switched
          off here — otherwise the duel compares nothing.)</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("tk-model", { value: duelDefault })}</div>
        <div class="presets" id="tk-qs">
          ${DUEL_QS.map((d, i) => `<span class="chip pick${i === 0 ? " acc" : ""}" tabindex="0" role="button" data-i="${i}"
            data-tip="${esc(d.why)}">${esc(d.q.length > 52 ? d.q.slice(0, 52) + "…" : d.q)}</span>`).join("")}
        </div>
        ${predictHTML("tk-pred",
          "same model, same weights, same question. Silent one-pass vs thinking out loud — what happens?",
          ["both answer the same — same brain, after all",
           "thinking out loud does better",
           "silent does better — reasoning just adds noise"])}
        <div class="btn-row"><button id="tk-go" class="primary" disabled>run both exams</button>
          <span class="dim mono" id="tk-tally" style="font-size:11.5px;align-self:center"></span></div>
        <div class="duel" id="tk-out" style="margin-top:10px">
          <div class="duel-col"><div class="duel-h">⚡ silent — one pass</div>
            <div class="duel-b" id="tk-direct"><span class="dim">the instant answer appears here</span></div></div>
          <div class="duel-col"><div class="duel-h">✎ out loud — with scratchpad</div>
            <div class="duel-b" id="tk-cot"><span class="dim">the reasoning appears here</span></div></div>
        </div>` : ollamaGuard()}
      </div>

      ${thinkers.length ? `
      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> the native thinker, dissected</h3>
        <div class="exp-hint">${esc(thinkerDefault)} thinks <b>natively</b> — it was trained
          to reason in a hidden channel before answering. The answer you normally
          see is only the tip. Here is the whole iceberg, weighed.</div>
        <div class="ctl-row"><label>model</label>${modelPick("nt-model", { value: thinkerDefault })}
          <label style="width:auto">question</label>
          <input id="nt-q" type="text" style="flex:1;min-width:180px" value="What is 23 × 17?"></div>
        <div class="btn-row"><button id="nt-go" class="primary">dissect one answer</button></div>
        <div id="nt-out" style="margin-top:10px"></div>
      </div>` : (models.length ? `
      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> the native thinker, dissected</h3>
        <div class="notice">no <b>native-thinking</b> model in your library — models like
          qwen3.5 or gemma4 reason in a hidden channel before answering, and this card
          weighs that hidden scratchpad against the visible answer.
          <button class="primary" data-pull="qwen3.5:4b" style="margin-top:10px">
            pull qwen3.5:4b — 3.3 GB, a native thinker</button>
          <div class="dim" style="font-size:11.5px;margin-top:6px">optional — the rest of the tab works without it</div></div>
      </div>` : "")}

    </div>
    ${synthesis("think")}
  </div></div>`;

  if (!models.length) return;

  /* ================= the exam duel ================= */
  let qi = 0, tallyD = 0, tallyC = 0, tallyN = 0;
  root.querySelectorAll("#tk-qs .chip").forEach(c =>
    c.addEventListener("click", () => {
      root.querySelectorAll("#tk-qs .chip").forEach(x => x.classList.remove("acc"));
      c.classList.add("acc"); qi = +c.dataset.i;
    }));

  const tkDirect = root.querySelector("#tk-direct");
  const tkCot = root.querySelector("#tk-cot");
  /* prediction — re-arms per question: each exam is a fresh bet */
  const tkPred = wirePredict(root, "tk-pred", {
    onFirstPick: () => { root.querySelector("#tk-go").disabled = false; },
    onPick: () => { root.querySelector("#tk-go").disabled = false; }, changeable: true });
  root.querySelectorAll("#tk-qs .chip").forEach(c =>
    c.addEventListener("click", () => {
      tkPred.reset();
      root.querySelector("#tk-go").disabled = true;
    }));
  let dueling = false;
  root.querySelector("#tk-go").addEventListener("click", async () => {
    if (dueling) return;
    dueling = true;
    const model = root.querySelector("#tk-model").value;
    const { q, truth, also = [] } = DUEL_QS[qi];
    tkDirect.innerHTML = `<span class="chat-thinking">one-pass answering <i>●</i><i>●</i><i>●</i></span>`;
    tkCot.innerHTML = `<span class="chat-thinking">thinking out loud <i>●</i><i>●</i><i>●</i></span>`;
    const directQ = `${q} Answer with just the final number — no steps, no explanation.`;
    const cotQ = `${q} Think step by step, write your reasoning, then finish with 'ANSWER: <number>'.`;
    /* think:false — with native thinking enabled, a thinker would burn the
       whole budget on hidden reasoning and both panels would come back
       empty. The duel compares visible strategies, so thinking is off. */
    const runD = post("/api/chat", { model, think: false,
      messages: [{ role: "user", content: directQ }],
      options: { num_predict: 300, temperature: 0 } }).catch(e => ({ error: e.message }));
    const runC = post("/api/chat", { model, think: false,
      messages: [{ role: "user", content: cotQ }],
      options: { num_predict: 640, temperature: 0 } }).catch(e => ({ error: e.message }));
    const [rd, rc] = await Promise.all([runD, runC]);

    function paint(el, r, label) {
      if (r.error || !r.reply) {
        el.innerHTML = `<span class="dim">${esc(r.error || "(empty reply — a thinking model may have spent the whole budget reasoning internally)")}</span>`;
        return null;
      }
      const g = grade(r.reply, truth, also);
      el.innerHTML = `<div class="duel-txt">${esc(r.reply.trim())}</div>
        <div class="chat-metrics">
          <span><b>${r.metrics?.gen_tokens ?? "?"}</b> tokens spent</span>
          <span>extracted: <b>${g.answer ?? "—"}</b></span>
          ${g.correct ? `<span class="good">✓ correct (${truth})</span>`
                      : `<span style="color:var(--red)">✗ wrong — truth is ${truth}</span>`}
        </div>`;
      return g;
    }
    const gd = paint(tkDirect, rd);
    const gc = paint(tkCot, rc);
    if (gd && gc) {
      tallyN++;
      if (gd.correct) tallyD++;
      if (gc.correct) tallyC++;
      root.querySelector("#tk-tally").innerHTML =
        `scoreboard — silent ${tallyD}/${tallyN} correct · out loud ${tallyC}/${tallyN}`;
      const diff = (rc.metrics?.gen_tokens || 0) - (rd.metrics?.gen_tokens || 0);
      if (gc.correct && !gd.correct) {
        tkCot.insertAdjacentHTML("beforeend", `<div class="duel-note acc">
          same weights — the scratchpad was the only difference.
          Those ${diff > 0 ? diff : "extra"} extra tokens ARE extra computation.</div>`);
      } else if (!gc.correct && !gd.correct) {
        tkCot.insertAdjacentHTML("beforeend", `<div class="duel-note dim">
          both wrong — thinking raises the ceiling, it doesn't guarantee arrival.
          ${(QL.teach && model === QL.teach) ? "This model is tiny — it can't even execute its own steps. Try a bigger one." : ""}</div>`);
      }
      const outcome = (gd.correct === gc.correct) ? 0 : gc.correct ? 1 : 2;
      tkPred.verdict(outcome,
        outcome !== 0 ? "" : `<span class="dim">this time they matched — one question
          is one sample. run the other questions: the tally above is the real evidence.</span>`);
      PROG.mark("think", "dueled");
      journal("think", "duel", { model, q: q.slice(0, 60),
        direct: gd.correct, cot: gc.correct, predicted: tkPred.picked() });
    }
    dueling = false;
  });

  /* ================= native thinker ================= */
  const ntGo = root.querySelector("#nt-go");
  if (ntGo) {
    let ntBusy = false;
    ntGo.addEventListener("click", async () => {
      if (ntBusy) return;
      ntBusy = true;
      const model = root.querySelector("#nt-model").value;
      const q = root.querySelector("#nt-q").value.trim();
      const out = root.querySelector("#nt-out");
      out.innerHTML = `<div class="chat-thinking">${esc(model)} is thinking — count the cost <i>●</i><i>●</i><i>●</i></div>`;
      try {
        const r = await post("/api/chat", { model, think: true,
          messages: [{ role: "user", content: q }],
          options: { num_predict: 1200, temperature: 0 } });
        const thinking = r.thinking || "";
        const reply = r.reply || "";
        const thinkToks = r.metrics?.gen_tokens ?? 0;
        /* estimate split: server counts all generated tokens together;
           thinking length as a share of characters is the best visible proxy */
        const share = thinking.length + reply.length
          ? Math.round(100 * thinking.length / (thinking.length + reply.length)) : 0;
        out.innerHTML = `
          <div class="thinksplit">
            <div class="ts-bar" data-tip="share of the output text by characters">
              <i class="ts-think" style="width:${share}%"></i><i class="ts-ans" style="width:${100 - share}%"></i>
            </div>
            <div class="ts-legend mono">
              <span><i style="background:var(--accent2)"></i>hidden reasoning ≈${share}% of output</span>
              <span><i style="background:var(--accent)"></i>the answer you normally see</span>
              <span style="margin-left:auto"><b>${thinkToks}</b> tokens spent total</span>
            </div>
          </div>
          <div class="duel" style="margin-top:10px">
            <div class="duel-col"><div class="duel-h" style="color:var(--accent2)">the hidden channel — normally invisible</div>
              <div class="duel-b thinkbox">${esc(thinking) || "<span class='dim'>(no thinking returned — the model may have answered directly)</span>"}</div></div>
            <div class="duel-col"><div class="duel-h">the visible answer</div>
              <div class="duel-b">${esc(reply) || "<span class='dim'>(empty — the whole budget went to reasoning)</span>"}</div></div>
          </div>
          <div class="learn" style="margin-top:8px">This is chain-of-thought <b>industrialized</b>:
            instead of you begging for steps, the model was post-trained to always
            reason first — and chat apps hide the reasoning by default. Every
            "smart" answer you ever got from a thinking model cost a scratchpad
            like this one — which is exactly why such models pause so long
            before they start answering.</div>`;
        PROG.mark("think", "native");
        journal("think", "native", { model, q: q.slice(0, 60), think_chars: thinking.length });
      } catch (e) {
        out.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
      }
      ntBusy = false;
    });
  }

}
