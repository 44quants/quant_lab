/* Tab 7 — Hardware: where models physically live. Load/unload for real,
   and measure what a load costs in VRAM. */
import { QL, reel, deeper, esc, h, get, post, fmt, labHead, synthesis, modelPick, PROG, toast,
         confirmDlg, predictHTML, wirePredict, onEvent, cleanup, ollamaGuard, journal,
         refreshModels } from "./app.js";

/* What do two load times prove? Below 50 MB/s no disk is to blame, so a big
   gap means translated GPU code. Any faster and the file cache can explain
   the gap too: then say so instead of guessing (sure = false). */
export function readLoads(first, second, sizeGb) {
  const mbs = sizeGb * 1000 / Math.max(first, 0.1), ratio = first / Math.max(second, 0.1);
  const kind = ratio < 1.3 ? "same" : ratio < 3 ? "bit" : mbs < 50 ? "translated" : "unclear";
  return { mbs, kind, right: { same: 0, bit: 1, translated: 2, unclear: null }[kind] };
}

export default async function render(root) {
  root.innerHTML = `<div class="lab"><div class="lab-inner">
    ${labHead("hardware", "Where models live",
      `All those weights need physical memory. Small models fit in RAM; big ones
       want GPU VRAM — because GPUs chew through the matrix math thousands of
       lanes wide. Nothing here is a simulation: the buttons below operate on
       your actual ollama.`)}

    <div class="lab-grid">
      <div class="card col-8 exp">
        <h3><span class="exp-tag real">REAL</span> your machine</h3>
        <div class="exp-hint">This is your actual hardware, read live. <b>Click each part</b>
          — every piece has one job in the life of a model.</div>
        <div class="svg-scroll"><svg class="lab-svg hw-svg" id="hwsvg" viewBox="0 0 640 330"></svg></div>
        <div class="learn" id="hw-part" style="margin-top:4px;min-height:34px;font-size:13px">
          <span class="dim">click the GPU, RAM, disk or CPU frames ↑</span></div>
      </div>
      <div class="col-4" style="display:flex;flex-direction:column;gap:12px">
        <div class="card learn">
          <h2>the rules of the house</h2>
          <p><b>Weights</b> (the file) get copied into <b>VRAM</b> — the graphics
          card's own fast memory — when a model loads. <b>KV cache</b> (the
          "notes" from the Anatomy tab) and compute buffers pile on top per
          context token.</p>
          <p>Loading takes seconds: gigabytes are copied from disk to GPU. The
          very first load can take a minute, for a reason that isn't copying —
          the last experiment below hunts it down. After <span class="w">keep_alive</span> minutes
          idle, ollama evicts it.</p>
          <p>No GPU? It runs on CPU+RAM — same math, an order of magnitude
          slower. That's the whole difference.</p>
          ${reel("Johnny Mnemonic", 1995, `
            <p>80 GB in his head, 160 with a doubler, and he loads
            <b>320</b>. The implant already cost him his childhood.</p>
            <p><span class="reel-right">Got right:</span> capacity is a hard
            number, and making room means evicting something.</p>
            <p><span class="reel-wrong">Got wrong:</span> nothing leaks and nobody
            bleeds. Overfill a GPU and layers move to slow RAM, another model
            gets unloaded, or the load is refused.</p>`)}
        </div>
        <div class="card exp" id="pscard">
          <h3><span class="exp-tag real">REAL</span> resident now</h3>
          <div id="pslist"><div class="dim" style="font-size:12px">reading /api/ps…</div></div>
          <div class="dim mono" style="font-size:11.5px;margin-top:8px">same view in a terminal:
            <b>ollama ps</b> — this lab is a lens on your machine, not a walled garden.</div>
        </div>
      </div>

      <div class="card col-12 exp">
        <h3><span class="exp-tag real">REAL</span> model controls — real loads, real evictions</h3>
        <div class="exp-hint">"Load" copies the file to VRAM (via a 1-token
          generate). "Unload" evicts it. Watch the GPU bars move.</div>
        <div id="mtable">${ollamaGuard() || "…"}</div>
      </div>

      <div class="card col-7 exp">
        <h3><span class="exp-tag real">EXPERIMENT</span> measure the cost of a load</h3>
        <div class="exp-hint">The lab snapshots nvidia-smi → loads the model
          with your context length → snapshots again. The delta is the honest
          answer to "how much VRAM does it really take?"</div>
        <div class="ctl-row"><label>model</label>${modelPick("mm-model")}</div>
        <div class="ctl-row"><label>context</label>
          <input id="mm-ctx" type="range" min="512" max="131072" step="512" value="8192">
          <span class="val" id="mm-ctx-v">8k</span>
          <label style="width:auto"><input type="checkbox" id="mm-un"> unload after</label></div>
        <div class="btn-row"><button id="mm-go" class="primary">▶ measure</button></div>
        <div class="meas-log" id="mm-log"></div>
        <div id="mm-res" style="margin-top:10px"></div>
      </div>

      <div class="card col-5 exp">
        <h3>measurement history</h3>
        <div id="mm-hist"><div class="dim" style="font-size:12px">…</div></div>
      </div>

      <div class="card col-7 exp" id="twice">
        <h3><span class="exp-tag real">EXPERIMENT</span> load it twice — what is a load waiting for?</h3>
        <div class="exp-hint">Same model, same file, two loads in a row. The lab
          evicts it, loads it, evicts it and loads it again, with a stopwatch
          running. The smallest model makes the clearest experiment.</div>
        <div class="ctl-row"><label>model</label>${modelPick("tw-model")}</div>
        ${predictHTML("tw-pred", "the second load will be…", [
          "about the same — the same bytes have to move again",
          "a bit faster — the file is still in RAM",
          "many times faster — the first one did a job that never has to be done again"])}
        <div class="btn-row"><button id="tw-go" class="primary" disabled>▶ load it twice</button>
          <span class="dim mono" id="tw-note" style="font-size:11.5px;align-self:center"></span></div>
        <div id="tw-out" style="margin-top:10px"></div>
      </div>

      <div class="card col-5 learn">
        <h2>the slow load mystery</h2>
        <p id="tw-closed" class="dim">Case file closed. Predict and run the
          experiment first; the solution opens when your two loads are in.</p>
        <div id="tw-case" hidden>
        <p>On the machine this course was built on, the smallest model
        (0.27 GB) once needed <b>43 seconds</b> to load. The next time:
        <b>2 seconds</b>.</p>
        <p><b>Do the detective's division.</b> 0.27 GB in 43 seconds is 6 MB per
        second. Even an old hard drive is 20 times faster. So the disk is innocent.</p>
        <p><b>The culprit:</b> a GPU can't run ollama's math code as it is
        shipped. The NVIDIA driver first <b>translates</b> it for your exact
        card. Think of a recipe in a foreign language: translating it takes an
        hour, cooking from the translation takes minutes.</p>
        <p>The driver keeps the translation in a folder on disk, the
        <span class="w">kernel cache</span>. If that folder is lost, or can't be
        written to, it translates again. Every time.</p>
        ${deeper("find the kernel cache on your machine", `
          <p>NVIDIA only. The code ships as PTX, an intermediate language, and the
          driver compiles it for your chip (JIT). The result goes to
          <span class="w">~/.nv/ComputeCache</span> of the user that runs ollama,
          or to <span class="w">CUDA_CACHE_PATH</span> if that is set.</p>
          <p><b>The classic trap:</b> ollama runs as a system service whose user
          can't create that folder. Nothing errors; every load is just slow.
          Fix: create a folder that user owns and point
          <span class="w">CUDA_CACHE_PATH</span> at it.</p>
          <p><b>The tempting fix that does nothing:</b> a bigger cache. We tried
          4 GiB and 100 GB: 2.1 and 2.2 seconds. The translation of one small
          model is about 25 MB, and NVIDIA's documented maximum is 4 GiB anyway.</p>
          <p><b>When it comes back:</b> a new driver, a new ollama version or a
          new kind of model can mean one slow load again. That one is normal. Our
          8B model still needed 31 seconds the first time, although the small one
          was already translated.</p>`)}
        </div>
      </div>

      <div class="card col-12 learn" style="text-align:center">
        <div class="big-q">A model is a file of numbers; ollama is the program;
        training grew the numbers; your GPU does the math. The beginner's path
        ends here — but the machine has deeper rooms: why it lies, how it gets
        manners, and what its speed is made of.</div>
      </div>
    </div>
    ${synthesis("hardware")}
  </div></div>`;

  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a) => { const e = document.createElementNS(NS, t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const svg = root.querySelector("#hwsvg");
  let hw = null;

  async function drawMachine() {
    try { hw = await get("/api/hw"); } catch (e) { hw = null; }
    svg.innerHTML = "";
    if (!hw) {
      svg.appendChild(el("text", { x: 20, y: 40, class: "svg-label" }))
        .textContent = "hardware probe failed";
      return;
    }
    let y = 8;
    /* GPUs */
    const gpuW = Math.min(300, (620 - 16) / Math.max(1, hw.gpus.length));
    hw.gpus.forEach((g, i) => {
      const x = 10 + i * (gpuW + 8);
      const frac = g.vram_gb ? g.used_gb / g.vram_gb : 0;
      const runner = (hw.runner_vram || {})[String(g.index)] ??
                     (hw.runner_vram || {})[g.index] ?? 0;
      const gEl = el("g", { "data-part": "gpu", style: "cursor:pointer" });
      gEl.appendChild(el("rect", { x, y, width: gpuW, height: 118, rx: 8, class: "dev-frame" }));
      const t = el("text", { x: x + 12, y: y + 20, class: "svg-title" });
      t.textContent = `GPU ${g.index} · ${g.name}`; gEl.appendChild(t);
      /* vram bar */
      gEl.appendChild(el("rect", { x: x + 12, y: y + 34, width: gpuW - 24, height: 18,
        rx: 4, class: "bar-track" }));
      if (frac > 0) {
        const w = (gpuW - 24) * Math.min(1, frac);
        gEl.appendChild(el("rect", { x: x + 12, y: y + 34, width: w, height: 18,
          rx: 4, fill: "url(#ggrad)" }));
      }
      const vt = el("text", { x: x + 12, y: y + 66, class: "svg-label" });
      vt.textContent = `${g.used_gb.toFixed(1)} / ${g.vram_gb.toFixed(0)} GiB used`;
      gEl.appendChild(vt);
      const rt = el("text", { x: x + 12, y: y + 84, class: "svg-cap" });
      rt.textContent = runner ? `ollama runners hold ~${runner.toFixed(1)} GiB`
                              : "no ollama runner memory";
      rt.setAttribute("fill", "var(--accent)");
      gEl.appendChild(rt);
      const ut = el("text", { x: x + 12, y: y + 102, class: "svg-cap" });
      ut.textContent = g.util_pct != null ? `SM util ${g.util_pct}%` : "";
      gEl.appendChild(ut);
      svg.appendChild(gEl);
    });
    y = 140;
    /* RAM bar */
    const ramF = hw.ram_total_gb ? hw.ram_used_gb / hw.ram_total_gb : 0;
    svg.appendChild(el("rect", { x: 10, y, width: 620, height: 58, rx: 8, class: "dev-frame", "data-part": "ram", style: "cursor:pointer" }));
    const rt1 = el("text", { x: 22, y: y + 20, class: "svg-title" });
    rt1.textContent = `SYSTEM RAM — ${hw.cpu_name || "cpu"}`; svg.appendChild(rt1);
    svg.appendChild(el("rect", { x: 22, y: y + 30, width: 596, height: 14, rx: 4, class: "bar-track" }));
    if (ramF > 0) svg.appendChild(el("rect", { x: 22, y: y + 30,
      width: 596 * Math.min(1, ramF), height: 14, rx: 4, fill: "url(#ggrad)" }));
    const rt2 = el("text", { x: 618, y: y + 20, class: "svg-label", "text-anchor": "end" });
    rt2.textContent = `${hw.ram_used_gb.toFixed(1)} / ${hw.ram_total_gb.toFixed(0)} GiB`;
    svg.appendChild(rt2);
    y = 214;
    /* disk + cpu */
    svg.appendChild(el("rect", { x: 10, y, width: 302, height: 62, rx: 8, class: "dev-frame", "data-part": "disk", style: "cursor:pointer" }));
    const dt = el("text", { x: 22, y: y + 20, class: "svg-title" });
    dt.textContent = "MODEL DISK"; svg.appendChild(dt);
    const dt2 = el("text", { x: 22, y: y + 42, class: "svg-label" });
    dt2.textContent = hw.disk_total_gb
      ? `${hw.disk_free_gb.toFixed(0)} GiB free of ${hw.disk_total_gb.toFixed(0)}`
      : "unknown"; svg.appendChild(dt2);
    svg.appendChild(el("rect", { x: 322, y, width: 308, height: 62, rx: 8, class: "dev-frame", "data-part": "cpu", style: "cursor:pointer" }));
    const ct = el("text", { x: 334, y: y + 20, class: "svg-title" });
    ct.textContent = "CPU"; svg.appendChild(ct);
    const ct2 = el("text", { x: 334, y: y + 42, class: "svg-label" });
    ct2.textContent = `${hw.cpu_cores}c/${hw.cpu_threads}t · load ${hw.load1}`;
    svg.appendChild(ct2);
    /* defs gradient */
    const defs = el("defs", {});
    const lg = el("linearGradient", { id: "ggrad", x1: 0, y1: 0, x2: 1, y2: 0 });
    lg.appendChild(el("stop", { offset: "0", "stop-color": "#5eead4" }));
    lg.appendChild(el("stop", { offset: "1", "stop-color": "#a78bfa" }));
    defs.appendChild(lg); svg.appendChild(defs);
    y = 292;
    const cap = el("text", { x: 10, y: y + 22, class: "svg-cap" });
    cap.textContent = "nvidia-smi + /proc — refreshed on each load/unload";
    svg.appendChild(cap);
    /* transparent click overlays, painted last so they sit on top —
       text children would otherwise swallow the clicks */
    hw.gpus.forEach((g, i) => {
      const x = 10 + i * (gpuW + 8);
      svg.appendChild(el("rect", { x, y: 8, width: gpuW, height: 118,
        fill: "transparent", "data-part": "gpu", style: "cursor:pointer" }));
    });
    svg.appendChild(el("rect", { x: 10, y: 140, width: 620, height: 58,
      fill: "transparent", "data-part": "ram", style: "cursor:pointer" }));
    svg.appendChild(el("rect", { x: 10, y: 214, width: 302, height: 62,
      fill: "transparent", "data-part": "disk", style: "cursor:pointer" }));
    svg.appendChild(el("rect", { x: 322, y: 214, width: 308, height: 62,
      fill: "transparent", "data-part": "cpu", style: "cursor:pointer" }));
  }

  /* ---------------- part-by-part inspection (earns "mapped") ---------------- */
  const PART_INFO = {
    gpu: `<b>GPU — the muscle.</b> Thousands of small lanes doing the same
      multiply-add at the same time. Models <i>want</i> to live in its VRAM:
      the weights get copied here, and every token you ever saw was born in
      these lanes. Watch the green bar jump when you load one below.`,
    ram: `<b>RAM — the waiting room.</b> Weights pass through here on their way
      from disk to GPU. No GPU at all? The model can live here entirely —
      same math, an order of magnitude slower.`,
    disk: `<b>Model disk — the warehouse.</b> Model files sleep here, inert.
      "Loading" means copying gigabytes from here toward the GPU, so the
      file size you saw in Anatomy matters. It isn't the only wait, though:
      the last experiment on this page finds another one.`,
    cpu: `<b>CPU — the manager.</b> Runs ollama itself, moves the data, and in
      a pinch can even do the model's math — but one lane at a time, where the
      GPU does thousands. Fine for small models, painful for big ones.`,
  };
  const seen = new Set();
  svg.addEventListener("click", (e) => {
    const t = e.target.closest("[data-part]");
    if (!t) return;
    const part = t.getAttribute("data-part");
    const out = root.querySelector("#hw-part");
    if (out) out.innerHTML = PART_INFO[part] || "";
    seen.add(part);
    if (seen.size >= 2) PROG.mark("hardware", "mapped");
  });

  /* ---------------- ps + table ---------------- */
  const pslist = root.querySelector("#pslist");
  const mtable = root.querySelector("#mtable");

  function drawPS() {
    const ps = QL.ps;
    if (!ps.length) {
      pslist.innerHTML = `<div class="dim" style="font-size:12px">nothing resident —
        VRAM is empty. Load something below.</div>`;
      return;
    }
    pslist.innerHTML = ps.map(p => `<div class="mrow loaded" style="cursor:default">
      <span class="mdot"></span><span class="mname">${esc(p.name)}</span>
      <span class="mmeta"><span class="chip acc">${fmt.gb(p.vram_gib)}</span>
      <span class="chip">ctx ${fmt.ctx(p.context_length)}</span></span></div>`).join("");
  }

  function drawTable() {
    if (!QL.models.length) { mtable.innerHTML = ollamaGuard(); return; }
    mtable.innerHTML = `<div class="twrap"><table><thead><tr>
      <th>model</th><th class="num">file</th><th>quant</th><th class="num">params</th>
      <th>state</th><th></th></tr></thead><tbody>
      ${QL.models.map(m => `<tr data-name="${esc(m.name)}">
        <td class="mono" style="font-size:12.5px">${esc(m.name)}</td>
        <td class="num">${fmt.gbS(m.size_gb)}</td>
        <td><span class="chip">${esc(m.quant || "?")}</span></td>
        <td class="num">${esc(m.param_size || "?")}</td>
        <td>${m.loaded
          ? `<span class="chip ok">● resident</span>`
          : `<span class="chip">disk</span>`}</td>
        <td style="white-space:nowrap">${m.loaded
          ? `<button class="mini danger" data-act="unload">unload</button>`
          : `<button class="mini" data-act="load">load</button>`}</td>
      </tr>`).join("")}</tbody></table></div>`;
    mtable.querySelectorAll("button[data-act]").forEach(b =>
      b.addEventListener("click", () => act(b.dataset.act,
        b.closest("tr").dataset.name, b)));
  }

  async function refresh() {
    try { await refreshModels(); } catch (e) {}
    drawPS(); drawTable(); drawMachine();
  }

  async function act(what, name, btn) {
    if (what === "load") {
      const ok = await confirmDlg(`Load ${name}?`,
        `This copies <b>${esc(name)}</b>'s weights from disk into GPU memory for
         real — may take a few seconds (gigabytes on the move). If VRAM is full
         and something big must be evicted first, it can take half a minute —
         the button isn't stuck, the house is being rearranged.`, "load it");
      if (!ok) return;
      btn.disabled = true; btn.textContent = "loading…";
      try {
        await post(`/api/models/${encodeURIComponent(name)}/load`, {});
        toast(`${name} loaded — it lives in VRAM now`);
        PROG.mark("hardware", "loaded");
      } catch (e) { toast(e.message, "err"); }
    } else {
      btn.disabled = true; btn.textContent = "evicting…";
      try {
        await post(`/api/models/${encodeURIComponent(name)}/unload`, {});
        toast(`${name} evicted`);
      } catch (e) { toast(e.message, "err"); }
    }
    await refresh();
  }

  /* ---------------- measure experiment ---------------- */
  const mlog = root.querySelector("#mm-log");
  const mres = root.querySelector("#mm-res");
  const mgo = root.querySelector("#mm-go");
  const offEv = onEvent(ev => {
    if (ev.kind !== "measure") return;
    const le = h(`<div class="le"><span class="lk">${esc(ev.ev)}</span> ${esc(ev.msg || "")}</div>`);
    mlog.appendChild(le);
    mlog.scrollTop = mlog.scrollHeight;
    if (ev.ev === "done") {
      const d = ev.data;
      const deltas = Object.entries(d.gpu_delta_gb || {})
        .filter(([, v]) => Math.abs(v) > 0.05)
        .map(([k, v]) => `GPU ${k}: <b class="acc">+${v.toFixed(1)} GiB</b>`).join(" · ");
      mres.innerHTML = `<div class="learn">
        <b>${esc(d.model)}</b> @ ctx ${fmt.num(d.ctx)} loaded in
        <b>${fmt.s(d.load_s)}</b><br>
        ${deltas || "no measurable GPU delta (CPU/RAM path)"}<br>
        ollama reports <b class="acc">${d.ps_vram_gb.toFixed(1)} GiB</b> VRAM
        ${d.ps_ram_gb > 0.1 ? ` + <b>${d.ps_ram_gb.toFixed(1)} GiB</b> host-mapped RAM` : ""}<br>
        <span class="dim">delta = weights + KV cache + compute buffers —
        the exact sum you predicted in Anatomy.</span></div>`;
      PROG.mark("hardware", "measured");
      journal("hardware", "measure", { model: d.model, ctx: d.ctx,
        ps_vram_gb: d.ps_vram_gb });
      mgo.disabled = false;
      refresh(); drawHist();
    }
    if (ev.ev === "error") { mgo.disabled = false; toast(ev.msg, "err"); }
  });
  cleanup(offEv);

  root.querySelector("#mm-ctx").addEventListener("input", e =>
    root.querySelector("#mm-ctx-v").textContent =
      +e.target.value >= 1024 ? (+e.target.value / 1024) + "k" : e.target.value);
  mgo.addEventListener("click", async () => {
    mgo.disabled = true;
    mlog.innerHTML = ""; mres.innerHTML = "";
    try {
      await post("/api/measure", {
        name: root.querySelector("#mm-model").value,
        ctx: +root.querySelector("#mm-ctx").value,
        unload_after: root.querySelector("#mm-un").checked });
    } catch (e) { mgo.disabled = false; toast(e.message, "err"); }
  });

  /* ---------------- load it twice (what does a load wait for?) ---------------- */
  const openCase = () => { root.querySelector("#tw-case").hidden = false;
    root.querySelector("#tw-closed").hidden = true; };
  if (!QL.models.length || PROG.has("hardware", "twice")) openCase();   // can't run it, or did already
  const two = { go: root.querySelector("#tw-go"), out: root.querySelector("#tw-out"),
                note: root.querySelector("#tw-note") };
  const twPred = wirePredict(root, "tw-pred", { onFirstPick: () => { two.go.disabled = !QL.models.length; } });
  let gone = false;
  cleanup(() => { gone = true; });

  async function evict(name) {
    await refreshModels();                   // the last load isn't in QL.ps yet
    if (!QL.ps.some(p => p.name === name)) return;
    await post(`/api/models/${encodeURIComponent(name)}/unload`, {});
    for (let i = 0; i < 40; i++) {           // the runner takes a moment to exit…
      await refreshModels();
      if (!QL.ps.some(p => p.name === name)) break;
      await new Promise(r => setTimeout(r, 500));
    }
    await new Promise(r => setTimeout(r, 2000));   // …and the driver to free its memory
  }

  /* our own bench, measured with an empty and a filled kernel cache */
  const BENCH = [["never translated", 42.6], ["translated", 2.1]];
  const loadBar = (tag, s, max) => `<div class="carprow"><span class="cp-tag">${esc(tag)}</span>
    <span class="bar thin" style="align-self:center"><i style="width:${Math.max(1, s / max * 100)}%"></i></span>
    <span class="cp-val"><b>${s.toFixed(1)}</b> s</span></div>`;

  two.go.addEventListener("click", async () => {
    const name = root.querySelector("#tw-model").value;
    two.go.disabled = true; two.out.innerHTML = "";
    const t = [];
    try {
      for (const nth of ["first", "second"]) {
        two.note.textContent = "evicting…";
        await evict(name);
        if (gone) return;
        two.note.textContent = `${nth} load… (up to a minute if nothing is translated yet)`;
        t.push((await post(`/api/models/${encodeURIComponent(name)}/load`, { ctx: 4096 })).load_s);
        if (gone) return;
      }
      const [a, b] = t, max = Math.max(a, b, BENCH[0][1]);
      const { mbs, kind, right } = readLoads(a, b, QL.models.find(m => m.name === name)?.size_gb || 0);
      const nvidia = !!hw?.gpus?.some(g => g.vendor === "nvidia" && !g.virtual);
      two.out.innerHTML = `${loadBar("your 1st load", a, max)}${loadBar("your 2nd load", b, max)}
        <div class="dim" style="font-size:12px;margin:10px 0 2px">our bench, smallest model, for comparison:</div>
        ${BENCH.map(([k, s]) => loadBar(k, s, max)).join("")}
        <div class="learn" style="margin-top:8px">Your first load moved
          <b>${mbs.toFixed(0)} MB per second</b>. ${!nvidia
            ? "No NVIDIA card here, so the translation on our bench doesn't apply to you. You saw the everyday waits: starting the program and reading the file."
            : kind === "translated"
            ? "No disk is that slow, so something else was going on: your GPU's code was being translated. You caught it live, and it is kept now."
            : kind === "unclear"
            ? "That can be the disk or the translation; with a file this big the numbers can't tell them apart. Try the smallest model: its file is read in no time, so any long wait must be something else."
            : "Your GPU's code was already translated by an earlier load, so you only saw the everyday waits: starting the program, reading the file, copying it to the GPU."}</div>`;
      twPred.verdict(right, kind === "translated" && nvidia ? "The first load left something behind on disk: the translation."
        : right === null || right === 2 ? "A big gap, but these numbers alone can't say why."
        : kind === "bit" ? "A small gap. Usually it's the file: the operating system keeps recently read files in RAM, which matters most for big models. With a tiny one it can be plain chance; run it again and see."
        : !nvidia ? "The file was probably in RAM both times."
        : "Nothing new to translate, and the file was probably in RAM both times. On a fresh machine the answer would have been the third one.");
      openCase();
      PROG.mark("hardware", "twice");
      journal("hardware", "loadtwice", { model: name, first_s: a, second_s: b });
    } catch (e) { toast(e.message, "err"); }
    two.note.textContent = "";
    two.go.disabled = false;
    if (!gone) refresh();
  });

  async function drawHist() {
    const el2 = root.querySelector("#mm-hist");
    try {
      const d = await get("/api/measurements");
      el2.innerHTML = d.items.length ? `<div class="twrap"><table><thead><tr>
        <th>when</th><th>model</th><th class="num">ctx</th><th class="num">VRAM</th></tr></thead>
        <tbody>${d.items.slice(0, 10).map(v => `<tr>
          <td class="mono" style="font-size:11.5px">${new Date(v.ts * 1000).toLocaleString(undefined, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
          <td class="mono" style="font-size:12px">${esc(v.model)}</td>
          <td class="num">${fmt.ctx(v.ctx)}</td>
          <td class="num acc">${fmt.gb(v.data?.ps_vram_gb)}</td></tr>`).join("")}</tbody></table></div>`
        : `<div class="dim" style="font-size:12px">no measurements yet — run the experiment.</div>`;
    } catch (e) { el2.innerHTML = `<div class="dim">${esc(e.message)}</div>`; }
  }

  await refresh();
  await drawHist();
}
