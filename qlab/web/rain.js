/* The rain — every number that falls is a real weight, read out of a model
   file on this disk. (No readable file → random numbers, and it says so.) */
"use strict";
import { get, esc, fmt } from "./app.js";

const CW = 74, RH = 19, STEP = 70;          // cell width, row height, ms per step

export async function realWeights(name, n = 512) {
  return get(`/api/models/${encodeURIComponent(name)}/weights?n=${n}`);
}

export const num = (v) => (v < 0 ? "" : " ") + v.toFixed(4);

/* canvas: where it falls · cap: the caption that says what you are looking at */
export function rain(canvas, cap, model) {
  const g = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let vals = [], info = null, cols = [], grid = [], rows = 0, next = 0;
  let timer = 0, seen = true, dead = false, hot = null;

  const say = () => {
    cap.innerHTML = info
      ? `falling: real weights of <b>${esc(model)}</b> · <span class="mono">${esc(info.tensor)}</span>
         · read at byte ${fmt.num(info.offset)} of the file on your disk`
      : vals.length ? "falling: random numbers — a cartoon, until there is a model file here to read" : "";
  };

  function size() {
    const r = canvas.getBoundingClientRect(), k = devicePixelRatio || 1;
    if (!r.width) return;
    canvas.width = r.width * k; canvas.height = r.height * k;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.font = '12.5px "JetBrains Mono", ui-monospace, monospace';
    g.textBaseline = "top";
    rows = Math.ceil(r.height / RH);
    const n = Math.ceil(r.width / CW);
    grid = Array.from({ length: n }, () => Array(rows).fill(-1));
    cols = Array.from({ length: n }, () => ({ y: -Math.floor(Math.random() * rows * 1.6), slow: 1 + (Math.random() * 3 | 0) }));
    if (still && vals.length) for (let c = 0; c < n; c++) for (let y = 0; y < rows; y++) put(c, y, Math.random() * .5 + .1);
  }

  function cell(c, y, style) {
    const v = vals[grid[c][y]];
    if (v === undefined) return;
    g.clearRect(c * CW, y * RH, CW, RH);
    g.fillStyle = style || (v < 0 ? "#a78bfa" : "#5eead4");
    g.fillText(num(v), c * CW + 6, y * RH + 3);
  }
  function put(c, y, alpha) {
    grid[c][y] = next++ % vals.length;
    g.globalAlpha = alpha; cell(c, y); g.globalAlpha = 1;
  }

  let t = 0;
  function step() {
    t++;
    /* fade what already fell */
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "rgba(0,0,0,.05)";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.globalCompositeOperation = "source-over";
    cols.forEach((col, c) => {
      if (t % col.slow) return;
      if (col.y >= 0 && col.y < rows) cell(c, col.y);
      col.y++;
      if (col.y >= 0 && col.y < rows) { grid[c][col.y] = next++ % vals.length; cell(c, col.y, "#f0fffb"); }
      if (col.y > rows + 6) col.y = -Math.floor(Math.random() * rows);
    });
    if (hot && grid[hot.c]?.[hot.y] >= 0) cell(hot.c, hot.y, "#eec98a");
  }
  const run = () => {
    clearInterval(timer); timer = 0;
    if (!dead && !still && seen && !document.hidden && vals.length) timer = setInterval(step, STEP);
  };

  /* point at a number → it tells you which weight it is */
  const move = (e) => {
    const r = canvas.getBoundingClientRect();
    const c = (e.clientX - r.left) / CW | 0, y = (e.clientY - r.top) / RH | 0;
    const i = grid[c]?.[y];
    hot = i >= 0 ? { c, y } : null;
    if (hot && info) cap.innerHTML = `weight <b>#${i}</b> of <span class="mono">${esc(info.tensor)}</span>
      = <b>${vals[i]}</b> — nobody typed this number. training found it.`;
  };
  const leave = () => { hot = null; say(); };
  const host = canvas.parentElement;
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerleave", leave);

  const ro = new ResizeObserver(size); ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }); io.observe(canvas);
  document.addEventListener("visibilitychange", run);

  (async () => {
    try { info = model ? await realWeights(model) : null; } catch (e) { info = null; }
    if (dead) return;
    vals = info?.values?.length ? info.values : Array.from({ length: 512 }, () => (Math.random() + Math.random() + Math.random() - 1.5) * .12);
    say(); size(); run();
  })();

  return () => { dead = true; clearInterval(timer); ro.disconnect(); io.disconnect();
    document.removeEventListener("visibilitychange", run); };
}
