/* tiny.js — a complete language model in one small file.

   No library, no GPU, no ollama: plain JavaScript that reads the weights out
   of the model file on this disk and does the multiplying itself. Works for
   the classic "llama" design with uncompressed (F16) weights — smollm2.
   Slow on purpose: readable first. */
"use strict";

/* ---- 16-bit floats → normal numbers, by lookup table ---- */
let HALF = null;
function halfTable() {
  if (HALF) return HALF;
  HALF = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const s = i & 0x8000 ? -1 : 1, e = (i >> 10) & 31, m = i & 1023;
    HALF[i] = e === 0 ? s * m * 2 ** -24 : e === 31 ? s * Infinity : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return HALF;
}
function numbers(buf, type) {
  if (type === "F32") return new Float32Array(buf);
  const src = new Uint16Array(buf), t = halfTable(), out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) out[i] = t[src[i]];
  return out;
}

/* ---- squeeze: keep only 2^bits different values per block of 32 weights ----
   The recipe of ollama's Q4_0 and Q8_0 files, with the bit count left open. */
export function squeeze(w, bits) {
  const lo = -(2 ** (bits - 1)), hi = -lo - 1, out = new Float32Array(w.length);
  for (let b = 0; b < w.length; b += 32) {
    let m = 0;
    for (let i = b; i < b + 32; i++) if (Math.abs(w[i]) > Math.abs(m)) m = w[i];
    const d = m / lo || 1;
    for (let i = b; i < b + 32; i++) out[i] = d * Math.max(lo, Math.min(hi, Math.round(w[i] / d)));
  }
  return out;
}

/* ---- the whole arithmetic: multiply, add, squish ---- */
function matmul(W, x, nIn, nOut, T) {           // one neuron layer, for T tokens
  const y = new Float32Array(T * nOut);
  for (let t = 0; t < T; t++) for (let o = 0; o < nOut; o++) {
    let a = 0, b = 0, c = 0, d = 0;
    const w = o * nIn, p = t * nIn;
    for (let i = 0; i < nIn; i += 4) {
      a += W[w + i] * x[p + i]; b += W[w + i + 1] * x[p + i + 1];
      c += W[w + i + 2] * x[p + i + 2]; d += W[w + i + 3] * x[p + i + 3];
    }
    y[t * nOut + o] = a + b + c + d;
  }
  return y;
}
function norm(x, g, n, T, eps) {                // keep the numbers in a sane range
  const y = new Float32Array(x.length);
  for (let t = 0; t < T; t++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += x[t * n + i] ** 2;
    const k = 1 / Math.sqrt(s / n + eps);
    for (let i = 0; i < n; i++) y[t * n + i] = x[t * n + i] * k * g[i];
  }
  return y;
}
export function softmax(z, T = 1) {
  let mx = -Infinity;
  for (const v of z) if (v > mx) mx = v;
  const p = Float32Array.from(z, v => Math.exp((v - mx) / T));
  const s = p.reduce((a, b) => a + b, 0);
  return p.map(v => v / s);
}
function rope(x, T, heads, d, base) {           // stamp every token with its position
  for (let t = 0; t < T; t++) for (let h = 0; h < heads; h++) for (let i = 0; i < d; i += 2) {
    const a = t / base ** (i / d), c = Math.cos(a), s = Math.sin(a), k = (t * heads + h) * d + i;
    const u = x[k], v = x[k + 1];
    x[k] = u * c - v * s; x[k + 1] = u * s + v * c;
  }
}

export class TinyModel {
  /* info: {meta, tensors} · load(name) → ArrayBuffer with that tensor's bytes */
  constructor(info, load) {
    this.t = info.tensors; this.load = load; this.cache = {}; this.bits = 16;
    const m = k => info.meta["llama." + k];
    this.L = m("block_count"); this.n = m("embedding_length"); this.ff = m("feed_forward_length");
    this.H = m("attention.head_count"); this.K = m("attention.head_count_kv") || this.H;
    this.d = this.n / this.H; this.base = m("rope.freq_base") || 10000;
    this.eps = m("attention.layer_norm_rms_epsilon") || 1e-5;
    this.vocab = this.t["token_embd.weight"].shape[1];
  }
  static can(info) {
    return info.meta["general.architecture"] === "llama"
      && ["token_embd.weight", "blk.0.attn_q.weight"].every(k => ["F16", "F32"].includes(info.tensors[k]?.type));
  }
  async get(name) {
    const raw = this.cache[name] ??= await this.load(name);
    const w = numbers(raw, this.t[name].type);
    return this.bits < 16 && this.t[name].shape.length > 1 ? squeeze(w, this.bits) : w;
  }

  /* ids → { logits, attn[layer][head][from][to], guesses[layer], mults }
     onLayer(l, guess) runs after every block; return false to stop early. */
  async run(ids, onLayer = null, lens = true) {
    const { n, H, K, d, ff, L } = this, T = ids.length, share = H / K;
    const E = await this.get("token_embd.weight");
    const out = this.t["output.weight"] ? await this.get("output.weight") : E;   // smollm2 reuses the word table
    const gOut = await this.get("output_norm.weight");
    let x = new Float32Array(T * n), mults = 0;
    ids.forEach((id, t) => x.set(E.subarray(id * n, (id + 1) * n), t * n));      // 1 · look the words up
    const attn = [], guesses = [];
    const read = (v) => matmul(out, norm(v.slice((T - 1) * n), gOut, n, 1, this.eps), n, this.vocab, 1);
    let logits = null;
    for (let l = 0; l < L; l++) {
      const B = `blk.${l}.`;
      const [gA, Wq, Wk, Wv, Wo, gF, Wg, Wu, Wd] = await Promise.all(["attn_norm", "attn_q", "attn_k", "attn_v",
        "attn_output", "ffn_norm", "ffn_gate", "ffn_up", "ffn_down"].map(k => this.get(B + k + ".weight")));
      /* 2 · attention: every token looks back and collects */
      const a = norm(x, gA, n, T, this.eps);
      const q = matmul(Wq, a, n, H * d, T), k = matmul(Wk, a, n, K * d, T), v = matmul(Wv, a, n, K * d, T);
      rope(q, T, H, d, this.base); rope(k, T, K, d, this.base);
      const z = new Float32Array(T * n), layer = [];
      for (let h = 0; h < H; h++) {
        const kh = Math.floor(h / share), rows = [];
        for (let t = 0; t < T; t++) {
          const s = new Float32Array(t + 1);
          for (let j = 0; j <= t; j++) {                       // only backwards: no peeking ahead
            let dot = 0;
            for (let i = 0; i < d; i++) dot += q[(t * H + h) * d + i] * k[(j * K + kh) * d + i];
            s[j] = dot / Math.sqrt(d);
          }
          const p = softmax(s);
          for (let j = 0; j <= t; j++) for (let i = 0; i < d; i++) z[(t * H + h) * d + i] += p[j] * v[(j * K + kh) * d + i];
          rows.push(p);
        }
        layer.push(rows);
      }
      attn.push(layer);
      const o = matmul(Wo, z, n, n, T);
      for (let i = 0; i < x.length; i++) x[i] += o[i];
      /* 3 · feed-forward: the neurons from the Neuron lesson */
      const f = norm(x, gF, n, T, this.eps), g = matmul(Wg, f, n, ff, T), u = matmul(Wu, f, n, ff, T);
      for (let i = 0; i < g.length; i++) g[i] = g[i] / (1 + Math.exp(-g[i])) * u[i];   // the squish
      const w = matmul(Wd, g, ff, n, T);
      for (let i = 0; i < x.length; i++) x[i] += w[i];
      mults += T * (n * H * d + 2 * n * K * d + n * n + 3 * n * ff);
      if (lens || l === L - 1) {                               // 4 · compare with every word it knows
        logits = read(x); mults += n * this.vocab;
        const p = softmax(logits);
        let best = 0;
        for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
        guesses.push({ id: best, p: p[best] });
      }
      if (onLayer && (await onLayer(l, guesses.at(-1), mults, layer)) === false) return null;
    }
    return { logits, attn, guesses, mults };
  }
}

export function top(logits, k = 5) {
  const p = softmax(logits), ix = Array.from(p.keys());
  return ix.sort((a, b) => p[b] - p[a]).slice(0, k).map(id => ({ id, p: p[id] }));
}
