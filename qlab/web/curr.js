/* curr.js — the curriculum, as data. THE single source of truth.
   Nav, map, quests, level heads and synthesis all derive from this.
   Rule (curriculum audit): new material may not ship without declaring
   its unit here — track, prerequisites, objectives, time. */
"use strict";

export const TRACKS = {
  unmagic: {
    title: "Unmagic — what AI actually is",
    short: "unmagic",
    color: "var(--accent)",
    audience: "everyone — zero knowledge needed",
    blurb: "From \"it's magic\" to \"it's a file of numbers doing arithmetic\". No math beyond multiplying.",
  },
  depth: {
    title: "Depth — how models reason, lie, and learn manners",
    short: "depth",
    color: "var(--accent2)",
    audience: "the curious — finish Unmagic first",
    blurb: "Why thinking out loud works, why confident isn't true, and how a text continuer becomes an assistant.",
  },
  systems: {
    title: "Systems — what speed and memory are made of",
    short: "systems",
    color: "var(--yellow)",
    audience: "builders — finish Unmagic first",
    blurb: "Why the first word takes long, what concurrent users cost, and how huge models run small.",
  },
};

/* unit fields:
   id        — route + quest namespace (matches t_<id>.js)
   track     — track key
   title     — nav label
   tagline   — one-line hook for the map
   needs     — prerequisite unit ids (advisory, never hard-locked)
   canDo     — kid-plain objectives: what you can do after, first person
   minutes   — honest time estimate
   quests    — id → short action text
*/
export const UNITS = [
  {
    id: "start", track: "unmagic", title: "Start",
    tagline: "AI is a file of numbers plus a program — prove it",
    needs: [],
    canDo: [
      "say what a model really is: a file of numbers + a program that reads them",
      "chat with a model running on my own machine, no internet",
    ],
    minutes: 10,
    quests: {
      peek: "look inside a model file",
      chat: "chat with a local model",
    },
  },
  {
    id: "tokens", track: "unmagic", title: "Tokens",
    tagline: "models can't read — text becomes chunks, chunks become numbers",
    needs: ["start"],
    canDo: [
      "explain why the model never sees letters, only chunks",
      "catch a model failing to count letters — and say why",
    ],
    minutes: 20,
    quests: {
      sliced: "slice text into tokens",
      guessed: "watch the model guess",
      realids: "see real token ids",
      letters: "catch it blind on letters",
    },
  },
  {
    id: "chat", track: "unmagic", title: "Chat",
    tagline: "the model forgets everything — the conversation is a trick",
    needs: ["tokens"],
    canDo: [
      "explain how chat \"memory\" works: the whole transcript is re-sent every time",
      "give the model a personality with a hidden first line",
      "predict when a long chat starts forgetting its beginning",
    ],
    minutes: 25,
    quests: {
      script: "watch the transcript re-send",
      persona: "write a hidden first line",
      desk: "push something off the desk",
    },
  },
  {
    id: "neuron", track: "unmagic", title: "Neuron",
    tagline: "the smallest thinking machine: multiply, add, squish",
    needs: ["tokens"],
    canDo: [
      "compute one neuron's output with my own hands",
      "build a working logic gate out of weights",
    ],
    minutes: 20,
    quests: {
      played: "tune a neuron's weights",
      gate: "build an AND gate",
      lit: "make it fire",
    },
  },
  {
    id: "grow", track: "unmagic", title: "Grow",
    tagline: "nobody writes the weights — grow them yourself",
    needs: ["neuron"],
    canDo: [
      "describe the training loop: measure wrongness, nudge weights, repeat",
      "explain why too-small networks fail and too-eager ones memorize",
    ],
    minutes: 30,
    quests: {
      trained: "train a network",
      xor_fail: "watch a tiny net fail",
      xor_win: "grow it until it wins",
    },
  },
  {
    id: "anatomy", track: "unmagic", title: "Anatomy",
    tagline: "dissect a real model file on your disk",
    needs: ["grow"],
    canDo: [
      "name the parts of a transformer: embedding, blocks, unembed",
      "estimate what any model costs in memory — before loading it",
    ],
    minutes: 25,
    quests: {
      toured: "tour a real transformer",
      quantized: "shrink a weight",
      kvd: "size a KV cache",
    },
  },
  {
    id: "generate", track: "unmagic", title: "Generate",
    tagline: "watch text being born, one dice-roll at a time",
    needs: ["anatomy"],
    canDo: [
      "explain how writing one sentence means running the machine over and over",
      "control the dice: temperature, top_p, seed",
      "explain why the model lies fluently instead of saying \"I don't know\"",
    ],
    minutes: 25,
    quests: {
      streamed: "watch tokens being born",
      seeded: "prove determinism",
      cooked: "crank the temperature",
      fooled: "watch it hallucinate",
    },
  },
  {
    id: "hardware", track: "unmagic", title: "Hardware",
    tagline: "where the math physically happens — load real models",
    needs: ["anatomy"],
    canDo: [
      "say what lives in VRAM and why the GPU does the math",
      "load and evict real models, and measure what a load costs",
    ],
    minutes: 20,
    quests: {
      mapped: "inspect your machine, part by part",
      loaded: "load a model for real",
      measured: "measure the VRAM cost",
    },
  },
  {
    id: "think", track: "depth", title: "Think",
    tagline: "does it think — and why thinking out loud works",
    needs: ["generate"],
    canDo: [
      "explain why writing steps makes the same model smarter",
      "show what a \"thinking model\" hides before it answers",
      "explain why a smart answer costs a long pause",
    ],
    minutes: 25,
    quests: {
      dueled: "race direct answer vs thinking out loud",
      native: "dissect a native thinking model",
    },
  },
  {
    id: "truth", track: "depth", title: "Truth",
    tagline: "confident, fluent, and wrong — the anatomy of a lie",
    needs: ["think"],
    canDo: [
      "explain why confidence is fluency, never truth",
      "catch a model telling me what I want to hear",
      "explain why the shown reasoning may be theater",
    ],
    minutes: 25,
    quests: {
      serum: "measure the confidence of a lie",
      sycophant: "catch it telling you what you want to hear",
    },
  },
  {
    id: "shape", track: "depth", title: "Shape",
    tagline: "how a wild text continuer gets manners",
    needs: ["grow", "generate"],
    canDo: [
      "name the four lives of a model: pretrain, SFT, RLHF, distill",
      "train a tiny reward model with my own clicks — and watch it get hacked",
      "explain how a competitor clones a model through its API",
    ],
    minutes: 30,
    quests: {
      rawbase: "meet the base model under the assistant",
      judged: "train a reward model with your own clicks",
      copied: "copy a teacher through text alone",
    },
  },
  {
    id: "scale", track: "systems", title: "Scale",
    tagline: "the speed of thought — why the first word takes longest",
    needs: ["anatomy", "hardware"],
    canDo: [
      "explain prefill vs decode — and why input tokens are cheaper than output",
      "measure what concurrent users really cost",
      "explain how a 56B model can outrun an 8B one",
    ],
    minutes: 30,
    quests: {
      twospeeds: "measure prefill vs decode speed",
      carpool: "test what concurrent users cost",
      experts: "watch a token pick its experts",
    },
  },
];

export const UNIT = Object.fromEntries(UNITS.map(u => [u.id, u]));

/* derived shapes for backward compatibility with tab modules */
export const QUESTS = Object.fromEntries(UNITS.map(u => [u.id, Object.keys(u.quests)]));
export const QUEST_TEXT = Object.fromEntries(UNITS.map(u => [u.id, u.quests]));

/* position inside a track: "lesson 3 of 8" */
export function trackPos(id) {
  const u = UNIT[id];
  if (!u) return null;
  const lane = UNITS.filter(x => x.track === u.track);
  return { n: lane.findIndex(x => x.id === id) + 1, of: lane.length, track: TRACKS[u.track] };
}

/* which units does this one unlock / depend on — for map + synthesis */
export function unlockedBy(id) {
  return UNITS.filter(u => u.needs.includes(id)).map(u => u.id);
}
export function needsMet(id, has) {
  return (UNIT[id]?.needs || []).filter(n => !has(n));
}
