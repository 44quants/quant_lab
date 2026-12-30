/* Tab 4 — Grow: train a real neural network in the browser.
   THE demystifier: backprop is just "measure error, nudge every weight a
   tiny bit the right way, repeat". */
import { QL, esc, h, fmt, labHead, synthesis, PROG, toast, cleanup, deeper, reel } from "./app.js";
import { MLP, DATASETS, makeData } from "./nn.js";

/* "134.52M" / "1B" / "56.4B" → number of parameters */
function parseSize(s) {
  const m = String(s).match(/^([\d.]+)\s*([KMB])?$/i);
  if (!m) return 0;
  const mul = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1;
  return parseFloat(m[1]) * mul;
}

/* one weight, one hill, no view: gradient descent you do with your feet.
   Two valleys on purpose, so "the nearest valley isn't always the deepest" shows up. */
function hill(root) {
  const $ = (s) => root.querySelector(s), svg = $("#hl-svg");
  let flip, x, steps, seen, walk = 0, trail;
  const f0 = (u) => 0.9 * u ** 4 - 1.5 * u ** 2 + 0.28 * u + 0.75;           // valleys near −0.95 and +0.86
  const f = (u) => f0(flip * u), slope = (u) => (f(u + 1e-3) - f(u - 1e-3)) / 2e-3;
  const X = (u) => 450 + u * 290, Y = (v) => 202 - Math.min(v, 2.75) * 70;
  const deep = () => -0.95 * flip;
  function draw() {
    let d = "";
    for (let u = -1.55; u <= 1.55; u += .02) d += `${d ? "L" : "M"}${X(u).toFixed(1)},${Y(f(u)).toFixed(1)}`;
    const s = slope(x), t = Math.atan(s * 70 / 290) * -57.3;
    svg.innerHTML = `<defs><radialGradient id="hl-g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
        <mask id="hl-m"><rect width="900" height="220" fill="${seen ? "#fff" : "#000"}"/>${seen ? "" : `<circle cx="${X(x)}" cy="${Y(f(x))}" r="46" fill="url(#hl-g)"/>`}</mask></defs>
      <g mask="url(#hl-m)"><path d="${d}L${X(1.55)},220L${X(-1.55)},220Z" fill="var(--bg3)"/><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5"/></g>
      ${trail.map(u => `<circle cx="${X(u)}" cy="${Y(f(u)) - 4}" r="3" fill="var(--accent2)" opacity=".6"/>`).join("")}
      <g transform="translate(${X(x)},${Y(f(x))}) rotate(${t})"><line x1="-20" x2="20" stroke="var(--yellow)" stroke-width="2"/></g>
      <text x="${X(x)}" y="${Y(f(x)) - 8}" text-anchor="middle" font-size="24">🧙</text>
      <text x="14" y="22" class="svg-cap">↑ more wrong</text><text x="886" y="212" text-anchor="end" class="svg-cap">the weight →</text>`;
  }
  const found = () => Math.abs(slope(x)) < .16 && f(x) < .62;
  const where = () => Math.abs(x - deep()) < .3
    ? "It's the deepest valley there is." : "But look: there's a deeper one next door. From inside the fog, you can't know. Real training lives with this too.";
  function feel() {
    if (found()) {
      seen = true; draw();
      $("#hl-say").innerHTML = `<b class="acc">Flat ground. You're in a valley</b> after ${steps} steps. ${where()}
        You just did <b>gradient descent</b>: feel the slope, step down, repeat. Now let the machine walk.`;
      root.querySelectorAll("[data-lr]").forEach(b => { b.disabled = false; });
      PROG.mark("grow", "downhill");
      return;
    }
    const s = slope(x);
    $("#hl-say").innerHTML = `Step ${steps}. The ground ${Math.abs(s) < .16 ? "is flat, but you're on a <b>hilltop</b>. Any step goes down"
      : `goes down to the <b>${s > 0 ? "left" : "right"}</b>, ${Math.abs(s) > 1.2 ? "steeply" : "gently"}`}.`;
  }
  const step = (d) => { if (walk || (seen && found())) return; trail.push(x);
    const was = slope(x);
    x = Math.max(-1.5, Math.min(1.5, x + d * .13)); steps++;
    /* stepped right across the valley floor: slide back into it, or you'd hop over it forever */
    if (was * d < 0 && slope(x) * d > 0) for (let i = 0; i < 60; i++) x -= .1 * slope(x);
    draw(); feel(); };
  function fresh() {
    clearInterval(walk); walk = 0;
    flip = Math.random() < .5 ? 1 : -1; x = (Math.random() < .5 ? -1 : 1) * (1.36 + Math.random() * .1);
    steps = 0; seen = false; trail = []; draw(); feel();
  }
  $("#hl-l").addEventListener("click", () => step(-1));
  $("#hl-r").addEventListener("click", () => step(1));
  $("#hl-new").addEventListener("click", fresh);
  root.querySelectorAll("[data-lr]").forEach(b => b.addEventListener("click", () => {
    clearInterval(walk);
    const lr = +b.dataset.lr;
    x = 1.45 * Math.sign(x || 1); trail = []; steps = 0; seen = true;
    walk = setInterval(() => {
      trail.push(x); x = Math.max(-1.55, Math.min(1.55, x - lr * .35 * slope(x))); steps++; draw();
      $("#hl-say").textContent = `The machine walks… step ${steps}`;
      if (found() && Math.abs(slope(x)) < .03 || steps >= 40) {
        clearInterval(walk); walk = 0;
        $("#hl-say").innerHTML = found() ? `<b class="acc">Down in ${steps} steps.</b> Each step is slope × step size, so it slows down by itself near the bottom. ${where()}`
          : lr < .1 ? "40 steps and still on the way. Small steps are safe and <b>slow</b>."
          : "It keeps jumping <b>over</b> the valley and never settles. That's a learning rate that's too big. Try it in the garden too.";
      }
    }, 90);
  }));
  cleanup(() => clearInterval(walk));
  fresh();
}

export default async function render(root) {
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("grow", "Grow a neural network",
      `Nobody writes the weights inside a model — they are <b>grown by
       training</b>. Here is the entire recipe, no shortcuts: measure the error,
       nudge every weight a tiny bit to reduce it, repeat. That is all
       "learning" ever was.`)}

    <div class="lab-grid">
      <div class="card col-12 exp">
        <h3><span class="exp-tag sim">GAME</span> the hill in the fog</h3>
        <div class="exp-hint">Start with just <b>one</b> weight. Left and right change it. Your height is how
          wrong the answers are, so you want to go <b>down</b>. But there's fog: you only feel the
          slope under your feet. In Moria, Gandalf had the same problem and followed his nose. So does training.</div>
        <svg class="hill" id="hl-svg" viewBox="0 0 900 220" role="img" aria-label="a hill in fog"></svg>
        <div class="btn-row" style="align-items:center">
          <button id="hl-l">◀ step left</button><button id="hl-r">step right ▶</button>
          <span id="hl-say" class="learn" style="flex:1;min-width:220px" aria-live="polite"></span></div>
        <div class="btn-row" style="align-items:center"><span class="dim" style="font-size:12px">or let the machine walk, with</span>
          <button class="mini" data-lr="0.01" disabled>baby steps</button><button class="mini" data-lr="0.35" disabled>good steps</button>
          <button class="mini" data-lr="1.2" disabled>giant steps</button><button class="mini" id="hl-new">new hill</button></div>
      </div>
      <div class="card col-7 exp">
        <h3><span class="exp-tag real">REAL</span> the garden</h3>
        <div class="exp-hint">Colored regions = what the net predicts (the border
          between them is its <b>decision boundary</b>). <b>Filled dots</b> = data
          it trains on; <b>hollow dots</b> = a test set it never sees. Press
          <b>train</b> — the bending <i>is</i> learning. <b>Click or scribble
          on the field</b> to drop your own teal points (shift = pink) — you
          become the teacher.</div>
        <div class="grow-wrap">
          <div class="grow-stage">
            <canvas id="cv" width="440" height="440"></canvas>
            <div class="pt-legend">
              <span><i style="background:var(--accent)"></i>class 1</span>
              <span><i style="background:var(--pink)"></i>class 0</span>
              <span data-tip="hollow dots are the TEST set — the net never trains on them. Honest score = test accuracy."><i style="background:none;border:1.5px solid var(--fg);border-radius:50%"></i>test</span>
              <span id="gstats" style="margin-left:auto"></span>
            </div>
          </div>
          <div class="grow-side">
            <canvas class="loss-cv" id="losscv" width="300" height="90"></canvas>
            <div class="dim mono" style="font-size:11.5px;margin:4px 0 8px">
              loss — how wrong it is, lower = better</div>
            <div class="ctl-row"><label>dataset</label>
              <select id="dset">${DATASETS.map(d => `<option>${d}</option>`).join("")}</select></div>
            <div class="ctl-row"><label>hidden neurons</label>
              <input id="nhid" type="range" min="1" max="16" step="1" value="6">
              <span class="val" id="nhid-v">6</span></div>
            <div class="ctl-row"><label>hidden layers</label>
              <input id="nlay" type="range" min="1" max="3" step="1" value="1">
              <span class="val" id="nlay-v">1</span></div>
            <div class="ctl-row"><label>learn rate</label>
              <input id="lr" type="range" min="0.02" max="2" step="0.02" value="0.5">
              <span class="val" id="lr-v">0.5</span></div>
            <div class="dim" id="lr-note" style="font-size:11.5px;min-height:14px"></div>
            <div class="ctl-row"><label>activation</label>
              <select id="act" data-tip="the 'squish' shape from the Neuron tab — tanh is a friendly default"><option>tanh</option><option>relu</option><option>sigmoid</option></select></div>
            <div class="btn-row">
              <button id="b-train" class="primary">▶ train</button>
              <button id="b-step">step ×50</button>
              <button id="b-reset">reset</button>
              <button id="b-data">new data</button>
            </div>
          </div>
        </div>
      </div>

      <div class="col-5" style="display:flex;flex-direction:column;gap:12px">
        <div class="card learn">
          <h2>what you just watched</h2>
          <p><b>Forward:</b> each point's (x, y) goes in, the net guesses class
          0 or 1. <b>Measure:</b> compare the guess with the true label —
          that's the <span class="w">loss</span> (here: <i>cross-entropy</i>,
          the same loss real classifiers use). <b>Nudge:</b> every weight
          gets adjusted a hair in the direction that would have lowered the
          loss (<span class="w">backpropagation</span> — a clever way to share
          the blame fairly). Repeat a few thousand times.</p>
          <p class="dim">Each step here is one <b>epoch</b> — a pass over the
          whole training set at once. Real training instead uses
          <b>mini-batches</b>: small random handfuls per step, because the
          full set never fits in memory (and noisy steps escape ruts better).</p>
          <div class="big-q">The boundary you see is not drawn by anyone. It
          emerges from the weight numbers — and every one of those numbers was
          found by the loop, not designed.</div>
          <p id="paramline"></p>
          <p>LLMs do the identical dance, just bigger: predict the next token,
          measure how wrong, nudge <b>billions</b> of weights, for weeks, on
          thousands of GPUs. That's the whole magic trick — stamina.</p>
          <p class="dim" style="font-size:12px">Number 5 in Short Circuit screamed
          it first: <b>"More input!"</b> — the robot starved for data. That hunger
          is the entire appetite behind pretraining. The lightning bolt awakening
          is the fairy tale; the input is the true story.</p>
          ${reel("WarGames", 1983, `
            <p>Joshua — the WOPR — learns that nuclear war is unwinnable the only
            way machines learn anything: by playing it against itself, thousands of
            games a second, until the futility is exhausted. <i>"The only winning
            move is not to play."</i> Strip the warhead and that scene IS this
            lesson — try, measure, adjust, repeat, at inhuman speed.</p>
            <p><span class="reel-wrong">What the movie added:</span> a machine that
            understands WHAT it learned. Yours adjusts numbers; it never knows
            why they work.</p>
            <p><button class="mini" data-joshua>▦ shall we play a game?</button></p>`)}
          ${deeper("how the blame is shared — the chain rule, honestly", `
            <p>Every weight asks: <i>"how much did <b>I</b> contribute to the error,
            and which way should I move to shrink it?"</i> The answer is a
            derivative — and the trick that makes it computable is the chain rule
            from calculus, applied backward through the layers.</p>
            <p>Picture blame flowing backwards like water through pipes. The loss
            at the end says "you were too high by this much." The last layer asks:
            which of my inputs pushed me up? Each weight there gets blame
            proportional to <b>its input × how much the output cared</b>. Then the
            blame passes one layer down: each neuron below inherits blame
            proportional to the weights connecting it upward — and the question
            repeats. One backward sweep, and every weight in the network knows its
            share. That's backpropagation: nothing mystical, just the chain rule
            <span class="mono" style="font-size:12px">∂L/∂w = ∂L/∂out · ∂out/∂h · ∂h/∂w</span>
            applied layer by layer.</p>
            <p>The step size is the <b>learning rate</b> — too big and training
            oscillates off the walls (watch the loss spike when you crank it);
            too small and you wait forever. Real training uses a few extras on
            top: momentum (keep rolling in directions that keep working),
            Adam (per-weight adaptive rates), and batches for noise. But the
            skeleton is exactly what you watched: forward, measure, blame
            backwards, nudge.</p>`)}
        </div>
        <div class="card exp">
          <h3><span class="exp-tag sim">PUZZLE</span> the XOR wall</h3>
          <div class="exp-hint">Set dataset <b>xor</b>, then shrink hidden
            neurons to <b>1</b> and train — watch it fail forever. That single
            neuron draws one straight line; XOR needs more. Now grow it
            (6+ neurons) and watch it win. <b>Capacity matters</b> — this is why
            models keep getting bigger.</div>
        </div>
        <div class="card exp">
          <h3><span class="exp-tag sim">PUZZLE</span> the memorizer</h3>
          <div class="exp-hint">Pick <b>spiral</b>, crank hidden neurons to
            <b>16</b> and layers to <b>3</b>, then train long. Train accuracy
            hits ~100% while <b>test accuracy lags</b> — the net memorized the
            dots instead of finding the rule. That gap is <b>overfitting</b>,
            the #1 enemy of every real model.</div>
        </div>
      </div>
    </div>
    ${synthesis("grow")}
  </div></div>`;

  /* ---------------- state ---------------- */
  let data = makeData("blobs");
  let train = [], test = [];
  function splitData() {   /* deterministic 70/30 hold-out */
    train = data.filter((_, i) => i % 10 >= 3);
    test = data.filter((_, i) => i % 10 < 3);
  }
  splitData();
  let net = new MLP([2, 6, 1], "tanh");
  let epochs = 0, running = false, raf = 0, losses = [];
  const cv = root.querySelector("#cv");
  const ctx = cv.getContext("2d");
  const BG_N = 88;                          // boundary grid resolution
  const off = document.createElement("canvas");
  off.width = off.height = BG_N;
  const offctx = off.getContext("2d");
  const img = offctx.createImageData(BG_N, BG_N);

  const cA = [94, 234, 212], cB = [244, 114, 182], bg = [12, 14, 18];

  function drawBoundary() {
    const d = img.data;
    for (let gy = 0; gy < BG_N; gy++) {
      for (let gx = 0; gx < BG_N; gx++) {
        const x = -1 + 2 * gx / (BG_N - 1);
        const y = 1 - 2 * gy / (BG_N - 1);
        const p = net.predict([x, y]);
        const k = (gy * BG_N + gx) * 4;
        /* lerp bg→pink→teal by p */
        const c = p < 0.5
          ? cB.map((v, i) => bg[i] + (v - bg[i]) * (1 - 2 * p) * 0.75)
          : cA.map((v, i) => bg[i] + (v - bg[i]) * (2 * p - 1) * 0.75);
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    offctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, cv.width, cv.height);
    /* points — filled = train, hollow = test set the net never sees */
    const W = cv.width, H = cv.height;
    for (const p of train) {
      const px = (p.x[0] + 1) / 2 * W, py = (1 - p.x[1]) / 2 * H;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, 7);
      ctx.fillStyle = p.y ? "#5eead4" : "#f472b6";
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 1;
      ctx.stroke();
    }
    for (const p of test) {
      const px = (p.x[0] + 1) / 2 * W, py = (1 - p.x[1]) / 2 * H;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, 7);
      ctx.strokeStyle = p.y ? "#5eead4" : "#f472b6";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  function drawLoss() {
    const c = root.querySelector("#losscv");
    const g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    const hs = losses.slice(-1500);
    if (hs.length < 2) return;
    const maxL = Math.max(...hs, 0.5);
    /* baseline */
    g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, c.height - 6); g.lineTo(c.width, c.height - 6); g.stroke();
    g.beginPath();
    hs.forEach((l, i) => {
      const x = i / (hs.length - 1) * (c.width - 8) + 4;
      const y = c.height - 8 - (l / maxL) * (c.height - 26);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.strokeStyle = "#a78bfa"; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = "#5f6b80"; g.font = "9px monospace";
    g.fillText(`loss ${hs[hs.length - 1].toFixed(3)}`, 6, 12);
  }

  function stats() {
    const acc = net.accuracy(train);
    const accTe = net.accuracy(test);
    const gap = acc - accTe;
    root.querySelector("#gstats").innerHTML =
      `epoch <b class="acc">${epochs}</b> · acc <b class="acc">${(acc * 100).toFixed(0)}%</b>
       train / <b class="${accTe > 0.89 ? "acc" : "dim"}">${(accTe * 100).toFixed(0)}%</b>
       <span data-tip="accuracy on points the net never trained on">test</span>
       ${gap > 0.08 && epochs > 300 ? `<span class="dim"
         data-tip="train ≫ test = it drew the dots, not the rule">— overfitting</span>` : ""}`;
    const tm = QL.models.find(m => m.name === QL.teach) || QL.models[0];
    const pnum = tm && tm.param_size ? parseSize(tm.param_size) : 0;
    root.querySelector("#paramline").innerHTML = tm && pnum
      ? `this network: <b>${net.nParams()} weights</b> · ${esc(tm.name)}:
         <b>~${fmt.num(pnum)}</b> — same math, ${fmt.big(pnum / net.nParams())}× more`
      : `this network: <b>${net.nParams()} weights</b>`;
    const dset = root.querySelector("#dset").value;
    const nhid = +root.querySelector("#nhid").value;
    if (acc >= 0.9 && epochs > 200) PROG.mark("grow", "trained", true);
    if (dset === "xor") {
      if (nhid <= 1 && epochs > 1500 && acc < 0.78) PROG.mark("grow", "xor_fail");
      if (nhid >= 4 && acc >= 0.92 && epochs > 300) PROG.mark("grow", "xor_win");
    } else if (acc >= 0.92 && epochs > 300) {
      PROG.mark("grow", "trained");
    }
    return acc;
  }

  function steps(n) {
    for (let i = 0; i < n; i++) {
      losses.push(net.trainStep(train, +root.querySelector("#lr").value));
      epochs++;
    }
    if (losses.length > 6000) losses = losses.slice(-3000);
    drawBoundary(); drawLoss(); stats();
  }

  function frame() {
    if (!running) return;
    steps(8);
    raf = requestAnimationFrame(frame);
  }

  function rebuild() {
    const nh = +root.querySelector("#nhid").value;
    const nl = +root.querySelector("#nlay").value;
    net = new MLP([2, ...Array(nl).fill(nh), 1], root.querySelector("#act").value);
    epochs = 0; losses = [];
    drawBoundary(); drawLoss(); stats();
  }

  const bTrain = root.querySelector("#b-train");
  function setRun(on) {
    running = on;
    bTrain.textContent = on ? "⏸ pause" : "▶ train";
    bTrain.classList.toggle("primary", !on);
    if (on) raf = requestAnimationFrame(frame); else cancelAnimationFrame(raf);
  }
  bTrain.addEventListener("click", () => setRun(!running));
  root.querySelector("#b-step").addEventListener("click", () => steps(50));
  root.querySelector("#b-reset").addEventListener("click", rebuild);
  root.querySelector("#b-data").addEventListener("click", () => {
    data = makeData(root.querySelector("#dset").value); splitData(); rebuild();
  });
  root.querySelector("#dset").addEventListener("change", () => {
    data = makeData(root.querySelector("#dset").value); splitData(); rebuild();
  });
  for (const [id, vid] of [["nhid", "nhid-v"], ["nlay", "nlay-v"], ["lr", "lr-v"]]) {
    root.querySelector("#" + id).addEventListener("input", e => {
      root.querySelector("#" + vid).textContent = e.target.value;
      if (id === "lr") {
        root.querySelector("#lr-note").textContent = +e.target.value > 1.4
          ? "careful — steps this big overshoot; watch the loss bounce instead of falling"
          : +e.target.value < 0.1
            ? "steps this small learn at a crawl — patience required"
            : "";
      } else rebuild();
    });
  }
  root.querySelector("#act").addEventListener("change", rebuild);
  hill(root);

  /* click or scribble on the field → drop your own training points */
  let painting = false, lastPX = -1, lastPY = -1;
  function dropPoint(e) {
    const r = cv.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    if (Math.hypot(px - lastPX, py - lastPY) < 9) return;  // don't blob
    lastPX = px; lastPY = py;
    const p = { x: [px / r.width * 2 - 1, 1 - py / r.height * 2],
                y: e.shiftKey ? 0 : 1 };
    train.push(p); data.push(p);
    drawBoundary(); stats();
  }
  cv.addEventListener("pointerdown", (e) => {
    painting = true; lastPX = -1; cv.setPointerCapture(e.pointerId);
    dropPoint(e);
  });
  cv.addEventListener("pointermove", (e) => { if (painting) dropPoint(e); });
  const stopPaint = () => { painting = false; };
  cv.addEventListener("pointerup", stopPaint);
  cv.addEventListener("pointercancel", stopPaint);

  drawBoundary(); stats();
  cleanup(() => { running = false; cancelAnimationFrame(raf); });
}
