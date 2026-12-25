/* Joshua — tic-tac-toe learned from nothing by self-play, the way the WOPR
   did it. A genuine learner, not an animation: one table of numbers, one
   nudge per move, and the draw rate climbs because the table got better. */
"use strict";

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
export const winner = (b) => {
  for (const [x, y, z] of LINES) if (b[x] !== "." && b[x] === b[y] && b[x] === b[z]) return b[x];
  return b.includes(".") ? "" : "=";
};
const put = (b, i, p) => b.slice(0, i) + p + b.slice(i + 1);

export class Joshua {
  constructor() { this.v = new Map(); this.games = 0; this.log = []; this.last = ".........";}
  /* how good is it, for the player who just moved, to have left board b */
  val(b) { return this.v.get(b) ?? 0; }
  pick(b, p, eps) {
    const open = [...b].map((c, i) => c === "." ? i : -1).filter(i => i >= 0);
    if (Math.random() < eps) return open[Math.random() * open.length | 0];
    let best = -9, out = [];
    for (const i of open) {
      const q = this.val(put(b, i, p));
      if (q > best + 1e-9) { best = q; out = [i]; } else if (q > best - 1e-9) out.push(i);
    }
    return out[Math.random() * out.length | 0];
  }
  /* one game against itself, then blame flows back through the moves */
  play() {
    const eps = Math.max(0, .5 * (1 - this.games / 24000));
    let b = ".........", p = "X", w = "";
    const seen = [];
    while (!w) {
      b = put(b, this.pick(b, p, eps), p);
      seen.push(b);
      w = winner(b);
      p = p === "X" ? "O" : "X";
    }
    let target = w === "=" ? 0 : 1;          // the last mover won, or nobody did
    for (let k = seen.length - 1; k >= 0; k--) {
      const old = this.val(seen[k]);
      this.v.set(seen[k], old + .25 * (target - old));
      /* what the opponent can now reach is what I gave away */
      if (k) {
        const prev = seen[k - 1], me = (k % 2 === 0) ? "X" : "O";
        let best = -9;
        for (let i = 0; i < 9; i++) if (prev[i] === ".") best = Math.max(best, this.val(put(prev, i, me)));
        target = -best;
      }
    }
    this.games++; this.last = b;
    this.log.push(w); if (this.log.length > 400) this.log.shift();
    return w;
  }
  rate(w) { return this.log.length ? this.log.filter(x => x === w).length / this.log.length : 0; }
}

const WAIT = (ms) => new Promise(r => setTimeout(r, ms));

export function openJoshua(onSolved) {
  const o = document.createElement("div");
  o.className = "ovl wopr-ovl";
  o.innerHTML = `<div class="wopr" role="dialog" aria-label="WOPR — tic-tac-toe by self-play">
    <div class="wopr-say" aria-live="polite"></div>
    <div class="wopr-main" hidden>
      <div class="wopr-board">${"<button aria-label='cell'></button>".repeat(9)}</div>
      <div class="wopr-side">
        <canvas width="640" height="220"></canvas>
        <div class="wopr-key"><i class="x"></i>X wins <i class="o"></i>O wins <i class="d"></i>nobody wins</div>
        <div class="wopr-stat"></div>
      </div>
    </div>
    <div class="wopr-act"></div></div>`;
  document.body.appendChild(o);
  const $ = (s) => o.querySelector(s);
  const say = $(".wopr-say"), act = $(".wopr-act"), cells = [...o.querySelectorAll(".wopr-board button")];
  let open = true, raf = 0;
  const close = () => { open = false; cancelAnimationFrame(raf); o.remove(); document.removeEventListener("keydown", kd, true); };
  const kd = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", kd, true);
  o.addEventListener("pointerdown", (e) => { if (e.target === o) close(); });

  const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
  async function type(text) {
    say.textContent = "";
    if (quick) { say.textContent = text; return; }
    for (const ch of text) { if (!open) return; say.textContent += ch; await WAIT(ch === "\n" ? 240 : 26); }
  }
  const choose = (opts) => new Promise(res => {
    act.replaceChildren(...opts.map(t => {
      const b = document.createElement("button"); b.textContent = t; b.onclick = () => { act.replaceChildren(); res(t); }; return b;
    }));
    act.firstChild.focus();
  });
  const show = (b) => cells.forEach((c, i) => { c.textContent = b[i] === "." ? "" : b[i]; });

  const J = new Joshua(), hist = [];
  function chart() {
    const c = $("canvas"), g = c.getContext("2d"), W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    const n = hist.length; if (n < 2) return;
    const area = (lo, hi, col) => {
      g.beginPath();
      hist.forEach((h, i) => g.lineTo(i / (n - 1) * W, H - lo(h) * H));
      for (let i = n - 1; i >= 0; i--) g.lineTo(i / (n - 1) * W, H - hi(hist[i]) * H);
      g.fillStyle = col; g.fill();
    };
    area(() => 0, h => h[2], "#9be7ff"); area(h => h[2], h => h[2] + h[1], "#2c6f8c"); area(h => h[2] + h[1], () => 1, "#17394a");
  }

  function learn() {
    return new Promise(res => {
      const tick = () => {
        if (!open) return;
        const per = J.games < 60 ? 1 : J.games < 1000 ? 12 : 160;     // first you can follow, then you can't
        for (let i = 0; i < per; i++) J.play();
        show(J.last);
        hist.push([J.rate("X"), J.rate("O"), J.rate("=")]);
        if (hist.length > 640) hist.splice(1, 1);
        chart();
        $(".wopr-stat").innerHTML = `game <b>${J.games.toLocaleString("en-US")}</b> · its whole mind: <b>${J.v.size.toLocaleString("en-US")}</b> numbers · draws <b>${Math.round(J.rate("=") * 100)}%</b>`;
        if (J.games > 24000 && J.rate("=") === 1) return res();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  }

  async function versus() {
    for (;;) {
      let b = "........."; show(b);
      await type("YOUR MOVE. YOU ARE X.");
      while (open && !winner(b)) {
        const i = await new Promise(r => cells.forEach((c, k) => { c.onclick = () => b[k] === "." && r(k); }));
        b = put(b, i, "X"); show(b);
        if (!winner(b)) { await WAIT(260); b = put(b, J.pick(b, "O", 0), "O"); show(b); }
      }
      cells.forEach(c => { c.onclick = null; });
      if (!open) return;
      await type({ X: "YOU WIN. IMPOSSIBLE — AND WORTH A BUG REPORT.", O: "I WIN. NOBODY TAUGHT ME HOW.", "=": "NOBODY WINS. AGAIN." }[winner(b)]);
      if (await choose(["again", "log off"]) === "log off") return close();
    }
  }

  (async () => {
    await type("GREETINGS PROFESSOR FALKEN.\nSHALL WE PLAY A GAME?");
    if (!open) return;
    if (await choose(["global thermonuclear war", "tic-tac-toe"]) !== "tic-tac-toe") {
      await type("WOULDN'T YOU PREFER A NICE GAME OF TIC-TAC-TOE?");
      if (!open) return;
      await choose(["yes. number of players: zero"]);
    }
    $(".wopr-main").hidden = false;
    say.textContent = "IT KNOWS THE RULES AND NOTHING ELSE. IT PLAYS ITSELF.";
    await learn();
    if (!open) return;
    onSolved?.({ games: J.games, numbers: J.v.size });
    await type("A STRANGE GAME.\nTHE ONLY WINNING MOVE IS NOT TO PLAY.");
    if (!open) return;
    const p = document.createElement("p");
    p.className = "wopr-note";
    p.textContent = `That was real learning, not a movie clip. Every finished game nudged a table of ${J.v.size.toLocaleString("en-US")} numbers, until both sides stopped losing. It still has no idea what a "game" is.`;
    act.before(p);
    if (await choose(["play against it", "log off"]) === "log off") return close();
    p.remove(); versus();
  })();
}
