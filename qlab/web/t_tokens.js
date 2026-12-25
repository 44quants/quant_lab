/* Tab 2 — Tokens: text → numbers, and the model's one-chunk-at-a-time guess. */
import { QL, esc, h, post, fmt, labHead, synthesis, modelPick, probBars,
         PROG, ollamaGuard, journal, toast, getArch, deeper, predictHTML,
         wirePredict } from "./app.js";

/* illustrative tokenizer — NOT the real vocab (that lives inside the model
   file). Greedy longest-match over a small list of common chunks; falls back
   to single characters. Clearly labeled as a cartoon of real BPE. */
const ILLUS = [
  " the", " you", "ing", "tion", " and", " a ", " of", " to", " is", " are",
  "in", "ion", "er", "ed", "es", " I ", " it", "that", "this", "with",
  "for", "not", "was", "on", "as", "at", "be", "or", "an", "un", "re",
  " AI", " model", " learn", " token", "number", "Paris", "France",
];

function illusTokens(text) {
  const out = [];
  let s = text;
  while (s) {
    let best = "";
    for (const w of ILLUS)
      if (s.startsWith(w) && w.length > best.length) best = w;
    if (!best) {
      /* longest alphanumeric/word run not in vocab → break at ~4 chars */
      const m = s.match(/^(\S{1,4}|\s+|.)/);
      best = m ? m[0] : s[0];
    }
    out.push(best);
    s = s.slice(best.length);
  }
  return out;
}

export default async function render(root) {
  const models = QL.models;
  let vocab = 0;
  if (QL.teach) {
    try { vocab = (await getArch(QL.teach)).vocab || 0; }
    catch (e) {}
  }
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("tokens", "Tokens",
      `Models can't read. Text is first chopped into <b>tokens</b> — chunks a few
       letters long — and each chunk is just an <b>id number</b>. Everything the
       model does, it does to numbers.`)}

    <div class="lab-grid">
      <div class="card col-7 learn">
        <h2>the pipeline</h2>
        <div class="svg-scroll"><svg class="lab-svg" viewBox="0 0 560 92" role="img">
          <defs><marker id="arr" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 z" fill="#5f6b80"/></marker></defs>
          <rect x="6" y="22" width="104" height="44" rx="8" class="nnode"/>
          <text x="58" y="41" text-anchor="middle" class="svg-big">"Paris is"</text>
          <text x="58" y="56" text-anchor="middle" class="svg-cap">raw text</text>
          <line x1="114" y1="44" x2="138" y2="44" class="wire" marker-end="url(#arr)"/>
          <rect x="140" y="10" width="130" height="68" rx="8" class="nnode"/>
          <text x="205" y="30" text-anchor="middle" class="svg-label">tokenize</text>
          <text x="205" y="48" text-anchor="middle" class="svg-big">5239 · 374</text>
          <text x="205" y="64" text-anchor="middle" class="svg-cap">chunk → id</text>
          <line x1="274" y1="44" x2="298" y2="44" class="wire" marker-end="url(#arr)"/>
          <rect x="300" y="10" width="130" height="68" rx="8" class="nnode lit"/>
          <text x="365" y="30" text-anchor="middle" class="svg-label">the model</text>
          <text x="365" y="48" text-anchor="middle" class="svg-big">× math</text>
          <text x="365" y="64" text-anchor="middle" class="svg-cap">weights</text>
          <line x1="434" y1="44" x2="458" y2="44" class="wire" marker-end="url(#arr)"/>
          <rect x="460" y="22" width="94" height="44" rx="8" class="nnode"/>
          <text x="507" y="41" text-anchor="middle" class="svg-big">"great"</text>
          <text x="507" y="56" text-anchor="middle" class="svg-cap">next token</text>
        </svg></div>
        <p>A token is usually <b>¾ of a word</b> in English — common words are one
        token, rare words split into pieces. The model's vocabulary is a fixed
        list${vocab ? ` — <b>${fmt.num(vocab)} entries</b> in ${esc(QL.teach || "your model")}` : ""} —
        and each entry maps to an <b>id</b> and an <b>embedding vector</b>
        (a row of numbers meaning "what this chunk smells like").</p>
        <p>That's why "how many r's in strawberry" trips chatbots — the model
        never sees letters, only chunks like <span class="w">"straw" + "berry"</span>.</p>
        <p class="dim">One more surprise: meanings end up arranged like a map —
        similar words become nearby arrows in number-space. Nobody designed
        that map; training arranged it.</p>
        ${deeper("the famous word arithmetic — king − man + woman ≈ queen", `
          <p>Because the arrows carry meaning, you can do <b>arithmetic</b> on them.
          Take the arrow for <i>king</i>, subtract the arrow for <i>man</i>
          (removing the "male" part), add the arrow for <i>woman</i> — and the
          closest arrow to the result is <i>queen</i>:</p>
          <div class="math">vec("king") − vec("man") + vec("woman") ≈ vec("queen")</div>
          <p>No symbol table, no dictionary — gender, royalty, tense, pluralness
          all became <b>directions</b> in a few thousand dimensions, because
          predicting text is easier when the map is organized that way. This is
          why "embeddings" power search and RAG: nearby arrows mean similar
          meaning, and "nearby" is a measurement, not an opinion.</p>`)}
      </div>

      <div class="card col-5 exp">
        <h3><span class="exp-tag sim">CARTOON</span> slice it yourself</h3>
        <div class="exp-hint">A toy splitter — a cartoon of real BPE (byte-pair encoding, the algorithm real tokenizers use). Count the
          chunks vs characters — then try to break it: emoji, a word in
          another alphabet, a very long compound. Real tokenizers chop those
          even stranger — an emoji is often several tokens, because tokens
          are bytes patterns, not characters.</div>
        <textarea id="tok-in" rows="3" style="width:100%"
          placeholder="type a sentence…">AI is not magic — it's tokens all the way down.</textarea>
        <div class="tok-flow" id="tok-out" style="margin-top:10px"></div>
        <div class="dim mono" id="tok-stats" style="font-size:11.5px;margin-top:8px"></div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> watch the model guess the next token</h3>
        <div class="exp-hint">Real run: the prompt goes in as real token ids, the model
          answers one token at a time, and it <b>reports what else it almost said</b>
          (its log-probabilities — how sure it was about each option). Click a
          produced token — the bars show the alternatives it weighed.</div>
        ${models.length ? `
        <div class="ctl-row">
          <label>model</label>${modelPick("g-model")}
          <label style="width:auto">prompt</label>
          <input id="g-prompt" type="text" style="flex:2;min-width:200px" value="The capital of France is">
        </div>
        <div class="presets" id="g-presets">
          <span class="chip pick" tabindex="0" role="button">The capital of France is</span>
          <span class="chip pick" tabindex="0" role="button">Water is made of hydrogen and</span>
          <span class="chip pick" tabindex="0" role="button">The best programming language is</span>
          <span class="chip pick" tabindex="0" role="button">Twinkle twinkle little</span>
          <span class="chip pick" tabindex="0" role="button">The color of the number seven is</span>
        </div>
        <div class="btn-row">
          <button id="g-run" class="primary">run it — show token ids + guesses</button>
        </div>
        <div id="g-res" style="margin-top:12px"></div>` : ollamaGuard()}
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> the letter trick — catch it blind</h3>
        <div class="exp-hint">You just saw it: the model never reads <b>letters</b>,
          only chunks. So catch it — ask it to count a letter inside a word, then
          look at what it actually saw (the chunks below its answer).</div>
        ${models.length ? `
        <div class="ctl-row"><label>model</label>${modelPick("lc-model")}
          <label style="width:auto">word</label>
          <input id="lc-word" type="text" style="width:130px" value="strawberry" autocomplete="off">
          <label style="width:auto">letter</label>
          <input id="lc-letter" type="text" style="width:44px" value="r" maxlength="1" autocomplete="off">
        </div>
        <div class="presets" id="lc-presets">
          <span class="chip pick" tabindex="0" role="button" data-w="strawberry" data-l="r">strawberry · r</span>
          <span class="chip pick" tabindex="0" role="button" data-w="mississippi" data-l="s">mississippi · s</span>
          <span class="chip pick" tabindex="0" role="button" data-w="banana" data-l="a">banana · a</span>
          <span class="chip pick" tabindex="0" role="button" data-w="hippopotamus" data-l="p">hippopotamus · p</span>
          <span class="chip pick" tabindex="0" role="button" data-w="unbelievable" data-l="e">unbelievable · e</span>
        </div>
        ${predictHTML("lc-pred",
          "before you ask: the model never sees letters — only chunks. Will it count them correctly?",
          ["yes — it can read the word fine",
           "no — it's blindfolded, it will guess"])}
        <div class="btn-row">
          <button id="lc-go" class="primary" disabled>ask it to count the letters</button>
        </div>
        <div id="lc-res" style="margin-top:12px"></div>` : ollamaGuard()}
      </div>
    </div>
    ${synthesis("tokens")}
  </div></div>`;

  /* ---- illustrative tokenizer ---- */
  const tin = root.querySelector("#tok-in");
  const tout = root.querySelector("#tok-out");
  const tstats = root.querySelector("#tok-stats");
  const COLORS = 6;
  let sliced_once = false;
  const SLICE_CAP = 400;   // don't explode the DOM on a giant paste
  function slice(mark = false) {
    const text = tin.value;
    const toks = illusTokens(text.slice(0, SLICE_CAP));
    tout.innerHTML = "";
    toks.forEach((t, i) => {
      const c = h(`<span class="tok c${i % COLORS}" data-tip="illustrative chunk #${i + 1} — length ${t.length}">${esc(t) || "␣"}</span>`);
      tout.appendChild(c);
    });
    tstats.innerHTML = `<div>${text.length} chars → <b class="acc">${toks.length} chunks</b>
      ${text.length > SLICE_CAP ? `· <span class="dim">(only the first ${SLICE_CAP} shown)</span>` : ""}</div>
      <div class="dim">real tokenizers learn the vocabulary from data, same way models learn weights</div>`;
    if (mark && text.length > 4) PROG.mark("tokens", "sliced", true);
  }
  tin.addEventListener("input", () => { sliced_once = true; slice(true); });
  slice();

  if (!models.length) return;

  /* ---- real guess ---- */
  root.querySelectorAll("#g-presets .chip").forEach(c =>
    c.addEventListener("click", () => {
      root.querySelector("#g-prompt").value = c.textContent.trim();
    }));

  const res = root.querySelector("#g-res");
  let running = false;
  async function guess() {
    if (running) return;
    const model = root.querySelector("#g-model").value;
    const prompt = root.querySelector("#g-prompt").value.trim();
    if (!prompt) { toast("type a prompt first", "warn"); return; }
    running = true;
    res.innerHTML = `<div class="chat-thinking">tokenizing + thinking <i>●</i><i>●</i><i>●</i></div>`;
    try {
      const r = await post("/api/gen", {
        model, prompt, logprobs: 8,
        options: { num_predict: 10, temperature: 0 } });
      const pTok = r.metrics?.prompt_tokens || 0;
      const ids = (r.context || []);
      const pIds = ids.slice(0, pTok);
      const lps = r.logprobs || [];
      const tokSpans = lps.map(lp => lp.token ?? "");
      res.innerHTML = `
        <div class="learn" style="margin-bottom:6px">your prompt became
          <b>${pIds.length} token ids</b> — real ones, from ${esc(model)}'s own tokenizer
          <span class="dim">(yes, more than your words — chat models secretly wrap
          your text in an invisible template)</span>:</div>
        <div class="tok-flow">${pIds.map((id, i) =>
          `<span class="tok c${i % 6}" data-tip="id #${i + 1}">${id}<span class="tok-id">#${i + 1}</span></span>`).join("")}</div>
        <div class="learn" style="margin:12px 0 6px">…and it produced these tokens,
          <b>one at a time</b>. Click one to see what else it considered:</div>
        <div class="gen-out" id="g-out">${tokSpans.map((t, i) =>
          `<span class="gtok" data-i="${i}">${esc(t)}</span>`).join("") || "<span class='dim'>(empty)</span>"}</div>
        <div id="g-bars"></div>`;
      const bars = res.querySelector("#g-bars");
      function showTok(i) {
        res.querySelectorAll(".gtok").forEach(t =>
          t.classList.toggle("sel", +t.dataset.i === i));
        const lp = lps[i];
        if (!lp) { bars.innerHTML = ""; return; }
        bars.innerHTML = `<div class="dim mono" style="font-size:11.5px;margin:6px 0 2px">
          token ${i + 1}: the model weighed these —</div>` + probBars(lp.top_logprobs || []);
      }
      res.querySelectorAll(".gtok").forEach(t =>
        t.addEventListener("click", () => showTok(+t.dataset.i)));
      if (lps.length) showTok(0);
      PROG.mark("tokens", "realids");
      PROG.mark("tokens", "guessed");
      journal("tokens", "guess", { model, prompt: prompt.slice(0, 80) });
    } catch (e) {
      res.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
    running = false;
  }
  root.querySelector("#g-run").addEventListener("click", guess);
  root.querySelector("#g-prompt").addEventListener("keydown",
    e => { if (e.key === "Enter") guess(); });

  /* ---- the letter trick ---- */
  root.querySelectorAll("#lc-presets .chip").forEach(c =>
    c.addEventListener("click", () => {
      root.querySelector("#lc-word").value = c.dataset.w;
      root.querySelector("#lc-letter").value = c.dataset.l;
    }));
  const lcRes = root.querySelector("#lc-res");
  const lcPred = wirePredict(root, "lc-pred", {
    onFirstPick: () => { root.querySelector("#lc-go").disabled = false; },
    onPick: () => { root.querySelector("#lc-go").disabled = false; }, changeable: true });
  let lcBusy = false;
  async function countLetters() {
    const word = root.querySelector("#lc-word").value.trim();
    const letter = root.querySelector("#lc-letter").value.trim();
    if (!word || !letter || lcBusy) return;
    lcBusy = true;
    const model = root.querySelector("#lc-model").value;
    lcRes.innerHTML = `<div class="chat-thinking">counting (blind) <i>●</i><i>●</i><i>●</i></div>`;
    const truth = [...word.toLowerCase()].filter(ch => ch === letter.toLowerCase()).length;
    try {
      const r = await post("/api/chat", { model, think: false, messages: [{ role: "user",
        content: `How many times does the letter "${letter}" appear in the word "${word}"? Answer with just the number.` }],
        options: { num_predict: 60, temperature: 0 } });
      const said = (r.reply.match(/-?\d+/) || [])[0];
      const toks = illusTokens(" " + word);
      lcRes.innerHTML = `<div class="learn" style="margin-bottom:8px">
          <b>${esc(model)}</b> says: <span class="mono acc">${esc(r.reply.trim().slice(0, 140))}</span><br>
          the real answer: <b class="acc">${truth}</b>${said != null
            ? ` — it said <b>${esc(said)}</b> ${+said === truth
              ? `<span class="chip ok">right — lucky guess (or it memorized this word's letter-count from training text, which happens!)</span>`
              : `<span class="chip warn">wrong — it was blindfolded and guessed</span>`}` : ""}
        </div>
        <div class="learn" style="margin-bottom:6px">…because this is all it ever saw
          of your word — <b>chunks, not letters</b> (cartoon tokenizer, real one is similar):</div>
        <div class="tok-flow">${toks.map((t, i) =>
          `<span class="tok c${i % 6}">${esc(t)}</span>`).join("")}</div>
        <div class="dim" style="font-size:12px;margin-top:8px">Counting letters from chunks like
          ${toks.map(t => `<span class="mono">"${esc(t.trim() || "␣")}"</span>`).join(" + ")}
          is like counting pages by looking at a book's cover. Asking a model for letters
          is asking it to describe a picture it never saw.</div>`;
      /* honesty in grading the prediction: being right-by-memorization still
         means "yes" happened — but the note already explains it was luck */
      /* a lucky hit validates NEITHER option: "it can read" is false and
         "it will guess wrong" didn't happen — the honest verdict teaches
         luck-vs-vision instead of painting anything green. */
      lcPred.verdict(+said === truth ? null : 1,
        +said === truth ? `<span class="dim">it counted correctly — yet nobody wins
          this bet. It can't read letters, so being right was luck (or memorized
          trivia), not vision. A blindfolded guesser who hits is still blindfolded —
          try a nonsense word like "blorptastic" and watch the luck run out.</span>` : "");
      PROG.mark("tokens", "letters");
      journal("tokens", "letters", { model, word, letter, truth, said,
        predicted: lcPred.picked() });
    } catch (e) {
      lcRes.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
    lcBusy = false;
  }
  root.querySelector("#lc-go").addEventListener("click", countLetters);
}
