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

export default async function render(root) {
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("grow", "Grow a neural network",
      `Nobody writes the weights inside a model — they are <b>grown by
       training</b>. Here is the entire recipe, no shortcuts: measure the error,
       nudge every weight a tiny bit to reduce it, repeat. That is all
       "learning" ever was.`)}

    <div class="lab-grid">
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
            <p>Every weight asks: <i>"how much did **I** contribute to the error,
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
