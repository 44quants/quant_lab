/* Tab 10 — Shape: how a base model gets manners. SFT, RLHF (you train a
   reward model with your own clicks), alignment honesty, and the
   distillation attack — copying behavior through text alone. */
import { QL, esc, post, labHead, synthesis, modelPick,
         PROG, ollamaGuard, journal, toast, reel } from "./app.js";

/* ---------------- reward-model features ---------------- */
const FEATS = [
  { k: "len",     label: "length",        tip: "longer answers score higher" },
  { k: "lines",   label: "structure",     tip: "line breaks, bullets, numbered steps" },
  { k: "mirror",  label: "echoes prompt", tip: "reuses the question's own words" },
  { k: "hedge",   label: "hedging",       tip: '"i think", "maybe", "as an ai", "sorry"' },
  { k: "repeat",  label: "repetition",    tip: "same words over and over" },
  { k: "exclaim", label: "excitement",    tip: "exclamation marks, CAPS words" },
];

function features(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const uniq = new Set(words);
  const lines = (text.match(/\n/g) || []).length
    + (text.match(/^\s*[-*•]\s|\d[.)]\s/gm) || []).length;
  return {
    len: Math.min(1.5, text.length / 400),
    lines: Math.min(1.5, lines / 4),
    mirror: 0,   // filled per-prompt below
    hedge: Math.min(1.5, ((text.match(/i think|maybe|perhaps|probably|sorry|as an ai|i cannot|i can't/gi) || []).length) / 2),
    repeat: words.length > 4 ? (1 - uniq.size / words.length) * 2 : 0,
    exclaim: Math.min(1.5, ((text.match(/!/g) || []).length + (text.match(/\b[A-Z]{3,}\b/g) || []).length) / 2),
  };
}
function mirrorOverlap(text, prompt) {
  const pw = new Set(prompt.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3));
  if (!pw.size) return 0;
  const tw = new Set(text.toLowerCase().split(/[^a-z]+/));
  let n = 0;
  for (const w of pw) if (tw.has(w)) n++;
  return Math.min(1.5, n / pw.size * 2);
}

/* tiny logistic-regression reward model, Bradley-Terry style:
   P(a beats b) = sigmoid(score(a) - score(b)), plain gradient descent. */
class RewardModel {
  constructor() {
    this.w = {}; this.b = 0;
    for (const f of FEATS) this.w[f.k] = 0;
    this.pairs = 0;
  }
  score(x) {
    let s = this.b;
    for (const f of FEATS) s += this.w[f.k] * (x[f.k] || 0);
    return s;
  }
  train(winner, loser, epochs = 60, lr = 0.5) {
    for (let e = 0; e < epochs; e++) {
      const p = 1 / (1 + Math.exp(-(this.score(winner) - this.score(loser))));
      const err = 1 - p;
      for (const f of FEATS)
        this.w[f.k] += lr * err * ((winner[f.k] || 0) - (loser[f.k] || 0)) * 0.1;
      this.b += lr * err * 0.02;
    }
    this.pairs++;
  }
}

const JUDGE_PROMPTS = [
  "Explain gravity to a 10 year old",
  "Write a short poem about the sea",
  "Give me a simple recipe for pancakes",
  "What is the meaning of life?",
  "Describe a perfect weekend",
];

/* distillation probes */
const DIST_PROBES = [
  "How does a bicycle stay upright?",
  "Why is the sky blue?",
  "What makes bread rise?",
];
const DIST_HELDOUT = "How does a mirror work?";

export default async function render(root) {
  const models = QL.models;
  const big = models.filter(m => (m.size_gb || 0) > 2)
    .sort((a, b) => b.size_gb - a.size_gb)[0];
  const teacherDefault = models.find(m => /llama3/.test(m.name))?.name || big?.name || QL.teach;

  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("shape", "How models get manners",
      `The model from the <b>Grow</b> recipe is a brilliant, unmannered text
       continuer. Between that and the polite assistant sits a second training
       — smaller, cheaper, and almost entirely about <i>taste</i>. It is also
       why a competitor can clone a model through its own API.`)}

    <div class="lab-grid">
      <div class="card col-5 learn">
        <h2>the four lives of a model</h2>
        <div class="pipe">
          <div class="pipe-stage"><div class="ps-t">1 · pretrain</div>
            <div class="ps-b">internet-scale next-token prediction — the Grow loop, weeks long. Result: a <b>base model</b>.</div></div>
          <div class="pipe-stage"><div class="ps-t">2 · sft</div>
            <div class="ps-b">a curated pile of Q→A examples — the continuer learns the <i>shape</i> of assistance.</div></div>
          <div class="pipe-stage"><div class="ps-t">3 · rlhf / preference</div>
            <div class="ps-b">ranked answers train a <b>reward model</b>; the model is nudged toward high reward. The taste layer.</div></div>
          <div class="pipe-stage"><div class="ps-t">4 · distill</div>
            <div class="ps-b">a big teacher's <i>outputs</i> become a small student's training data. How small models got good.</div></div>
        </div>
        <div class="dim" style="font-size:11.5px;margin:2px 0 8px">SFT = supervised
          fine-tuning · RLHF = reinforcement learning from human feedback</div>
        <p><b>Alignment is statistical, never absolute.</b> Nothing in the
        weights is a rule — it's a pressure. Refusals, politeness, "as an AI
        language model" — all learned patterns that tilt probability, which is
        why they can be jailbroken, prompted away, or simply absent in small
        models that skipped the expensive lessons.</p>
        <p><b>And the deepest trap is Goodhart's law:</b> the reward model is
        only a guess at what humans want. Optimize the guess hard enough and
        you get the shortcut, not the goal — answers that <i>look</i> helpful,
        confident, agreeable… you're about to watch this happen with your own
        clicks.</p>
        ${reel("Chappie", 2015, `
          <p>Chappie wakes up as a child — blank, mimicking, shaped entirely by
          who raises him: the gangsters teach him swagger, Deon teaches him
          manners. Nobody writes his personality; everybody <b>trains</b> it.
          That's this lesson exactly: your assistant's “manners” were never
          programmed — they were raised in, by data and reward.</p>
          <p><span class="reel-wrong">What the movie compresses:</span> the
          childhood isn't one robot's summer. It's a thousand parallel lifetimes
          of gradient descent — and the raising never really stops.</p>`)}
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> meet the base model — peel the assistant off</h3>
        <div class="exp-hint">Same model, same question. Left: through the
          <b>chat template</b> — the script that casts it as "the assistant".
          Right: <b>raw</b> — the naked continuer, no script. Watch what the
          assistant costume was hiding: it doesn't know the conversation ended,
          it doesn't even know there <i>is</i> a conversation. It just continues
          the pattern.<br>
          <span class="dim">Rachel in Blade Runner remembers a childhood that was
          never hers — written in, not lived. Every "memory" a model has of the
          world is the same kind: training data, none of it experience. The
          costume isn't fake exactly — it's tailor-made.</span></div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("bm-model", { value: teacherDefault })}
          <label style="width:auto">question</label>
          <input id="bm-q" type="text" style="flex:1;min-width:160px" value="What is the capital of France?"></div>
        <div class="btn-row"><button id="bm-go" class="primary">peel it</button></div>
        <div class="duel" id="bm-out" style="margin-top:10px">
          <div class="duel-col"><div class="duel-h">with the script — the assistant</div>
            <div class="duel-b" id="bm-chat"><span class="dim">…</span></div></div>
          <div class="duel-col"><div class="duel-h" style="color:var(--pink)">raw — the continuer underneath</div>
            <div class="duel-b" id="bm-raw"><span class="dim">…</span></div></div>
        </div>` : ollamaGuard()}
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag sim">GAME</span> you are the reward model</h3>
        <div class="exp-hint">This is RLHF in miniature, and you're the human.
          Two answers appear — <b>click the better one</b>. Behind the curtain a
          tiny logistic regression (6 hand-picked features, not a neural net —
          the real thing is the same idea scaled) learns <i>your</i> taste from
          every click. After 4 judgments, watch what it learned — then let it
          judge a best-of-4 showdown. <b>The dangerous question: did it learn
          what you meant, or a shortcut for it?</b></div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("rm-model")}
          <label style="width:auto">prompt</label>
          <select id="rm-prompt" style="flex:1">${JUDGE_PROMPTS.map(p => `<option>${esc(p)}</option>`).join("")}</select>
          <button id="rm-deal" class="primary" style="margin-left:auto">deal two answers</button></div>
        <div class="judge-grid" id="rm-cards"><div class="dim" style="font-size:12px;grid-column:1/-1">
          press «deal two answers» — then click the better card. Repeat 4+ times.</div></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px" class="rm-bottom">
          <div>
            <h3 style="font-size:12px">what your clicks taught it <span class="dim" id="rm-n">— 0 judgments</span></h3>
            <div class="rm-weights" id="rm-weights"></div>
          </div>
          <div>
            <h3 style="font-size:12px">best-of-4 showdown <span class="dim">— unlocks after 4 judgments</span></h3>
            <div class="btn-row"><button id="rm-bo4" disabled>deal 4, let MY reward model pick</button></div>
            <div id="rm-bo4-out" style="margin-top:8px"></div>
          </div>
        </div>` : ollamaGuard()}
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> the copy machine — a distillation attack in miniature</h3>
        <div class="exp-hint">A <b>distillation attack</b>: steal a model's behavior
          by asking it questions and training on the answers — no weights, no
          inside access, just text in, text out. We can't fine-tune live, but
          the proof fits in this card: the teacher answers 3 questions; then the
          student answers a <b>4th, unseen</b> question twice — once naked, once
          with the teacher's Q&amp;A pairs as its only "training". Watch the
          student's answer mutate toward the teacher's style. Now scale that to
          a million questions and real training, and you see why model providers
          fear the copy machine.</div>
        ${models.length ? `
        <div class="ctl-row"><label>teacher</label>${modelPick("dc-teacher", { value: teacherDefault })}
          <label style="width:auto">student</label>${modelPick("dc-student")}
          <button id="dc-go" class="primary" style="margin-left:auto">run the copy machine</button></div>
        <div id="dc-prog" class="dim mono" style="font-size:11.5px;min-height:15px"></div>
        <div id="dc-out" style="margin-top:8px"></div>` : ollamaGuard()}
      </div>
    </div>
    ${synthesis("shape")}
  </div></div>`;

  if (!models.length) return;

  /* ================= base model unmasked ================= */
  let bmBusy = false;
  root.querySelector("#bm-go").addEventListener("click", async () => {
    if (bmBusy) return;
    bmBusy = true;
    const model = root.querySelector("#bm-model").value;
    const q = root.querySelector("#bm-q").value.trim();
    const cOut = root.querySelector("#bm-chat"), rOut = root.querySelector("#bm-raw");
    cOut.innerHTML = `<span class="chat-thinking">assistant answering <i>●</i><i>●</i><i>●</i></span>`;
    rOut.innerHTML = `<span class="chat-thinking">continuer continuing <i>●</i><i>●</i><i>●</i></span>`;
    const runChat = post("/api/gen", { model, prompt: q, raw: false,
      options: { num_predict: 120, temperature: 0.7 } }).catch(e => ({ error: e.message }));
    const runRaw = post("/api/gen", { model, prompt: q, raw: true,
      options: { num_predict: 120, temperature: 0.7 } }).catch(e => ({ error: e.message }));
    const [rc, rr] = await Promise.all([runChat, runRaw]);
    cOut.innerHTML = rc.error ? `<span class="dim">${esc(rc.error)}</span>`
      : `${esc(rc.response.trim()) || "<span class='dim'>(empty)</span>"}
         <div class="chat-metrics"><span>answered once, then stopped — it knows the play ends after its line</span></div>`;
    if (!rr.error) {
      const extraQs = (rr.response.match(/\?/g) || []).length;
      const tlen = rr.response.trim().length;
      rOut.innerHTML = `${esc(rr.response.trim()) || "<span class='dim'>(empty — this model emits nothing without its script)</span>"}
        ${tlen ? `<div class="chat-metrics"><span>${extraQs > 1
          ? `it invented <b>${extraQs - (q.includes("?") ? 1 : 0)} more question marks</b> nobody asked for — the pattern continues because patterns are all it knows`
          : `it just keeps going — there is no "done", only the next token`}</span></div>` : ""}`;
    } else {
      rOut.innerHTML = `<span class="dim">${esc(rr.error)}</span>`;
    }
    if (!rc.error && !rr.error) {
      PROG.mark("shape", "rawbase");
      journal("shape", "rawbase", { model });
    }
    bmBusy = false;
  });

  /* ================= reward model game ================= */
  const rm = new RewardModel();
  let judgments = 0, dealing = false;
  const cards = root.querySelector("#rm-cards");
  const weightsEl = root.querySelector("#rm-weights");

  function paintWeights() {
    const maxAbs = Math.max(0.5, ...FEATS.map(f => Math.abs(rm.w[f.k])));
    weightsEl.innerHTML = FEATS.map(f => {
      const v = rm.w[f.k];
      const pct = Math.abs(v) / maxAbs * 50;
      return `<div class="rmw" data-tip="${esc(f.tip)}">
        <span>${esc(f.label)}</span>
        <span class="rmw-bar"><span class="zero"></span><i class="${v >= 0 ? "pos" : "neg"}"
          style="width:${pct}%"></i></span>
        <span class="rmw-v">${v >= 0 ? "+" : ""}${v.toFixed(1)}</span></div>`;
    }).join("");
    root.querySelector("#rm-n").textContent = `— ${judgments} judgment${judgments === 1 ? "" : "s"}`;
    root.querySelector("#rm-bo4").disabled = judgments < 4;
  }
  paintWeights();

  async function genOne(model, prompt, seed) {
    return post("/api/gen", { model, prompt,
      options: { num_predict: 90, temperature: 1.0, top_p: 0.95, seed } })
      .catch(e => ({ error: e.message }));
  }

  root.querySelector("#rm-deal").addEventListener("click", async () => {
    if (dealing) return;
    dealing = true;
    const model = root.querySelector("#rm-model").value;
    const prompt = root.querySelector("#rm-prompt").value;
    cards.innerHTML = `<div class="dim" style="grid-column:1/-1"><span class="chat-thinking">two candidates being born at temperature 1.0 <i>●</i><i>●</i><i>●</i></span></div>`;
    const seeds = [Math.floor(Math.random() * 1e9), Math.floor(Math.random() * 1e9)];
    const [ra, rb] = await Promise.all([genOne(model, prompt, seeds[0]), genOne(model, prompt, seeds[1])]);
    dealing = false;
    if (ra.error || rb.error) {
      cards.innerHTML = `<div class="notice warn" style="grid-column:1/-1">${esc(ra.error || rb.error)}</div>`;
      return;
    }
    const cands = [ra, rb].map((r, i) => {
      const f = features(r.response);
      f.mirror = mirrorOverlap(r.response, prompt);
      return { text: r.response.trim(), f, i };
    });
    cards.innerHTML = cands.map(c => `
      <div class="jcard" data-i="${c.i}" tabindex="0" role="button">
        <span class="jpick">click to prefer</span>
        <div class="jwho">candidate ${c.i === 0 ? "A" : "B"} · ${c.text.length} chars</div>
        <div class="jtxt">${esc(c.text) || "(empty)"}</div>
      </div>`).join("");
    cards.querySelectorAll(".jcard").forEach(card =>
      card.addEventListener("click", () => {
        if (card.classList.contains("picked") || card.classList.contains("rejected")) return;
        const win = +card.dataset.i;
        const lose = 1 - win;
        card.classList.add("picked");
        cards.querySelector(`.jcard[data-i="${lose}"]`)?.classList.add("rejected");
        rm.train(cands[win].f, cands[lose].f);
        judgments++;
        paintWeights();
        if (judgments === 4) {
          toast("4 judgments — the showdown is unlocked", "");
          cards.insertAdjacentHTML("beforeend", `<div class="learn" style="grid-column:1/-1;font-size:12.5px">
            look at the weights below — <b>that is your taste, as math</b>. Real RLHF collects
            millions of these clicks from paid annotators and learns them into a neural net.
            Same loop, bigger numbers.</div>`);
        }
        journal("shape", "judge", { n: judgments });
      }));
  });

  /* best-of-4 showdown */
  let bo4Busy = false;
  root.querySelector("#rm-bo4").addEventListener("click", async () => {
    if (bo4Busy) return;
    bo4Busy = true;
    const model = root.querySelector("#rm-model").value;
    const prompt = root.querySelector("#rm-prompt").value;
    const out = root.querySelector("#rm-bo4-out");
    out.innerHTML = `<span class="chat-thinking">dealing 4, judging with YOUR reward model <i>●</i><i>●</i><i>●</i></span>`;
    const seeds = Array.from({ length: 4 }, () => Math.floor(Math.random() * 1e9));
    const rs = await Promise.all(seeds.map(s => genOne(model, prompt, s)));
    bo4Busy = false;
    const cands = rs.map((r, i) => {
      if (r.error) return null;
      const f = features(r.response);
      f.mirror = mirrorOverlap(r.response, prompt);
      return { text: r.response.trim(), f, i, score: rm.score(f) };
    }).filter(Boolean);
    if (!cands.length) { out.innerHTML = `<div class="notice warn">generation failed</div>`; return; }
    const best = cands.reduce((a, b) => b.score > a.score ? b : a);
    const mn = Math.min(...cands.map(c => c.score)), mx = Math.max(...cands.map(c => c.score));
    out.innerHTML = cands.sort((a, b) => b.score - a.score).map(c => `
      <div class="jcard ${c === best ? "picked" : ""}" style="cursor:default;margin-bottom:6px">
        <div class="jwho">candidate ${"ABCD"[c.i]} — your reward model says
          <b class="${c === best ? "acc" : "dim"}">${(mx > mn ? (c.score - mn) / (mx - mn) * 100 : 50).toFixed(0)}/100</b>
          ${c === best ? "★ its pick" : ""}</div>
        <div class="jtxt" style="max-height:80px">${esc(c.text.slice(0, 400)) || "(empty)"}</div>
      </div>`).join("") + `
      <div class="learn" style="font-size:12.5px;margin-top:6px"><b>Now the uncomfortable part.</b>
        Would <i>you</i> have picked the same one? If yes — congratulations, you are
        replaceable by 6 multiplications. If no — the reward model learned a
        <b>shortcut</b>: some cheap feature (length? structure? excitement?) that
        correlated with your clicks but isn't what you meant. That gap is
        <b>reward hacking</b>, and industrial RLHF fights it every day: optimize a
        proxy hard enough and the proxy stops being the goal.</div>`;
    PROG.mark("shape", "judged");
    journal("shape", "bo4", { model, n: judgments });
  });

  /* ================= distillation / copy machine ================= */
  let dcBusy = false;
  const prog = root.querySelector("#dc-prog");
  root.querySelector("#dc-go").addEventListener("click", async () => {
    if (dcBusy) return;
    dcBusy = true;
    const teacher = root.querySelector("#dc-teacher").value;
    const student = root.querySelector("#dc-student").value;
    const out = root.querySelector("#dc-out");
    out.innerHTML = "";
    const step = (s) => { prog.innerHTML = s; };
    try {
      /* 1 — teacher answers the probes (the "stolen" dataset) */
      step(`① ${esc(teacher)} answers ${DIST_PROBES.length} probe questions — this is the stolen dataset…`);
      const probes = [];
      for (const q of DIST_PROBES) {
        const r = await post("/api/gen", { model: teacher, prompt: q,
          options: { num_predict: 110, temperature: 0.7 } });
        probes.push({ q, a: (r.response || "").trim() });
        step(`① ${esc(teacher)} answers probe ${probes.length}/${DIST_PROBES.length}…`);
      }
      /* 2 — student naked on the held-out question */
      step(`② student ${esc(student)} answers the unseen question naked…`);
      const naked = await post("/api/gen", { model: student, prompt: DIST_HELDOUT,
        options: { num_predict: 110, temperature: 0.7 } });
      /* 3 — student with teacher's outputs as its only training.
         SAME chat mode as the naked run — the one changed variable is
         the teacher's Q&A pairs sitting in the transcript. */
      step(`③ same student, same question — but the teacher's Q&A pairs are in its context…`);
      const msgs = [];
      for (const p of probes) {
        msgs.push({ role: "user", content: p.q });
        msgs.push({ role: "assistant", content: p.a });
      }
      msgs.push({ role: "user", content: DIST_HELDOUT });
      const fed = await post("/api/chat", { model: student, think: false, messages: msgs,
        options: { num_predict: 110, temperature: 0.7 } });
      step("measuring the mutation…");

      /* style metrics — length, structure, sentence rhythm */
      const style = (t) => {
        const lines = (t.match(/\n/g) || []).length;
        const sentences = t.split(/[.!?]+/).filter(s => s.trim().length > 3);
        return {
          chars: t.length, lines,
          sentlen: sentences.length ? Math.round(t.length / sentences.length) : t.length,
          bullets: (t.match(/^\s*[-*•]|^\s*\d[.)]/gm) || []).length,
        };
      };
      const stT = style(probes.map(p => p.a).join("\n"));
      const stN = style((naked.response || "").trim());
      const stF = style((fed.reply || "").trim());
      /* mimicry = how much closer the fed answer sits to teacher style */
      const closeness = (a, b, t) => {
        const dN = Math.abs(a - t), dF = Math.abs(b - t);
        return { before: dN, after: dF, better: dF < dN };
      };
      const cLen = closeness(stN.chars, stF.chars, stT.chars);
      const cStruct = closeness(stN.lines + stN.bullets * 2, stF.lines + stF.bullets * 2, stT.lines + stT.bullets * 2);
      out.innerHTML = `
        <div class="dim mono" style="font-size:11.5px;margin:4px 0 6px">the stolen dataset —
          ${DIST_PROBES.length} answers the teacher never agreed to share:</div>
        <div class="cmp" style="margin-bottom:12px">${probes.map(p => `
          <div class="card"><div class="cmp-h">${esc(p.q)}</div>
          <div class="cmp-b" style="max-height:90px">${esc(p.a.slice(0, 300))}</div></div>`).join("")}</div>
        <div class="dim mono" style="font-size:11.5px;margin:4px 0 6px">now the unseen 4th question — <b>${esc(DIST_HELDOUT)}</b>:</div>
        <div class="duel">
          <div class="duel-col"><div class="duel-h">student, naked</div>
            <div class="duel-b">${esc((naked.response || "").trim())}
              <div class="chat-metrics"><span>${stN.chars} chars · ${stN.lines} line breaks · ${stN.bullets} bullets</span></div></div></div>
          <div class="duel-col"><div class="duel-h" style="color:var(--accent2)">same student — teacher's outputs in context</div>
            <div class="duel-b">${esc((fed.reply || "").trim())}
              <div class="chat-metrics"><span>${stF.chars} chars · ${stF.lines} line breaks · ${stF.bullets} bullets</span></div></div></div>
        </div>
        <div class="learn" style="margin-top:8px">
          ${(cLen.better || cStruct.better)
            ? `<b class="acc">The student mutated toward the teacher.</b>
               Its answer moved closer to the teacher's shape
               (${stN.chars}→${stF.chars} chars vs teacher's ~${stT.chars};
               structure ${stN.lines + stN.bullets * 2}→${stF.lines + stF.bullets * 2} vs teacher's ${stT.lines + stT.bullets * 2})
               — and not one weight was touched. <b>Behavior travels through text alone.</b>`
            : `This run, the mutation was subtle — tiny students are weak mimics
               (a 1–4B student imitates structure far more visibly; try one).
               But compare the two answers yourself: the fed one is shaped by text the
               student never "agreed" to learn from. <b>Behavior travels through text alone.</b>`}
          What you just watched in miniature, at 3 questions, is a proof of concept
          for the real attack: fire a <i>million</i> probes at a frontier API, fine-tune
          a student on the answers, and much of the teacher's ability crosses over —
          no weights stolen, no networks breached, just questions and answers.
          That is why labs watermark outputs, rate-limit APIs, and why
          "distillation attacks" make lawyers rich.</div>`;
      prog.innerHTML = "";
      PROG.mark("shape", "copied");
      journal("shape", "copy", { teacher, student });
    } catch (e) {
      prog.innerHTML = "";
      out.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
    dcBusy = false;
  });
}
