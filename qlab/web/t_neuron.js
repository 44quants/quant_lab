/* Tab 3 — Neuron: weighted sum + squish. The atom of every model. */
import { QL, esc, h, fmt, labHead, synthesis, PROG, getArch, toast, reel } from "./app.js";

const FNS = {
  step:    { f: z => z > 0 ? 1 : 0,            label: "step (the 1958 original)" },
  sigmoid: { f: z => 1 / (1 + Math.exp(-z)),   label: "sigmoid" },
  relu:    { f: z => Math.max(0, z),           label: "relu (what your models mostly use)" },
  tanh:    { f: z => Math.tanh(z),             label: "tanh" },
};

export default async function render(root) {
  let params = 0, teach = QL.teach || "";
  if (teach) { try { params = (await getArch(teach)).params || 0; } catch (e) {} }

  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("neuron", "One neuron",
      `A neuron is embarrassingly small math: <b>multiply each input by a weight,
       add a bias, squish the result</b>. Stack billions of them and you get a
       language model. Play with one until it stops being impressive.`)}

    <div class="lab-grid">
      <div class="card col-7 exp">
        <h3><span class="exp-tag sim">TOY</span> be the computer</h3>
        <div class="exp-hint">Drag inputs <b>x</b> and knobs <b>w</b>/<b>b</b>.
          Output = f(x₁·w₁ + x₂·w₂ + x₃·w₃ + b).</div>
        <div class="svg-scroll"><svg class="lab-svg" id="nsvg" viewBox="0 0 560 250"></svg></div>
        <div class="n-ctl" id="nctl"></div>
      </div>

      <div class="col-5" style="display:flex;flex-direction:column;gap:12px">
        <div class="card exp">
          <h3><span class="exp-tag sim">TOY</span> activation: the squish</h3>
          <div class="ctl-row"><label>function</label>
            <select id="fn">${Object.entries(FNS).map(([k, v]) =>
              `<option value="${k}"${k === "sigmoid" ? " selected" : ""}>${v.label}</option>`).join("")}</select>
          </div>
          <svg class="fn-plot" id="fplot" viewBox="0 0 300 160"></svg>
          <div class="dim" style="font-size:12px;margin-top:6px">Without the squish,
            any stack of layers collapses into one linear function — all of deep
            learning lives in this little curve.</div>
        </div>

        <div class="card exp">
          <h3><span class="exp-tag sim">PUZZLE</span> build a logic gate</h3>
          <div class="exp-hint">Use only <b>x₁, x₂</b> (set w₃ ≈ 0). With inputs
            as 0/1, make the neuron fire <b>only when both inputs are on</b> —
            that's an AND gate. WarGames opens with one: two officers, two keys,
            and the missile only flies if <b>both</b> turn. Right now one key is
            enough, which is bad news. Which knob fixes it?</div>
          <div class="btn-row">
            <button id="gate-check" class="primary">check my gate</button>
            <button class="mini" data-preset="1,1,-1.5" data-tip="sets the answer directly — the puzzle is more fun if you don't">show me: AND</button>
            <button class="mini" data-preset="1,1,-0.5">OR</button>
            <button class="mini" data-preset="-2,0,1">NOT x₁</button>
          </div>
          <div id="gate-out" style="margin-top:8px"></div>
        </div>

        <div class="card learn">
          <h2>scale check</h2>
          <p>This page: <b>1</b> neuron, <b>4</b> learnable numbers
          (3 weights + 1 bias) — the x's are data, not the neuron.</p>
          ${params ? `<p>${esc(teach)}: <b>${fmt.num(params)}</b> parameters —
          the same kind of numbers, <b>${fmt.big(params / 4)}×</b> more of them,
          and zero of them set by hand.</p>` : `<p>Your smallest local model
          still holds <b>hundreds of millions</b> of these numbers.</p>`}
          <p class="dim">Fun fact: this one neuron can build AND, OR, NAND —
          but <b>never XOR</b> (one straight line can't split it). That failure
          is the entire reason networks have <b>layers</b>.</p>
          ${reel("Tron", 1982, `
            <p>The inside of a computer, according to Tron: a neon city full of
            little people — programs with faces, grudges, gladiator games. Wonderful
            cinema, exactly wrong. There is nobody in your GPU — no city, no tiny
            poet — just multiply-add-squish, billions of times a second, in total
            silence.</p>
            <p>If that's a letdown, flip it: <b>no little person writes the poem —
            the arithmetic does.</b> That's the real magic trick: there was never
            a magician.</p>`)}
          <p class="dim">Next tab: instead of tuning weights by hand like a
          caveman, you'll <b>grow</b> them automatically — and hit that XOR
          wall for real.</p>
        </div>
      </div>
    </div>
    ${synthesis("neuron")}
  </div></div>`;

  /* ---------------- state ---------------- */
  const S = { x: [0.5, 1, 0], w: [1, 1, 0], b: -0.5, fn: "sigmoid", shown: false };
  const svg = root.querySelector("#nsvg");
  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a) => { const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };

  const IX = [80, 80, 80], IY = [45, 125, 205], SX = 300, SY = 125, OX = 470, OY = 125;

  function z() { return S.x[0] * S.w[0] + S.x[1] * S.w[1] + S.x[2] * S.w[2] + S.b; }
  function y(zz = z(), fn = S.fn) { return FNS[fn].f(zz); }

  function draw() {
    const zz = z(), yy = y(zz);
    svg.innerHTML = "";
    /* wires */
    for (let i = 0; i < 3; i++) {
      const w = S.w[i];
      const lw = el("line", { x1: IX[i] + 16, y1: IY[i], x2: SX - 18, y2: SY,
        class: "wire" });
      lw.setAttribute("stroke-width", 1 + Math.abs(w) * 1.8);
      lw.setAttribute("stroke", Math.abs(w) < 0.05 ? "var(--line)"
        : w > 0 ? "var(--accent)" : "var(--pink)");
      svg.appendChild(lw);
      /* weight label */
      const lx = (IX[i] + 16 + SX - 18) / 2, ly = (IY[i] + SY) / 2 - 7;
      const t = el("text", { x: lx, y: ly, "text-anchor": "middle", class: "svg-label" });
      t.textContent = `w${i + 1}=${w.toFixed(1)}`;
      t.setAttribute("fill", Math.abs(w) < 0.05 ? "var(--dim)"
        : w > 0 ? "var(--accent)" : "var(--pink)");
      svg.appendChild(t);
    }
    /* bias wire */
    const bw = el("line", { x1: SX - 4, y1: 236, x2: SX - 4, y2: SY + 24, class: "wire" });
    bw.setAttribute("stroke", "var(--accent2)"); bw.setAttribute("stroke-width", "1.6");
    svg.appendChild(bw);
    const bt = el("text", { x: SX - 4, y: 246, "text-anchor": "middle", class: "svg-cap" });
    bt.textContent = `b=${S.b.toFixed(1)}`; bt.setAttribute("fill", "var(--accent2)");
    svg.appendChild(bt);

    /* input nodes */
    for (let i = 0; i < 3; i++) {
      const g = el("g", {});
      g.appendChild(el("circle", { cx: IX[i], cy: IY[i], r: 16,
        class: "nnode" + (S.x[i] > 0.5 ? " lit" : "") }));
      const t1 = el("text", { x: IX[i], y: IY[i] + 4, "text-anchor": "middle", class: "svg-label" });
      t1.textContent = `x${i + 1}`; g.appendChild(t1);
      const t2 = el("text", { x: IX[i], y: IY[i] + 30, "text-anchor": "middle", class: "svg-cap" });
      t2.textContent = S.x[i].toFixed(1); g.appendChild(t2);
      svg.appendChild(g);
    }
    /* sum node */
    const sumG = el("g", { "data-tip": "Σ (sigma) just means \"add it all up\": x₁·w₁ + x₂·w₂ + x₃·w₃ + b" });
    sumG.appendChild(el("circle", { cx: SX, cy: SY, r: 22, class: "nnode" }));
    const st = el("text", { x: SX, y: SY + 4, "text-anchor": "middle", class: "svg-big" });
    st.textContent = "Σ"; sumG.appendChild(st);
    svg.appendChild(sumG);
    const zt = el("text", { x: SX, y: SY - 34, "text-anchor": "middle", class: "svg-label" });
    zt.textContent = `z = ${zz.toFixed(2)}`; svg.appendChild(zt);

    /* arrow to output */
    const aw = el("line", { x1: SX + 24, y1: SY, x2: OX - 26, y2: SY, class: "wire" });
    svg.appendChild(aw);
    const ft = el("text", { x: (SX + OX) / 2, y: SY - 8, "text-anchor": "middle", class: "svg-cap" });
    ft.textContent = `f(z) = ${S.fn}`; svg.appendChild(ft);

    /* output node */
    const glow = yy > 0.5;
    const oc = el("circle", { cx: OX, cy: OY, r: 24, class: "nnode" + (glow ? " lit" : "") });
    svg.appendChild(oc);
    const glowC = el("circle", { cx: OX, cy: OY, r: 10 + 13 * yy,
      fill: "var(--accent)", opacity: 0.15 + 0.5 * yy });
    svg.appendChild(glowC);
    svg.appendChild(oc.cloneNode(true));
    const ot = el("text", { x: OX, y: OY + 5, "text-anchor": "middle",
      class: "svg-big", fill: yy > 0.5 ? "var(--accent)" : "var(--fg)" });
    ot.textContent = yy.toFixed(2); svg.appendChild(ot);
    const ol = el("text", { x: OX, y: OY + 42, "text-anchor": "middle", class: "svg-cap" });
    ol.textContent = yy > 0.5 ? "FIRES" : "quiet";
    ol.setAttribute("fill", glow ? "var(--green)" : "var(--dim)");
    svg.appendChild(ol);

    drawPlot(zz);
    if (yy > 0.9) PROG.mark("neuron", "lit", true);
  }

  /* ---------------- activation plot ---------------- */
  const fplot = root.querySelector("#fplot");
  function drawPlot(zz) {
    const W = 300, H = 160, pad = 18;
    fplot.innerHTML = "";
    const x0 = pad, x1 = W - pad, y0 = H - pad, y1 = pad;
    /* axes */
    fplot.appendChild(el("line", { x1: x0, y1: (y0 + y1) / 2, x2: x1, y2: (y0 + y1) / 2,
      stroke: "var(--line)", "stroke-width": 1 }));
    fplot.appendChild(el("line", { x1: (x0 + x1) / 2, y1: y0, x2: (x0 + x1) / 2, y2: y1,
      stroke: "var(--line)", "stroke-width": 1 }));
    const pts = [];
    for (let i = 0; i <= 100; i++) {
      const z = -6 + 12 * i / 100;
      let v = FNS[S.fn].f(z);
      if (S.fn === "relu") v = Math.min(1.2, v / 6);   // scale relu into view
      const px = x0 + (x1 - x0) * i / 100;
      const py = y0 - (y0 - y1) * Math.max(0, Math.min(1.15, v));
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    fplot.appendChild(el("polyline", { points: pts.join(" "),
      fill: "none", stroke: "var(--accent2)", "stroke-width": 2 }));
    /* z marker */
    const mx = (x0 + x1) / 2 + (zz / 12) * (x1 - x0);
    let v = FNS[S.fn].f(zz);
    if (S.fn === "relu") v = Math.min(1.2, v / 6);
    const my = y0 - (y0 - y1) * Math.max(0, Math.min(1.15, v));
    fplot.appendChild(el("line", { x1: mx, y1: y0, x2: mx, y2: my,
      stroke: "var(--accent)", "stroke-dasharray": "3 3", "stroke-width": 1 }));
    fplot.appendChild(el("circle", { cx: mx, cy: my, r: 5, fill: "var(--accent)" }));
    const cap = el("text", { x: mx, y: y0 + 12, "text-anchor": "middle", class: "svg-cap" });
    cap.textContent = `z=${zz.toFixed(1)}`; fplot.appendChild(cap);
  }

  /* ---------------- controls ---------------- */
  const ctl = root.querySelector("#nctl");
  const sliders = [];
  const defs = [
    { k: "x₁", min: 0, max: 1, step: 0.05, v: S.x[0], get: () => S.x[0], set: x => S.x[0] = x },
    { k: "w₁", min: -3, max: 3, step: 0.1, v: S.w[0], get: () => S.w[0], set: x => S.w[0] = x },
    { k: "x₂", min: 0, max: 1, step: 0.05, v: S.x[1], get: () => S.x[1], set: x => S.x[1] = x },
    { k: "w₂", min: -3, max: 3, step: 0.1, v: S.w[1], get: () => S.w[1], set: x => S.w[1] = x },
    { k: "x₃", min: 0, max: 1, step: 0.05, v: S.x[2], get: () => S.x[2], set: x => S.x[2] = x },
    { k: "w₃", min: -3, max: 3, step: 0.1, v: S.w[2], get: () => S.w[2], set: x => S.w[2] = x },
    { k: "b (bias)", min: -4, max: 4, step: 0.1, v: S.b, get: () => S.b, set: x => S.b = x },
  ];
  for (const d of defs) {
    const row = h(`<div class="ctl-row"><label>${d.k}</label>
      <input type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${d.v}">
      <span class="val">${d.v.toFixed(1)}</span></div>`);
    const r = row.querySelector("input"), val = row.querySelector(".val");
    r.addEventListener("input", () => {
      d.set(+r.value); val.textContent = (+r.value).toFixed(1);
      S.shown = false;
      PROG.mark("neuron", "played", true);
      draw();
    });
    d.r = r; d.val = val;
    sliders.push(d);
    ctl.appendChild(row);
  }
  root.querySelector("#fn").addEventListener("change", e => { S.fn = e.target.value; draw(); });

  /* presets + gate check */
  root.querySelectorAll("[data-preset]").forEach(b =>
    b.addEventListener("click", () => {
      const [w1, w2, bb] = b.dataset.preset.split(",").map(Number);
      S.w[0] = w1; S.w[1] = w2; S.w[2] = 0; S.b = bb; S.fn = "step"; S.shown = true;
      root.querySelector("#fn").value = "step";
      sliders.forEach(d => { d.r.value = d.get(); d.val.textContent = d.get().toFixed(1); });
      draw();
    }));

  root.querySelector("#gate-check").addEventListener("click", () => {
    const out = root.querySelector("#gate-out");
    const tt = [];
    for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const zz = a * S.w[0] + b * S.w[1] + 0 * S.w[2] + S.b;
      tt.push(y(zz) > 0.5 ? 1 : 0);
    }
    const names = {
      "0,0,0,1": "AND — fires only when both inputs are on. You built logic from arithmetic!",
      "0,1,1,1": "OR — fires when either input is on.",
      "0,0,1,0": "x₁ AND-NOT x₂.",
      "0,1,0,0": "x₂ AND-NOT x₁.",
      "1,1,1,0": "NAND — the universal gate: all of computing hides in this one.",
      "1,0,0,0": "NOR — NAND's twin, also universal.",
      "0,0,1,1": "copies x₁ — the neuron learned an identity.",
      "0,1,0,1": "copies x₂.",
      "1,1,0,0": "NOT x₁.",
      "1,0,1,0": "NOT x₂.",
      "0,1,1,0": "XOR — impossible for one neuron! No single straight line can split it. Layers exist because of this truth table.",
      "1,0,0,1": "XNOR — equally impossible for one neuron. It needs a layer of friends.",
      "0,0,0,0": "always off — a very sleepy neuron.",
      "1,1,1,1": "always on — equally sleepy.",
    };
    const key = tt.join(",");
    const name = names[key] || "no classic gate — tune weights/bias and retry";
    out.innerHTML = `<div class="learn">truth table (x₁x₂ → out):
      <span class="mono acc">00→${tt[0]} 01→${tt[1]} 10→${tt[2]} 11→${tt[3]}</span>
      <br><b>${esc(name)}</b>${key === "0,0,0,1" ? (S.shown
        ? `<br>That's our answer, though. Press OR, then find AND with your own sliders to earn the quest.`
        : `<br>Two keys, one launch. The launch room is safe.`) : ""}</div>`;
    if (key === "0,0,0,1" && !S.shown) PROG.mark("neuron", "gate");
  });

  draw();
}
