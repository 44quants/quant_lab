/* nn.js — a tiny neural network you can watch grow.
   Plain-JS MLP, sigmoid/tanh/relu hidden layers, sigmoid output,
   binary cross-entropy, plain SGD. Deliberately small — the point is
   that EVERY number in it is found by the training loop, not by a human. */
"use strict";

const rand = (a = -1, b = 1) => a + Math.random() * (b - a);

export const ACTS = {
  sigmoid: { f: x => 1 / (1 + Math.exp(-x)), d: y => y * (1 - y) },
  tanh:    { f: x => Math.tanh(x),           d: y => 1 - y * y },
  relu:    { f: x => Math.max(0, x),          d: y => (y > 0 ? 1 : 0) },
};

export class MLP {
  /* sizes e.g. [2,4,1]; output activation is always sigmoid */
  constructor(sizes, act = "tanh") {
    this.sizes = sizes;
    this.act = act;
    const A = ACTS[act];
    this.f = A.f; this.df = A.d;
    this.W = []; this.B = [];
    for (let l = 1; l < sizes.length; l++) {
      const nIn = sizes[l - 1], nOut = sizes[l];
      const scale = Math.sqrt(2 / nIn);           // sane-ish init
      const W = [];
      for (let i = 0; i < nOut; i++) {
        const row = [];
        for (let j = 0; j < nIn; j++) row.push(rand(-scale, scale));
        W.push(row);
      }
      this.W.push(W);
      this.B.push(new Array(nOut).fill(0).map(() => rand(-0.1, 0.1)));
    }
  }

  nParams() {
    let n = 0;
    for (let l = 0; l < this.W.length; l++)
      n += this.W[l].length * this.W[l][0].length + this.B[l].length;
    return n;
  }

  forward(x) {
    /* returns all layer activations incl. input; last = prediction 0..1 */
    const acts = [x.slice()];
    for (let l = 0; l < this.W.length; l++) {
      const prev = acts[l];
      const out = new Array(this.W[l].length);
      const last = l === this.W.length - 1;
      for (let i = 0; i < out.length; i++) {
        let z = this.B[l][i];
        const w = this.W[l][i];
        for (let j = 0; j < prev.length; j++) z += w[j] * prev[j];
        out[i] = last ? ACTS.sigmoid.f(z) : this.f(z);
      }
      acts.push(out);
    }
    return acts;
  }

  predict(x) {
    const acts = this.forward(x);
    return acts[acts.length - 1][0];
  }

  loss(data) {
    let s = 0;
    for (const p of data) {
      const y = this.predict(p.x);
      const eps = 1e-9;
      s += -(p.y * Math.log(y + eps) + (1 - p.y) * Math.log(1 - y + eps));
    }
    return s / data.length;
  }

  accuracy(data) {
    let ok = 0;
    for (const p of data)
      if ((this.predict(p.x) >= 0.5) === (p.y === 1)) ok++;
    return ok / data.length;
  }

  /* one SGD pass over the batch; returns mean loss */
  trainStep(data, lr) {
    const gW = this.W.map(l => l.map(r => r.map(() => 0)));
    const gB = this.B.map(b => b.map(() => 0));
    let lossSum = 0;
    const eps = 1e-9;
    for (const p of data) {
      const acts = this.forward(p.x);
      const L = this.W.length;
      const out = acts[L][0];
      lossSum += -(p.y * Math.log(out + eps) + (1 - p.y) * Math.log(1 - out + eps));
      /* output delta: dCE/dz for sigmoid+BCE = out - y */
      let delta = [out - p.y];
      for (let l = L - 1; l >= 0; l--) {
        const prev = acts[l];
        for (let i = 0; i < this.W[l].length; i++) {
          gB[l][i] += delta[i];
          for (let j = 0; j < prev.length; j++)
            gW[l][i][j] += delta[i] * prev[j];
        }
        if (l > 0) {  /* backprop to previous layer */
          const dPrev = new Array(prev.length).fill(0);
          for (let j = 0; j < prev.length; j++) {
            let s = 0;
            for (let i = 0; i < this.W[l].length; i++)
              s += this.W[l][i][j] * delta[i];
            dPrev[j] = s * this.df(prev[j]);
          }
          delta = dPrev;
        }
      }
    }
    const n = data.length;
    for (let l = 0; l < this.W.length; l++)
      for (let i = 0; i < this.W[l].length; i++) {
        this.B[l][i] -= lr * gB[l][i] / n;
        for (let j = 0; j < this.W[l][i].length; j++)
          this.W[l][i][j] -= lr * gW[l][i][j] / n;
      }
    return lossSum / n;
  }
}

/* ---------------- datasets (x,y ∈ [-1,1]², y ∈ {0,1}) ---------------- */

export function makeData(kind, n = 220) {
  const pts = [];
  const push = (x, y, label) => pts.push({ x: [x, y], y: label });
  if (kind === "circle") {
    while (pts.length < n) {
      const x = rand(-1, 1), y = rand(-1, 1);
      push(x, y, x * x + y * y < 0.42 ? 1 : 0);
    }
  } else if (kind === "xor") {
    while (pts.length < n) {
      const x = rand(-1, 1), y = rand(-1, 1);
      push(x, y, (x > 0) !== (y > 0) ? 1 : 0);
    }
  } else if (kind === "moons") {
    const half = Math.floor(n / 2);
    for (let i = 0; i < half; i++) {
      const t = rand(0, Math.PI);
      push(Math.cos(t) * 0.85 - 0.15 + rand(-0.08, 0.08),
           Math.sin(t) * 0.7 - 0.35 + rand(-0.08, 0.08), 0);
      push(-Math.cos(t) * 0.85 + 0.15 + rand(-0.08, 0.08),
           -Math.sin(t) * 0.7 + 0.30 + rand(-0.08, 0.08), 1);
    }
  } else if (kind === "spiral") {
    const half = Math.floor(n / 2);
    for (let i = 0; i < half; i++) {
      const t = (i / half) * Math.PI * 2.6;
      const r = 0.12 + 0.8 * i / half;
      for (const [dx, dy, lab] of [[0, 0, 1], [Math.PI, 0, 0]]) {
        push(r * Math.cos(t + dx) + rand(-0.05, 0.05),
             r * Math.sin(t + dx) + rand(-0.05, 0.05), lab);
      }
    }
  } else { /* blobs */
    while (pts.length < n) {
      const lab = pts.length % 2;
      const cx = lab ? 0.45 : -0.45;
      push(cx + rand(-0.3, 0.3), (lab ? 0.35 : -0.35) + rand(-0.3, 0.3), lab);
    }
  }
  return pts;
}

export const DATASETS = ["blobs", "circle", "xor", "moons", "spiral"];
