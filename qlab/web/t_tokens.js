/* Tab 2 — Tokens: text → numbers, and the model's one-chunk-at-a-time guess. */
import { QL, esc, h, post, fmt, labHead, synthesis, modelPick, probBars, reel, debounce,
         PROG, ollamaGuard, journal, toast, getArch, predictHTML,
         wirePredict } from "./app.js";
import { realChunks } from "./real.js";

/* the understudy, for when the model file can't be read: an illustrative
   tokenizer, NOT the real vocab. Greedy longest-match over a small list of common chunks; falls back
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
        and a chunk's <b>id</b> is simply its place in that list.</p>
        <p>That's why "how many r's in strawberry" trips chatbots — the model
        never sees letters, only chunks like <span class="w">"straw" + "berry"</span>.</p>
        <p class="dim">An id is only a place in the list. Where the <b>meaning</b>
        comes from is the next lesson, and it's a map you can walk on.</p>
        ${reel("Indiana Jones and the Last Crusade", 1989, `
          <p>To cross the floor Indy must step on the letters of God's name. He
          knows the name perfectly, steps on <b>J</b>, and almost falls to his
          death. In Latin it starts with an <b>I</b>.</p>
          <p><span class="reel-right">Got right:</span> knowing a word and knowing its
          <b>spelling</b> are two different things. A model knows strawberries very
          well, and it has never seen the letters.</p>
          <p><span class="reel-wrong">The difference:</span> Indy could look at the
          floor. The model can't. You'll push it onto that floor below.</p>`)}
      </div>

      <div class="card col-5 exp">
        <h3><span class="exp-tag real" id="tok-tag">REAL</span> slice it yourself</h3>
        <div class="exp-hint" id="tok-hint">Type, and watch your text fall into chunks. <b>Click a chunk</b> to see its
          id. Then try to break it: an emoji, a word in another alphabet, a very long
          word, a word WITH CAPITALS.</div>
        <textarea id="tok-in" rows="3" style="width:100%"
          placeholder="type a sentence…">AI is not magic. It's tokens all the way down!</textarea>
        <div class="tok-flow" id="tok-out" style="margin-top:10px"></div>
        <div class="dim mono" id="tok-stats" style="font-size:11.5px;margin-top:8px"></div>
        <div class="learn" id="tok-id" style="margin-top:8px"></div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> beat the machine — guess the next word</h3>
        <div class="exp-hint">This is the game every language model was trained on, billions of
          rounds of it: hide the next word, guess it. <b>You go first.</b> Then you'll see what the
          model guessed, and how sure it was about each option.</div>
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
          <span class="chip pick" tabindex="0" role="button">May the Force be with</span>
          <span class="chip pick" tabindex="0" role="button">Luke, I am your</span>
          <span class="chip pick" tabindex="0" role="button">The color of the number seven is</span>
        </div>
        <div class="ctl-row"><label>your guess</label>
          <input id="g-mine" type="text" style="width:180px" placeholder="the next word is…" autocomplete="off">
          <button id="g-run" class="primary" disabled>now you, model</button>
          <span class="dim mono" id="g-tally" style="font-size:11.5px"></span>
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

  /* ---- the slicer: the model's own tokenizer, or the cartoon if there's no file ---- */
  const tin = root.querySelector("#tok-in"), tout = root.querySelector("#tok-out");
  const SLICE_CAP = 400;   // don't explode the DOM on a giant paste
  let cutNo = 0, real = null;
  async function slice(mark = false) {
    const text = tin.value, part = text.slice(0, SLICE_CAP), me = ++cutNo;
    const got = QL.teach && part ? await realChunks(QL.teach, part) : null;
    if (me !== cutNo) return;                       // a newer keystroke is on its way
    real = !!got;
    const toks = got || illusTokens(part).map(t => ({ text: t }));
    const tag = root.querySelector("#tok-tag");
    tag.textContent = real ? "REAL" : "CARTOON"; tag.className = "exp-tag " + (real ? "real" : "sim");
    tout.innerHTML = toks.map((t, i) => `<span class="tok c${i % 6}" ${real ? `data-id="${t.id}" tabindex="0" role="button" style="cursor:pointer"` : ""}
      data-tip="chunk ${i + 1}">${esc(t.text.replace(/ /g, "␣").replace(/\n/g, "↵"))}</span>`).join("");
    root.querySelector("#tok-stats").innerHTML = `${[...text].length} characters → <b class="acc">${toks.length} chunks</b>
      ${text.length > SLICE_CAP ? `(only the first ${SLICE_CAP} shown)` : ""}<div>${real
        ? `cut by ${esc(QL.teach)}'s own tokenizer. ␣ is a space: it travels with the word. � is part of a character that got cut in pieces.`
        : "a toy splitter, because the model file can't be read here. real ones work on the same idea."}</div>`;
    if (mark && text.length > 4) PROG.mark("tokens", "sliced", true);
  }
  const lazySlice = debounce(() => slice(true), 120);
  tin.addEventListener("input", lazySlice);
  const showId = (e) => {
    const c = e.target.closest(".tok[data-id]"); if (!c) return;
    root.querySelector("#tok-id").innerHTML = `<span class="mono">“${esc(c.textContent)}”</span> is number
      <b class="acc">${fmt.num(+c.dataset.id)}</b> in the list. This number is all the model gets.`;
    PROG.mark("tokens", "realids");
  };
  tout.addEventListener("click", showId);
  tout.addEventListener("keydown", e => { if (e.key === "Enter") showId(e); });
  slice();

  if (!models.length) return;

  /* ---- real guess ---- */
  const mine = root.querySelector("#g-mine"), run = root.querySelector("#g-run");
  const tally = { you: 0, rounds: 0 };
  let running = false;
  const arm = () => { run.disabled = running || !mine.value.trim(); };
  mine.addEventListener("input", arm);
  root.querySelectorAll("#g-presets .chip").forEach(c =>
    c.addEventListener("click", () => {
      root.querySelector("#g-prompt").value = c.textContent.trim();
      mine.value = ""; arm(); mine.focus();
    }));

  const res = root.querySelector("#g-res");
  async function guess() {
    if (running || !mine.value.trim()) return;
    const model = root.querySelector("#g-model").value;
    const prompt = root.querySelector("#g-prompt").value.trim();
    if (!prompt) { toast("type a prompt first", "warn"); return; }
    running = true; arm();
    const my = mine.value.trim();
    res.innerHTML = `<div class="chat-thinking">the model is guessing <i>●</i><i>●</i><i>●</i></div>`;
    try {
      /* raw: no chat wrapper — the model continues exactly this text */
      const r = await post("/api/gen", { model, prompt, raw: true, logprobs: 8,
        options: { num_predict: 10, temperature: 0 } });
      const lps = r.logprobs || [];
      if (!lps.length) throw new Error("the model returned no guesses. try another prompt");
      const opts = lps[0].top_logprobs || [];
      const low = my.toLowerCase(), pos = opts.findIndex(o => {
        const t = o.token.trim().toLowerCase();
        return t && (t === low || (t.length > 1 && low.startsWith(t)));
      });
      tally.rounds++; if (pos === 0) tally.you++;
      root.querySelector("#g-tally").textContent = `same first choice: ${tally.you} of ${tally.rounds}`;
      const best = opts[0]?.token.trim();
      res.innerHTML = `<div class="learn" style="margin-bottom:6px">You said <b>${esc(my)}</b>. The model's favourite is
          <b class="acc">${esc(best)}</b> (${(Math.exp(opts[0].logprob) * 100).toFixed(0)}% sure). ${pos === 0 ? "You two think alike."
          : pos > 0 ? `Your word is its number ${pos + 1}, with ${(Math.exp(opts[pos].logprob) * 100).toFixed(1)}%.`
          : "Your word isn't in its top 8."}
          <span class="dim">It doesn't look anything up. It only knows which chunks usually come next.</span></div>
        <div class="learn" style="margin:10px 0 6px">Then it kept going, one chunk at a time. Click a chunk to see what else it considered:</div>
        <div class="gen-out" id="g-out">${lps.map((lp, i) => `<span class="gtok" data-i="${i}">${esc(lp.token ?? "")}</span>`).join("")}</div>
        <div id="g-bars"></div>`;
      const showTok = (i) => {
        res.querySelectorAll(".gtok").forEach(t => t.classList.toggle("sel", +t.dataset.i === i));
        res.querySelector("#g-bars").innerHTML = `<div class="dim mono" style="font-size:11.5px;margin:6px 0 2px">
          chunk ${i + 1}: the model weighed these</div>` + probBars(lps[i].top_logprobs || []);
      };
      res.querySelectorAll(".gtok").forEach(t => t.addEventListener("click", () => {
        showTok(+t.dataset.i);
        if (real === false) PROG.mark("tokens", "realids");      // no readable file: this is the closest look
      }));
      showTok(0);
      PROG.mark("tokens", "guessed");
      journal("tokens", "guess", { model, prompt: prompt.slice(0, 80), you: my.slice(0, 30), it: best, same: pos === 0 });
    } catch (e) {
      res.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    }
    running = false; arm();
  }
  run.addEventListener("click", guess);
  mine.addEventListener("keydown", e => { if (e.key === "Enter") guess(); });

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
      const cutup = await realChunks(model, `"${word}"`);
      const toks = cutup ? cutup.map(t => t.text) : illusTokens(" " + word);
      lcRes.innerHTML = `<div class="learn" style="margin-bottom:8px">
          <b>${esc(model)}</b> says: <span class="mono acc">${esc(r.reply.trim().slice(0, 140))}</span><br>
          the real answer: <b class="acc">${truth}</b>${said != null
            ? ` — it said <b>${esc(said)}</b> ${+said === truth
              ? `<span class="chip ok">right — lucky guess (or it memorized this word's letter-count from training text, which happens!)</span>`
              : `<span class="chip warn">wrong — it was blindfolded and guessed</span>`}` : ""}
        </div>
        <div class="learn" style="margin-bottom:6px">…because this is all it ever saw
          of your word — <b>chunks, not letters</b>${cutup ? "" : " (a cartoon cut, the real one is similar)"}:</div>
        <div class="tok-flow">${toks.map((t, i) =>
          `<span class="tok c${i % 6}">${esc(t)}</span>`).join("")}</div>
        <div class="dim" style="font-size:12px;margin-top:8px">Counting letters from chunks like
          ${toks.filter(t => /[\p{L}\p{N}\uFFFD]/u.test(t)).map(t => `<span class="mono">${esc(t.trim())}</span>`).join(" + ")}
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
