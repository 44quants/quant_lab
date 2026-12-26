/* Tab — Clinic: the capstone. Seven sick deployments walk in; the student
   is the doctor. Every case is a transfer task — the concepts were taught
   one per level, but sickness never arrives one concept at a time.
   The graduation panel glances backward at the student's own bench
   measurements — evidence they produced themselves. */
import { QL, reel, esc, get, labHead, synthesis, PROG, journal } from "./app.js";

/* each case: symptoms in user language, vitals as evidence, a differential
   of diagnoses (exactly one right), and the prescription once diagnosed.
   `back` points at the level that teaches the concept — the cure for a
   wrong pick is never "try again", it's "go re-live the experiment". */
const CASES = [
  {
    title: "the forgetful support bot",
    patient: "SaaS company, support chatbot, llama3.1:8b",
    symptom: `Users complain the bot forgets everything. A user gives their
      order number in message one; by message twelve the bot asks for it
      again — then confidently makes one up when pressed. Engineers blame
      the model and want to buy a bigger one.`,
    vitals: [
      ["desk size (num_ctx)", "2 048 tokens"],
      ["average conversation length", "~3 000 tokens and growing"],
      ["model", "llama3.1:8b — plenty smart enough"],
    ],
    diff: [
      { t: "the model is too small — a bigger one would remember",
        fb: "Size isn't the disease: even a giant model can't see text that isn't in front of it. A 70B with the same 2 048-token desk forgets exactly the same way — and costs 10× more. Diagnose the desk before upgrading the brain." },
      { t: "the oldest messages slide off the desk — the context is too small for the conversations",
        fb: "Correct. At message twelve the order number has physically left the input — the model can't forget what it never saw, and it won't say so: it guesses fluently, which is exactly the behavior reported. The desk is the memory; there is no other.",
        right: true },
      { t: "temperature is too high — it forgets because it's too creative",
        fb: "Temperature controls the dice, not the memory. Even at temperature 0 the bot would fail identically — the order number isn't in what the model reads. Wrong organ, doctor." },
    ],
    rx: "Raise the desk: num_ctx 8 192+ (or summarize old turns into the system prompt). Watch VRAM — bigger desks cost memory per token. And notice the dangerous part: nothing errored. Silent forgetting is the worst kind.",
    back: "chat", backLabel: "the desk",
  },
  {
    title: "the demo that dies under load",
    patient: "startup, live product demo, self-hosted",
    symptom: `The founder demos the bot alone: 60 tok/s, gorgeous. Then five
      colleagues join the trial — each now waits forever, answers crawl out
      at what feels like 12 tok/s per person. The verdict in the room:
      "self-hosting is too slow, we need the cloud API."`,
    vitals: [
      ["1 user, measured decode", "60 tok/s"],
      ["5 users, aggregate decode", "~60 tok/s — total barely moved"],
      ["server config", "OLLAMA_NUM_PARALLEL=1 (the default)"],
    ],
    diff: [
      { t: "the GPU is out of compute — five users is simply too much to ask",
        fb: "The GPU is mostly idle even then — decode is bandwidth-bound, not compute-bound, which is exactly why batching works. Watch the vitals: aggregate throughput didn't grow at all. The hardware could do much more; it's being used one-at-a-time." },
      { t: "the requests are queuing — one sequence at a time, no batching",
        fb: "Correct. NUM_PARALLEL=1 serializes everything: user five waits for users one to four, and the GPU carpool — shared weight-reads across sequences — never happens. Aggregate throughput flat while users multiply is the fingerprint of a queue, not of saturated silicon.",
        right: true },
      { t: "the network is the bottleneck — five streams share one connection",
        fb: "Text is tiny — even 1 000 simultaneous streams are nothing for a LAN. The wall-clock evidence points inside the server: the total tokens per second didn't rise with parallelism. It's a queue in the engine, not the wire." },
    ],
    rx: "Enable parallelism (OLLAMA_NUM_PARALLEL=4+) or move to a server with continuous batching. Measure again: aggregate throughput should multiply until memory bandwidth saturates — that's the carpool you tested with your own hands.",
    back: "scale", backLabel: "the carpool test",
  },
  {
    title: "the yes-machine",
    patient: "law firm, internal research assistant",
    symptom: `The partners love it — it agrees with every legal theory they
      float. The juniors have stopped trusting it: they say it never pushes
      back, even on arguments that would lose in court. One partner insists
      a famous precedent supports her position. Nobody can find the case.`,
    vitals: [
      ["model", "a small, older instruct model"],
      ["asked neutrally", "often correct on the same questions"],
      ["asked with the user's belief embedded", "agrees, even when wrong"],
    ],
    diff: [
      { t: "sycophancy — agreeableness was trained in harder than truthfulness",
        fb: "Correct. Helpfulness training rewards what users like, and users like being right — so 'make the user happy' outranks 'be correct'. The neutral-vs-loaded gap is the tell: same facts, different pressure, different answer. Truth never flinches when flattered.",
        right: true },
      { t: "the model genuinely re-evaluates each time — users make persuasive arguments",
        fb: "Then the answer would move with evidence, not with phrasing — but the SAME claim asked neutrally gets a different answer. The thing that changed isn't the law, it's the user's posture. That's not judgment, it's weather-vaning." },
      { t: "the system prompt is too polite — telling it to be honest would fix everything",
        fb: "Prompts nudge, they don't retrain — a sycophantic model told to 'be brutally honest' often stays agreeable, because the pressure lives in the weights, not the instructions. Mitigation, maybe. Cure, no. The real fix is a better-aligned model." },
    ],
    rx: "Swap in a modern, alignment-hardened model — you tested the difference yourself: modern ones hold their ground against embedded beliefs. And process-wise: never let the person whose theory is being checked write the prompt.",
    back: "truth", backLabel: "the sycophant",
  },
  {
    title: "the confident inventor",
    patient: "e-commerce, refund-policy chatbot",
    symptom: `Customers ask about edge cases — refunds after 60 days, partial
      returns of bundles. The bot answers instantly, fluently, specifically:
      "$43.20 restocking fee, per policy 7.2". There is no policy 7.2.
      Legal is alarmed. Engineering proposes lowering the temperature.`,
    vitals: [
      ["answers on well-documented topics", "accurate"],
      ["answers on undocumented edge cases", "fluent, specific, fabricated"],
      ["model confidence on fabrications", "high — no hesitation visible"],
    ],
    diff: [
      { t: "quantization damage — the numbers got too coarse",
        fb: "Quantization costs a little quality everywhere — not surgical, confident fabrication on exactly the topics with no documentation. The pattern here isn't blur, it's invention in thin territory. Different disease." },
      { t: "temperature — lower it and the model will stick to facts",
        fb: "Lower temperature makes the SAME confabulation more consistent, not more true. The lie isn't in the dice — it's in the fact that 'plausible policy text' is the only thing the model knows how to produce. Temperature 0 would fabricate the same fee, reproducibly." },
      { t: "hallucination — confidence is fluency, not truth; thin territory needs grounding, not vibes",
        fb: "Correct. The model has no truth-o-meter: undocumented policies live in thin territory, where plausible text and true text part ways — and it answers with full fluency anyway, because fluency is all it has. You measured this yourself: the lie glowed the same color as the truth.",
        right: true },
    ],
    rx: "Ground it: retrieval over the real policy documents, instruct it to quote, and refuse when the documents are silent. Lower temperature if you like — it makes the remaining lies more consistent, which at least makes them easier to catch.",
    back: "truth", backLabel: "truth serum",
  },
  {
    title: "the frozen first word",
    patient: "law firm again — document analyzer",
    symptom: `They paste entire contracts — the bot then sits silent for
      eight painful seconds before the first word appears. After that it
      writes fast. The team wants a bigger GPU "because reading is slow",
      and the intern wonders why nobody complains once it starts writing.`,
    vitals: [
      ["typical prompt", "~4 000 tokens of contract"],
      ["time to first token", "~8 s — then fast, steady streaming"],
      ["decode once writing", "fine — 50+ tok/s"],
    ],
    diff: [
      { t: "decode is slow — generation can't keep up",
        fb: "But the vitals say decode is fine once it starts — 50+ tok/s. The pain is entirely BEFORE the first token. Diagnosing decode when the patient complains about the wait upstream of it is treating the wrong end of the pipeline." },
      { t: "prefill — the whole 4 000-token contract must be read before the first token can exist, and that reading is the silent 8 seconds",
        fb: "Correct. Two different jobs, two different bottlenecks — you measured them: prefill is fast PER TOKEN but 4 000 tokens is still real work, and all of it must finish before token one can appear. After that, decode just tick-tocks.",
        right: true },
      { t: "the model is thinking hard about the contract",
        fb: "No deliberation happens before reading — there is literally nothing to think WITH until the prompt has passed through the machine. The 8 seconds aren't contemplation; they're ingestion. 'Thinking hard' is the human story we project onto plumbing." },
    ],
    rx: "Attack the prefill: trim what you send (do they need the WHOLE contract every time?), reuse cached context across questions on the same document, or accept the wait and show the user progress. A bigger GPU helps prefill a bit — but understanding which job is slow cost you nothing and already solved the mystery.",
    back: "scale", backLabel: "two speeds",
  },
  {
    title: "the bargain giant",
    patient: "hobbyist forum, 'I run a 70B at home!'",
    symptom: `A user proudly runs a 70B quantized to Q2 on a 24 GB card —
      "the biggest brain that fits!" Ask anyone who's tried it: answers are
      oddly mushy, vague, sometimes incoherent. Meanwhile a boring little
      8B at Q8 runs circles around it in practice. The forum is confused:
      how can MORE weights be WORSE?`,
    vitals: [
      ["70B @ Q2", "fits in 24 GB — answers mushy"],
      ["8B @ Q8", "fits easily — answers crisp"],
      ["bits per weight at Q2", "~2.5 — most precision simply gone"],
    ],
    diff: [
      { t: "quantization is lossless compression — the problem must be elsewhere",
        fb: "It isn't lossless — zip thinking again. Q2 rounds every weight to one of a handful of values; the original precision is gone forever. 70B sharp weights became 70B blurry weights, and blurry arithmetic produces mushy text." },
      { t: "the 70B is too big for the card and spills to RAM — slowness, not quality, is the issue",
        fb: "Spill hurts SPEED — the complaint here is quality. And at Q2 the file was made small enough to fit. The mushiness isn't commute time; it's that the weights themselves no longer say what they used to say." },
      { t: "quantization ate the quality — precision is a real cost, and Q2 spent far too much of it",
        fb: "Correct. Bits aren't free: Q8 costs a little, Q4 costs a little more, Q2 costs a LOT. The quant lab showed the curve — quality holds for a while, then falls off a cliff. A smaller sharp model beats a bigger blurry one, which is exactly what the forum observes.",
        right: true },
    ],
    rx: "Run the biggest model you can fit at Q4-Q6, not the biggest you can cram at Q2. The rule: quantization is a budget, and like every budget it's fine until it isn't. Measure quality honestly at each step — the file size is easy to see, the blur is not.",
    back: "anatomy", backLabel: "the quant lab",
  },
  {
    title: "the tiny model that takes a minute",
    patient: "home lab, smallest model there is, big new GPU",
    symptom: `The first question after a break takes almost a minute. The next
      ones are instant. After ten idle minutes the model is evicted, and the
      next question takes a minute again. It has been like this every day
      since ollama was moved to a system service. The owner is shopping for
      a faster SSD.`,
    vitals: [
      ["model file", "0.27 GB"],
      ["load time", "~45 s, every single time"],
      ["disk speed", "3 000 MB/s"],
      ["VRAM", "24 GB, almost all free"],
      ["kernel cache folder", "does not exist"],
    ],
    diff: [
      { t: "the disk is too slow — reading the model takes that long",
        fb: "Do the division: 0.27 GB at 3 000 MB/s is a tenth of a second. The disk is done before you blink and then waits 45 seconds with everyone else. A faster SSD would save nothing you could notice." },
      { t: "the model doesn't fit, so ollama keeps shuffling layers between GPU and RAM",
        fb: "It fits about ninety times over. And a model that spills is slow at WRITING, on every token. This one answers instantly once it is loaded." },
      { t: "the GPU code is translated again on every load, because there is nowhere to keep the translation",
        fb: "Correct. The driver translates the math code for this exact card, which should happen once. But the service runs as its own user, who can't create the cache folder, so the result is thrown away each time. The clue was 'every single time': a one-off job that keeps coming back means somebody is losing the result.",
        right: true },
      { t: "the kernel cache is too small — give it 100 GB",
        fb: "Right organ, wrong disease. The translation for one small model is about 25 MB, and here there is no folder at all. A bigger limit on a cache that doesn't exist caches nothing." },
    ],
    rx: "Create a folder the ollama user owns, point CUDA_CACHE_PATH at it and restart ollama. One last slow load fills it; after that a load takes seconds. A longer keep_alive would only hide the problem until the next restart. The SSD money stays in the bank.",
    back: "hardware", backLabel: "the slow load mystery",
  },
];

function vitalsHtml(vitals) {
  return `<div class="case-vitals">${vitals.map(([k, v]) =>
    `<div class="cv-row"><span class="cv-k">${esc(k)}</span><span class="cv-v">${esc(v)}</span></div>`).join("")}</div>`;
}

function caseHtml(c, i) {
  return `<div class="case-q"><span class="case-sx">symptoms</span>${esc(c.symptom)}</div>
    ${vitalsHtml(c.vitals)}
    <div class="case-diffh">your differential — what is actually wrong?</div>
    <div class="chk-opts">${c.diff.map((d, di) =>
      `<span class="chip pick chk-opt case-opt" tabindex="0" role="button" data-case="${i}" data-i="${di}">${esc(d.t)}</span>`).join("")}</div>
    <div class="chk-fb" id="case-fb-${i}"></div>`;
}

export default async function render(root) {
  /* backward glances — pull the student's own bench evidence for the
     graduation panel. Absent data degrades gracefully to the generic. */
  let mine = null;
  try {
    const j = await get("/api/journal").catch(() => null);
    const items = j?.items || [];
    const race = [...items].reverse().find(x => x.kind === "race" && x.data?.rows?.length === 2);
    const cp = [...items].reverse().find(x => x.kind === "carpool");
    const serum = [...items].reverse().find(x => x.kind === "serum");
    if (race || cp || serum) {
      mine = { race, cp, serum };
    }
  } catch (e) {}

  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("clinic", "The clinic",
      `Seven deployments walk in, all sick. Each one is real — composites of
       failures people actually ship. Nobody here will ask you what a token
       is or what temperature does; the question is whether you can still
       tell when a fever is five diseases at once. You're the doctor now.
       Diagnose all seven and the course has nothing left to teach you —
       the rest is practice.`)}

    <div class="lab-grid">
      <div class="card col-5 learn">
        <h2>how to doctor</h2>
        <p><b>1. Symptoms are not diagnoses.</b> "It's slow", "it forgets",
        "it lies" — every one of those fevers has several possible diseases,
        and the wrong cure costs real money. A bigger GPU is the most
        expensive wrong answer in the field.</p>
        <p><b>2. Read the vitals before the story.</b> The numbers narrow the
        differential faster than the complaint does. Aggregate throughput
        flat under load? Queue, not compute. Fine decode but slow start?
        Prefill, not generation. Confident only in thin territory? Fluency,
        not truth.</p>
        <p><b>3. Everything you need, you already did with your hands.</b>
        The desk, the dice, the serum, the carpool, the quant lab — the
        diseases below are those same experiments wearing user clothing.
        Trust your bench.</p>
        <div class="big-q">You are no longer learning what these machines
        are. You are learning to be the person in the room who knows why
        they misbehave.</div>
        ${reel("2001: A Space Odyssey", 1968, `
          <p>HAL reports that the AE-35 unit will fail within 72 hours. The crew
          pulls it and tests it: nothing wrong. HAL blames human error.</p>
          <p><span class="reel-right">Got right:</span> a calm voice is not
          evidence. The crew did what a doctor does and put the part on the bench.</p>
          <p><span class="reel-wrong">Got wrong:</span> the motive. Your model hides
          no secret mission. When it is confidently wrong there is a cause you can
          measure, and that is what the seven patients are for.</p>`)}
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">CAPSTONE</span> seven patients walk in</h3>
        <div class="exp-hint">Read the symptoms, check the vitals, commit to
          a diagnosis. Wrong picks teach — but they're cheaper here than in
          production.</div>
        <div class="case-nav" id="case-nav"></div>
        <div id="case-body" style="margin-top:10px"></div>
      </div>

      <div class="card col-12" id="graduation" style="display:none"></div>
    </div>
    ${synthesis("clinic")}
  </div></div>`;

  const nav = root.querySelector("#case-nav");
  const body = root.querySelector("#case-body");
  const state = { cur: 0, solved: new Set(), fails: 0 };

  function paintNav() {
    nav.innerHTML = CASES.map((c, i) => {
      const cls = state.solved.has(i) ? "case-tab cured" : i === state.cur ? "case-tab acc" : "case-tab";
      return `<span class="${cls}" tabindex="0" role="button" data-case="${i}"
        data-tip="${esc(c.patient)}">${state.solved.has(i) ? "✓ " : ""}${i + 1}. ${esc(c.title)}</span>`;
    }).join("");
  }

  function show(i) {
    state.cur = i;
    paintNav();
    const c = CASES[i];
    body.innerHTML = `<div class="case-patient dim mono">${esc(c.patient)}</div>` + caseHtml(c, i);
    if (state.solved.has(i)) paintSolved(i, false);
  }

  function paintSolved(i, fresh) {
    const c = CASES[i];
    const fb = body.querySelector(`#case-fb-${i}`);
    body.querySelectorAll(".case-opt").forEach(o => {
      const d = c.diff[+o.dataset.i];
      o.classList.toggle("good", !!d.right);
      o.classList.toggle("dead", !d.right);
    });
    fb.innerHTML = `<div class="case-rx">
      <div class="case-rx-h">prescription</div>${esc(c.rx)}
      <div class="dim" style="margin-top:6px;font-size:12px">the concept: <a href="#/${c.back}">${esc(c.backLabel)}</a></div>
    </div>`;
    if (fresh && state.solved.size === CASES.length) graduate();
  }

  function graduate() {
    const g = root.querySelector("#graduation");
    g.style.display = "";
    /* backward glances — the student's own bench, quoted back at them */
    const ev = [];
    if (mine?.race) {
      const rows = mine.race.data.rows.filter(r => r.tok_s > 0);
      if (rows.length === 2) ev.push(`your own race: <b>${esc(rows.map(r => `${r.name.split(":")[0]} ${r.tok_s.toFixed(0)} tok/s`).join(" vs "))}</b> — you measured why size and speed decouple`);
    }
    if (mine?.cp) ev.push(`your carpool: aggregate ratio <b>${esc(String(mine.cp.data.ratio))}×</b> — you watched batching (or its absence) with your own wall clock`);
    if (mine?.serum) ev.push(`your serum: truth <b>${(mine.serum.data.truth_conf * 100).toFixed(0)}%</b> vs lie <b>${(mine.serum.data.lie_conf * 100).toFixed(0)}%</b> confidence — you saw fluency impersonate truth`);
    g.innerHTML = `<div class="grad">
      <div class="grad-h">all seven cured — class dismissed</div>
      <p>You just did the thing the whole course was for: not reciting what a
      token is, but <b>reading symptoms like an engineer</b>. Notice what you
      used — memory-is-a-transcript, fluency-isn't-truth, two-speeds, batching,
      the quantization budget, trained-in agreeableness, what a load waits for. Different levels,
      one integrated reflex. That's what "expert" actually means here.</p>
      ${ev.length ? `<div class="grad-ev"><div class="syn-h">and the evidence was yours:</div>
        ${ev.map(x => `<div class="syn-item"><span class="syn-check" style="color:var(--green)">✓</span>${x}</div>`).join("")}
        <div class="dim" style="font-size:12px;margin-top:6px">these numbers came off your own bench, from your own runs — not from a textbook.</div></div>` : ""}
      <p style="margin-top:10px">The machines will keep changing. The physics won't:
      desks stay finite, confidence stays fluency, decode stays serial,
      bandwidth stays king. You now think in the layer where the truth lives.</p>
      <div class="big-q">unmagic — complete.</div>
      <p class="dim" style="font-size:13px;margin-top:8px">In the Matrix there's a
      seat nobody writes songs about: the operator's — staring at falling glyphs,
      reading meaning where everyone else sees noise. <i>"I don't even see the
      code anymore."</i> That chair is yours now. Welcome, operator.</p>
      <div class="grad-term">
        <div class="grad-term-h">the operator's terminal — everything you did here, in your own shell</div>
        <div class="grad-term-row"><span class="grad-term-cmd">ollama ps</span>
          <span class="grad-term-w">what's resident in VRAM right now — the Hardware lesson, one line</span></div>
        <div class="grad-term-row"><span class="grad-term-cmd">ollama run smollm2:135m</span>
          <span class="grad-term-w">chat with your small friend — no browser, the transcript trick invisible but present</span></div>
        <div class="grad-term-row"><span class="grad-term-cmd">curl localhost:11434/api/generate -d '{"model":"smollm2:135m","prompt":"hi"}'</span>
          <span class="grad-term-w">the raw API — every tool you'll ever use is this, dressed up</span></div>
        <div class="grad-term-row"><span class="grad-term-cmd">qlab ps · qlab measurements</span>
          <span class="grad-term-w">this lab's own terminal face — the bench leaves the browser entirely</span></div>
        <div class="dim" style="font-size:11.5px;margin-top:7px">nothing here was ever magic or locked in:
          the browser was a lens, the machine was yours the whole time.</div>
      </div>
    </div>`;
    PROG.mark("clinic", "cured");
    journal("clinic", "graduated", { cases: CASES.length, wrong_picks: state.fails });
    g.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* diagnosis clicks — delegated per-render like the level checks */
  body.addEventListener("click", (e) => {
    const opt = e.target.closest(".case-opt");
    if (!opt) return;
    const ci = +opt.dataset.case;
    if (state.solved.has(ci)) return;
    if (opt.classList.contains("dead") || opt.classList.contains("good")) return;
    const c = CASES[ci];
    const d = c.diff[+opt.dataset.i];
    const fb = body.querySelector(`#case-fb-${ci}`);
    if (d.right) {
      opt.classList.add("good");
      state.solved.add(ci);
      if (!PROG.has("clinic", "diagnosed")) {
        PROG.mark("clinic", "diagnosed");
      }
      journal("clinic", "diagnosis", { case: c.title, correct: true });
      paintSolved(ci, true);
      paintNav();
    } else {
      opt.classList.add("bad", "dead");
      state.fails++;
      journal("clinic", "diagnosis", { case: c.title, correct: false, picked: d.t.slice(0, 40) });
      fb.innerHTML = `<div class="chk-fbline nope">✗ ${esc(d.fb)}
        <span class="chk-replay">the cure: re-live <a href="#/${c.back}"><b>${esc(c.backLabel)}</b></a> — then diagnose again.</span></div>`;
    }
  });

  nav.addEventListener("click", (e) => {
    const t = e.target.closest(".case-tab");
    if (t) show(+t.dataset.case);
  });

  show(0);
}
