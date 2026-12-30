/* real.js — opens one small model file for the lessons that work on the real
   numbers inside the page: Meaning, Attention, Anatomy. */
"use strict";
import { QL, get, post, esc } from "./app.js";
import { TinyModel } from "./tiny.js";

const path = (name, what) => `/api/models/${encodeURIComponent(name)}/${what}`;

/* smallest suitable model first: these lessons need uncompressed weights */
function candidates() {
  const small = QL.models.filter(m => /^smollm2:/.test(m.name)).sort((a, b) => a.size_gb - b.size_gb);
  const teach = QL.models.filter(m => m.name === QL.teach && !small.includes(m));
  return [...small, ...teach].map(m => m.name);
}

let opened = null;
/* → {name, info, vocab, model, ids(text), chunks(text)}; throws if no file can be used */
export function realModel() {
  opened ??= (async () => {
    let why = null;
    for (const name of candidates()) {
      try {
        const info = await get(path(name, "file"));
        if (!TinyModel.can(info)) { why ??= new Error(`${name} is stored in a compressed format`); continue; }
        const { vocab } = await get(path(name, "vocab"));
        const model = new TinyModel(info, async t => {
          const r = await fetch(path(name, "tensor") + "?t=" + encodeURIComponent(t));
          if (!r.ok) throw new Error(`can't read ${t} from the model file`);
          return r.arrayBuffer();
        });
        const chunks = async text => (await post(path(name, "tokenize"), { text })).tokens;
        return { name, info, vocab, model, chunks, ids: async t => (await chunks(t)).map(x => x.id) };
      } catch (e) { why = e; }
    }
    throw why || new Error("no small model yet");
  })();
  opened.catch(() => { opened = null; });      // a pull or a chmod may fix it: try again next time
  return opened;
}
/* a lesson is over: give the hundreds of megabytes back */
export function closeModel() { opened?.then(m => { m.model.cache = {}; }).catch(() => {}); }

export function realGuard(e) {
  const have = QL.models.some(m => m.name === "smollm2:135m");
  return `<div class="notice">This experiment reads the numbers straight out of a small model file,
    and it can't: <b>${esc(e.message)}</b>.<br>${have
      ? `Your user may not be allowed to open ollama's model folder. Once the folder is readable, reload this page.`
      : `<button class="primary" data-pull="smollm2:135m" style="margin-top:10px">pull smollm2:135m — 0.3 GB</button>`}</div>`;
}

/* the real cut of a text by a model's own tokenizer, or null */
export async function realChunks(name, text) {
  try { return (await post(path(name, "tokenize"), { text })).tokens; } catch (e) { return null; }
}

/* thermal-camera colours: 0 = cold blue … 1 = white hot */
export function heat(v) {
  const S = [[22, 28, 52], [92, 34, 128], [214, 74, 72], [250, 170, 60], [255, 244, 190]];
  const x = Math.max(0, Math.min(1, v)) * (S.length - 1), i = Math.min(S.length - 2, x | 0), f = x - i;
  return `background:rgb(${S[i].map((c, k) => Math.round(c + (S[i + 1][k] - c) * f))});color:${v > .55 ? "#14161c" : "var(--fg)"}`;
}
