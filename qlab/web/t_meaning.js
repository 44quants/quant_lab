/* Meaning — words on a map. The model's own word table, opened in the page:
   neighbours, word arithmetic, and a hot-and-cold game. */
import { QL, esc, labHead, synthesis, PROG, ollamaGuard, journal, toast, deeper,
         predictHTML, wirePredict, reel, cleanup, fmt } from "./app.js";
import { realModel, realGuard, heat } from "./real.js";

/* secret word → the film it stars in (the first hint) */
const SECRETS = { dragon: "The Hobbit", vampire: "Blade", robot: "WALL-E", sword: "Highlander",
  spice: "Dune", prison: "Escape from New York", dinosaur: "Jurassic Park", spaceship: "Alien",
  computer: "WarGames", pizza: "Home Alone", ghost: "Ghost in the Shell" };
const SUMS = [["king", "man", "woman"], ["father", "man", "woman"], ["bigger", "big", "small"],
  ["dogs", "dog", "cat"], ["puppy", "dog", "cat"], ["actor", "man", "woman"], ["berlin", "germany", "japan"],
  ["paris", "france", "italy"], ["kitchen", "food", "books"]];

/* every whole word the model knows, as one arrow of length 1 */
class Space {
  constructor(vocab, E, dim) {
    const at = new Map();
    vocab.forEach((t, i) => {
      if (!/^ [A-Za-z][a-z]{2,}$/.test(t)) return;
      const w = t.slice(1), k = w.toLowerCase();
      if (!at.has(k) || w === k) at.set(k, { w, i });
    });
    this.dim = dim; this.words = [...at.values()].map(x => x.w);
    this.ix = new Map([...at.keys()].map((k, j) => [k, j]));
    const n = this.words.length, X = this.X = new Float32Array(n * dim), mean = new Float32Array(dim);
    [...at.values()].forEach(({ i }, j) => { for (let d = 0; d < dim; d++) { X[j * dim + d] = E[i * dim + d]; mean[d] += E[i * dim + d] / n; } });
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let d = 0; d < dim; d++) { X[j * dim + d] -= mean[d]; s += X[j * dim + d] ** 2; }
      s = Math.sqrt(s) || 1;
      for (let d = 0; d < dim; d++) X[j * dim + d] /= s;
    }
  }
  find(w) { return this.ix.get(w.trim().toLowerCase()); }
  row(j) { return this.X.subarray(j * this.dim, (j + 1) * this.dim); }
  /* closeness of every word to an arrow: 1 = same direction, 0 = unrelated */
  scores(v) {
    const { X, dim } = this, n = this.words.length, out = new Float32Array(n);
    const len = Math.hypot(...v) || 1;
    for (let j = 0; j < n; j++) { let s = 0; for (let d = 0; d < dim; d++) s += X[j * dim + d] * v[d]; out[j] = s / len; }
    return out;
  }
  near(v, skip, k) {
    const s = this.scores(v);
    return Array.from(s.keys()).filter(j => !skip.includes(j)).sort((a, b) => s[b] - s[a]).slice(0, k).map(j => ({ j, w: this.words[j], s: s[j] }));
  }
}

export default async function render(root) {
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("meaning", "Words on a map",
      `An id like 9078 says nothing about cats. So how does a model know that a
       cat is closer to a dog than to a tax form? It keeps a <b>map</b>. Every
       word has a place on it, and nobody drew it by hand. Let's walk around.`)}
    <div class="lab-grid">
      <div class="card col-5 learn">
        <h2>from id to place</h2>
        <p><b>1. The id is a row number.</b> Inside the model file sits one big
        table. Token 9078 means "read row 9078". That row holds a few hundred
        decimal numbers.</p>
        <p><b>2. The row is an address.</b> Two numbers can point at a spot on a
        city map. A few hundred numbers point at a spot on a much bigger one.
        This list of numbers is called an <span class="w">embedding</span>.</p>
        <p><b>3. Training moves the words.</b> At first every word sits at a
        random spot. Then the model practises guessing text. "Cat" and "dog" turn
        up in the same kind of sentences, so the same nudges push them the same
        way. After billions of nudges they are neighbours.</p>
        <div class="big-q">Nobody told the model what a cat is. It only knows
        which words cats hang out with. That turns out to be a lot.</div>
        ${reel("Interstellar", 2014, `
          <p>Cooper falls into a place where <b>time has become a space</b>. Every
          moment of his daughter's room is somewhere he can float to.</p>
          <p><span class="reel-right">Got right:</span> the trick itself. Turn
          something that isn't a place into one, and you can walk to what you
          need. The model does it with meaning.</p>
          <p><span class="reel-wrong">Got wrong:</span> it needs no black hole and
          no future humans. It's a table in a file, and you're about to open it.</p>`)}
        ${deeper("how “close” is measured", `
          <p>Each word is an arrow from the middle of the map. Two words are close
          when their arrows point the same way: multiply the two lists number by
          number and add it all up. With arrows of length 1 that sum is the
          <b>cosine similarity</b>.</p>
          <div class="math">closeness(a, b) = a₁b₁ + a₂b₂ + … + aₙbₙ</div>
          <p>We first subtract the average word from every word. Without that, all
          arrows lean the same way and everything looks a bit related. Search by
          meaning works on this same idea, with one arrow for a whole sentence.</p>`)}
      </div>
      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> the neighbourhood</h3>
        <div class="exp-hint" id="mp-src">opening the model file…</div>
        <div class="ctl-row"><label>stand on</label>
          <input id="mp-in" type="text" style="flex:1;min-width:120px" value="robot" autocomplete="off" disabled>
          <button id="mp-go" class="primary" disabled>go there</button></div>
        <div class="presets" id="mp-pre">${["robot", "dragon", "pizza", "Sunday", "happy", "seven", "London", "guitar"].map(w =>
          `<span class="chip pick" tabindex="0" role="button">${w}</span>`).join("")}</div>
        <svg class="wmap" id="mp-svg" viewBox="0 0 640 380" role="img" aria-label="nearest words"></svg>
        <div class="dim" style="font-size:12px" id="mp-note">Nearer to the middle = closer in meaning. Click a word to hop to it.</div>
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag real">REAL</span> arithmetic with words</h3>
        <div class="exp-hint">If words are places, you can give directions. Start at
          <b>king</b>. Walk the way that leads from man to <b>woman</b>. Where do you land?</div>
        <div class="ctl-row wsum">
          <input id="ws-a" type="text" value="king" autocomplete="off"><span>−</span>
          <input id="ws-b" type="text" value="man" autocomplete="off"><span>+</span>
          <input id="ws-c" type="text" value="woman" autocomplete="off"></div>
        <div class="presets" id="ws-pre">${SUMS.map(s => `<span class="chip pick" tabindex="0" role="button" data-s="${s}">${s[0]} − ${s[1]} + ${s[2]}</span>`).join("")}</div>
        ${predictHTML("ws-pred", "king − man + woman. Nobody programmed this. The nearest word will be…",
          ["queen", "some random word", "kingdom"])}
        <div class="btn-row"><button id="ws-go" class="primary" disabled>do the sum</button></div>
        <div id="ws-out" style="margin-top:10px"></div>
      </div>

      <div class="card col-6 exp">
        <h3><span class="exp-tag sim">GAME</span> hot and cold</h3>
        <div class="exp-hint">There's a secret word on the map. Guess any word and the
          model tells you how close you are <b>in meaning</b>. Spelling doesn't count.</div>
        <div class="ctl-row"><input id="hc-in" type="text" style="flex:1;min-width:120px" placeholder="your guess…" autocomplete="off" disabled>
          <button id="hc-go" class="primary" disabled>guess</button></div>
        <div class="btn-row" style="margin-top:4px"><button class="mini" id="hc-film" disabled>🎬 hint: the film</button>
          <button class="mini" id="hc-hint" disabled>🔥 hint: a warmer word</button>
          <button class="mini" id="hc-new" disabled>new secret</button></div>
        <div id="hc-msg" class="learn" style="margin-top:8px;min-height:22px"></div>
        <div id="hc-list"></div>
      </div>
    </div>
    ${synthesis("meaning")}
  </div></div>`;

  const $ = (s) => root.querySelector(s);
  if (!QL.models.length) { $("#mp-src").innerHTML = ollamaGuard(); return; }
  let sp;
  try {
    const m = await realModel();
    const E = await m.model.get("token_embd.weight");
    sp = new Space(m.vocab, E, m.model.n);
    $("#mp-src").innerHTML = `This is the real word table of <b>${esc(m.name)}</b>: ${fmt.num(sp.words.length)} whole
      words, ${sp.dim} numbers each, read from the file on your disk. A screen has 2 directions
      and this map has ${sp.dim}, so the picture is a flat sketch of it.`;
  } catch (e) { $("#mp-src").innerHTML = realGuard(e); return; }
  root.querySelectorAll("input:disabled, .mini:disabled, #mp-go, #hc-go").forEach(x => { x.disabled = false; });
  const lost = (w) => toast(`“${w}” isn't on this small model's map as one whole word. try another`, "warn");

  /* ---------------- the neighbourhood ---------------- */
  function stand(word, mark = true) {
    const j = sp.find(word);
    if (j === undefined) { lost(word); return; }
    $("#mp-in").value = sp.words[j];
    const N = sp.near(sp.row(j), [j], 12), hi = N[0].s, lo = N.at(-1).s;
    /* order the ring so that similar neighbours sit next to each other */
    const ring = [N[0]], rest = N.slice(1);
    while (rest.length) {
      const last = sp.row(ring.at(-1).j);
      const sim = (x) => sp.row(x.j).reduce((s, v, i) => s + v * last[i], 0);
      rest.sort((a, b) => sim(b) - sim(a)); ring.push(rest.shift());
    }
    $("#mp-svg").innerHTML = [60, 115, 165].map(r => `<ellipse cx="320" cy="190" rx="${r * 1.55}" ry="${r}" class="wring"/>`).join("")
      + ring.map((x, i) => {
        const a = i / ring.length * 2 * Math.PI - Math.PI / 2, r = 62 + 103 * (hi - x.s) / (hi - lo || 1);
        const px = 320 + Math.cos(a) * r * 1.55, py = 190 + Math.sin(a) * r;
        return `<line x1="320" y1="190" x2="${px}" y2="${py}" class="wire" opacity=".35"/>
          <g class="wword" data-w="${esc(x.w)}" tabindex="0" role="button"><rect x="${px - x.w.length * 4.2 - 9}" y="${py - 13}" width="${x.w.length * 8.4 + 18}" height="26" rx="13"/>
          <text x="${px}" y="${py + 4.5}" text-anchor="middle">${esc(x.w)}</text></g>`;
      }).join("")
      + `<g class="wword me"><rect x="${320 - sp.words[j].length * 5 - 12}" y="174" width="${sp.words[j].length * 10 + 24}" height="32" rx="16"/>
         <text x="320" y="195" text-anchor="middle">${esc(sp.words[j])}</text></g>`;
    if (mark) { PROG.mark("meaning", "hopped"); journal("meaning", "hop", { word: sp.words[j], nearest: N[0].w }); }
  }
  const hop = (e) => { const g = e.target.closest(".wword[data-w]"); if (g) stand(g.dataset.w); };
  $("#mp-svg").addEventListener("click", hop);
  $("#mp-svg").addEventListener("keydown", e => { if (e.key === "Enter") hop(e); });
  $("#mp-go").addEventListener("click", () => stand($("#mp-in").value));
  $("#mp-in").addEventListener("keydown", e => { if (e.key === "Enter") stand(e.target.value); });
  $("#mp-pre").addEventListener("click", e => { if (e.target.matches(".chip")) stand(e.target.textContent); });
  stand("robot", false);

  /* ---------------- arithmetic ---------------- */
  const abc = ["#ws-a", "#ws-b", "#ws-c"].map($);
  const pred = wirePredict(root, "ws-pred", { changeable: true,
    onFirstPick: () => { $("#ws-go").disabled = false; }, onPick: () => {} });
  function sum() {
    const js = abc.map(i => sp.find(i.value));
    const miss = js.indexOf(undefined);
    if (miss >= 0) { lost(abc[miss].value); return; }
    const [a, b, c] = js.map(j => sp.row(j));
    const best = sp.near(a.map((v, i) => v - b[i] + c[i]), js, 5);
    $("#ws-out").innerHTML = `<div class="learn" style="margin-bottom:6px">You land next to <b class="acc">${esc(best[0].w)}</b>:</div>
      <div class="pbars">${best.map((x, i) => `<div class="pbar${i ? "" : " top1"}"><span class="pt">${esc(x.w)}</span>
        <span class="ptr"><i style="width:${Math.max(1, x.s * 100)}%"></i></span><span class="pv">${x.s.toFixed(2)}</span></div>`).join("")}</div>
      <div class="dim" style="font-size:12px">Your three words are left out of the list, because the start is always close to the
        finish. This is a tiny model, so the map is rough and some sums miss. Try the Paris one.</div>`;
    if (js.join() === ["king", "man", "woman"].map(w => sp.find(w)).join()) {
      pred.verdict(/^queen$/i.test(best[0].w) ? 0 : /^kingdom$/i.test(best[0].w) ? 2 : 1,
        `The step from man to woman is a <b>direction</b>, and it works from many starting points.`);
    }
    PROG.mark("meaning", "mathed");
    journal("meaning", "sum", { sum: abc.map(i => i.value).join(" "), answer: best[0].w, predicted: pred.picked() });
  }
  $("#ws-go").addEventListener("click", sum);
  $("#ws-pre").addEventListener("click", e => {
    const c = e.target.closest(".chip"); if (!c) return;
    c.dataset.s.split(",").forEach((w, i) => { abc[i].value = w; });
    if (!$("#ws-go").disabled) sum();
  });

  /* ---------------- hot and cold ---------------- */
  const pool = Object.keys(SECRETS).filter(w => sp.find(w) !== undefined);
  let G = null, last = "";
  function deal() {
    const w = pool.filter(x => x !== last)[Math.random() * (pool.length - (last ? 1 : 0)) | 0];
    last = w;
    const j = sp.find(w), s = sp.scores(sp.row(j)), order = Array.from(s.keys()).sort((a, b) => s[b] - s[a]);
    const rank = new Int32Array(order.length); order.forEach((k, r) => { rank[k] = r; });
    G = { w, order, rank, tries: [], hints: 0, over: false };
    $("#hc-msg").textContent = "I'm thinking of a word. Try an animal, a machine, a feeling…";
    $("#hc-list").innerHTML = ""; $("#hc-in").value = "";
  }
  const label = (r) => r === 0 ? "that's it" : r <= 10 ? "burning" : r <= 100 ? "hot" : r <= 1000 ? "warm" : r <= 6000 ? "cool" : "frozen";
  function paint() {
    const n = G.order.length;
    $("#hc-list").innerHTML = [...G.tries].sort((a, b) => a.r - b.r).slice(0, 10).map(t => {
      const h = 1 - Math.log(t.r + 1) / Math.log(n);
      return `<div class="hc-row${t === G.tries.at(-1) ? " new" : ""}"><span class="hc-w">${t.hint ? "🔥 " : ""}${esc(t.w)}</span>
        <span class="hc-bar"><i style="width:${Math.max(3, h * 100)}%;${heat(h)}"></i></span>
        <span class="hc-r">${label(t.r)}${t.r ? ` · #${fmt.num(t.r)}` : ""}</span></div>`;
    }).join("");
  }
  function guess(word, hint = false) {
    if (G.over || !word.trim()) return;
    const j = sp.find(word);
    if (j === undefined) { lost(word); return; }
    const r = G.rank[j], w = sp.words[j];
    G.tries = G.tries.filter(t => t.w !== w); G.tries.push({ w, r, hint });
    $("#hc-in").value = "";
    if (r === 0) {
      G.over = true;
      const n = G.tries.filter(t => !t.hint).length;
      $("#hc-msg").innerHTML = `<b class="acc">Found it: ${esc(w)}!</b> ${n} ${n === 1 ? "guess" : "guesses"}, ${G.hints} ${G.hints === 1 ? "hint" : "hints"}.
        You just searched <b>by meaning</b>. Search engines and photo apps find things this way too.`;
      PROG.mark("meaning", "found");
      journal("meaning", "hotcold", { secret: w, guesses: n, hints: G.hints });
    } else {
      $("#hc-msg").innerHTML = `<b>${esc(w)}</b> is ${label(r)}: ${r === 1 ? "no word is" : `only ${fmt.num(r - 1)} words are`} closer to the secret.`;
    }
    paint();
  }
  $("#hc-go").addEventListener("click", () => guess($("#hc-in").value));
  $("#hc-in").addEventListener("keydown", e => { if (e.key === "Enter") guess(e.target.value); });
  $("#hc-film").addEventListener("click", () => {
    if (G.over) return; G.hints++;
    $("#hc-msg").innerHTML = `The secret has a big part in <b>${esc(SECRETS[G.w])}</b>.`;
  });
  $("#hc-hint").addEventListener("click", () => {
    if (G.over) return;
    const best = Math.min(400, ...G.tries.map(t => t.r));
    G.hints++;
    /* halfway closer, skipping small words like "and" that teach nothing */
    let r = Math.floor(best / 2);
    while (r > 0 && (/^(and|the|for|not|but|with|from|that|this)$/i.test(sp.words[G.order[r]]) || G.tries.some(t => t.r === r))) r--;
    if (r < 1) { $("#hc-msg").innerHTML = `You're standing right next to it. It has ${G.w.length} letters and starts with <b>${G.w[0]}</b>.`; return; }
    guess(sp.words[G.order[r]], true);
  });
  $("#hc-new").addEventListener("click", deal);
  deal();
  cleanup(() => { sp = null; });
}
