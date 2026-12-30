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
  capstone: {
    title: "Capstone — prove you can think like an engineer",
    short: "capstone",
    color: "var(--green)",
    audience: "finish all three lanes first",
    blurb: "Seven sick deployments. You are the doctor. No new material — just integration.",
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
      checked: "pass the level check",
    },
    check: [
      {
            "q": "Your friend thinks ChatGPT is a big brain that understands you. After this lesson — what IS a language model, really?",
            "options": [
                  {
                        "t": "a small copy of a human brain, grown in silicon",
                        "fb": "Tempting picture — but there is no brain in there. Open the box again: decimal numbers in a file, and arithmetic. If it acts brainy, that's arithmetic imitating brains, not the other way round."
                  },
                  {
                        "t": "a giant file full of numbers, plus a simple program doing arithmetic with them",
                        "fb": "Exactly. No magic: the file is numbers, the program is multiply-and-add. Everything else is what emerges when that's done at a huge scale.",
                        "right": true
                  },
                  {
                        "t": "a huge database of questions with pre-written answers",
                        "fb": "If it were lookup, it could only answer what someone wrote down — yet it answers questions nobody ever asked. There is no answer table in the file. Just numbers."
                  }
            ],
            "replay": "open the box"
      },
      {
            "q": "When you chat with a model on THIS machine, where does the answer come from?",
            "options": [
                  {
                        "t": "a datacenter far away, over the internet",
                        "fb": "That's how ChatGPT works — but not here. Unplug the network and your lab still answers. That's the whole point of local models: the machine is yours."
                  },
                  {
                        "t": "the model file itself, somehow speaking",
                        "fb": "Close — but a file alone does nothing; it's dead numbers on a disk. It's the file PLUS the program reading it that produces an answer."
                  },
                  {
                        "t": "your own computer, doing arithmetic right now",
                        "fb": "Yes — you watched it load into YOUR memory. This whole course happens nowhere else.",
                        "right": true
                  }
            ],
            "replay": "your first chat"
      }
],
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
      guessed: "guess the next word against the model",
      realids: "find a chunk's id",
      letters: "catch it blind on letters",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "The model reads the word 'strawberry'. What does it actually see first?",
            "options": [
                  {
                        "t": "the letters s-t-r-a-w… one at a time",
                        "fb": "That's how YOU read it — the model never does. Letters are sealed inside chunks; run the letter trick again and watch it fail to count what it can't see."
                  },
                  {
                        "t": "the whole word, as one single piece, always",
                        "fb": "Common words do become single chunks — but long or rare words get split into pieces. Either way: never letters."
                  },
                  {
                        "t": "chunks — pieces like 'straw' and 'berry', each turned into a number",
                        "fb": "Right. Not letters, not always whole words — pieces, whatever the tokenizer learned to cut.",
                        "right": true
                  }
            ],
            "replay": "the letter trick"
      },
      {
            "q": "Why is the model bad at counting letters inside a word?",
            "options": [
                  {
                        "t": "the letters are hidden inside the chunks — it never sees them",
                        "fb": "Exactly. Like being asked how many bricks are in a wall while looking at a photo of the house. The letters never enter the numbers.",
                        "right": true
                  },
                  {
                        "t": "counting is too much arithmetic for a small model",
                        "fb": "Counting is trivial arithmetic — it could do it IF it saw the letters. The blindness is in the chopping, not the brain."
                  },
                  {
                        "t": "it simply wasn't trained on spelling",
                        "fb": "Even heavily trained models stumble — the letters physically aren't in the input. Training can't fix what the tokenizer hides."
                  }
            ],
            "replay": "the letter trick"
      },
      {
            "q": "The model sees token 9078 instead of the word 'cat'. What IS 9078?",
            "options": [
                  {
                        "t": "a secret code for the letters c-a-t",
                        "fb": "Nothing in 9078 encodes letters — it's just the chunk's position in a fixed list, like a coat-hook number."
                  },
                  {
                        "t": "the word's meaning, written as a number",
                        "fb": "Meaning comes later, from training — the id itself is arbitrary. Shuffle the list and 9078 could be 'pickle'; nothing else would change."
                  },
                  {
                        "t": "just the position of that chunk in the tokenizer's list",
                        "fb": "Yes — a vocabulary index. The number carries no meaning; it's the hook the chunk hangs on.",
                        "right": true
                  }
            ],
            "replay": "slice it yourself"
      }
],
  },
  {
    id: "meaning", track: "unmagic", title: "Meaning",
    tagline: "every word has a place on a map, and nobody drew it",
    needs: ["tokens"],
    canDo: [
      "explain how a word becomes a place on a map of meaning",
      "find words by meaning instead of spelling",
      "say why nobody had to teach the model what a cat is",
    ],
    minutes: 20,
    quests: {
      hopped: "hop across the word map",
      mathed: "do a sum with words",
      found: "find the secret word",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "On the model's map, 'cat' and 'dog' are close together. Why?",
            "options": [
                  {
                        "t": "someone wrote down that both are pets",
                        "fb": "Nobody wrote anything down. There are far too many words for that. The places came out of practice at guessing text."
                  },
                  {
                        "t": "they turn up in the same kind of sentences, so training pushed them the same way",
                        "fb": "Yes. You can say “feed the cat” and “feed the dog”. Same company, same nudges, same neighbourhood.",
                        "right": true
                  },
                  {
                        "t": "they're spelled alike",
                        "fb": "Look at the letters: they share none. The map knows nothing about spelling, only about company."
                  }
            ],
            "replay": "the neighbourhood"
      },
      {
            "q": "What IS an embedding?",
            "options": [
                  {
                        "t": "a list of numbers that says where a word sits on the map",
                        "fb": "Right. It's one row of a table in the file. An address with a few hundred numbers instead of two.",
                        "right": true
                  },
                  {
                        "t": "a definition of the word, like in a dictionary",
                        "fb": "There's no text in there. You opened the table: only decimal numbers. The meaning is in who the neighbours are."
                  },
                  {
                        "t": "another name for the token id",
                        "fb": "The id only says which row to read. The embedding is what stands in that row."
                  }
            ],
            "replay": "from id to place"
      }
],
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
      checked: "pass the level check",
    },
    check: [
      {
            "q": "You tell the model your name, chat for a while, then ask 'what's my name?' Your friend says 'it remembered you!' What really happened?",
            "options": [
                  {
                        "t": "it stored your name in its weights when you first said it",
                        "fb": "The weights NEVER change while you chat — they're frozen since training. Your name survived because it stayed in the transcript, not because anything was stored."
                  },
                  {
                        "t": "the whole conversation — including your name — was typed in front of it again",
                        "fb": "Exactly. Every reply is a fresh reading of the entire transcript. The memory is the paper, not the machine.",
                        "right": true
                  },
                  {
                        "t": "it keeps a little hidden notebook of facts about you",
                        "fb": "There is no notebook — only the transcript you can see. Close the tab and it's gone precisely because nothing else existed."
                  }
            ],
            "replay": "the desk"
      },
      {
            "q": "The conversation grows longer than the desk (the context). What happens to the oldest words?",
            "options": [
                  {
                        "t": "they slide off — the model literally can't see them anymore",
                        "fb": "Right — and it won't say 'I forgot'; it will guess fluently. That's what makes the desk dangerous: the forgetting is silent.",
                        "right": true
                  },
                  {
                        "t": "they get compressed — the meaning is kept in a smaller form",
                        "fb": "A lovely idea — some PRODUCTS do that, but the raw model doesn't. What falls off the desk is simply gone. Your secret slid off and it invented one with total confidence."
                  },
                  {
                        "t": "everything is kept — it just gets slower",
                        "fb": "Speed does drop with length, but memory is the hard wall: past the desk size, words are gone. They don't queue — they vanish."
                  }
            ],
            "replay": "the desk"
      }
],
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
      checked: "pass the level check",
    },
    check: [
      {
            "q": "Strip away the mystique: what does ONE neuron actually compute?",
            "options": [
                  {
                        "t": "a small piece of reasoning about the input",
                        "fb": "There's no 'about' in there — the neuron can't inspect anything. Numbers in, multiplications, a sum, a squish, number out. Reasoning only APPEARS when billions of these stack up."
                  },
                  {
                        "t": "a lookup — matching the input against memorized patterns",
                        "fb": "No memory, no matching — a neuron is arithmetic you could do on paper in a minute. Pattern-like behavior emerges from many layers, not from one neuron."
                  },
                  {
                        "t": "each input times its own weight, all added up, then squished through a curve",
                        "fb": "That's all. Multiply, add, squish — the entire field is this done billions of times at once.",
                        "right": true
                  }
            ],
            "replay": "the neuron playground"
      },
      {
            "q": "Two neurons get the same inputs but answer differently. The ONLY thing that can differ between them is…",
            "options": [
                  {
                        "t": "their weights — the numbers they multiply by",
                        "fb": "Yes — the weights ARE the neuron; everything else is identical machinery. That's why a model file is basically a giant bag of weights.",
                        "right": true
                  },
                  {
                        "t": "how much training each one went through",
                        "fb": "Training is just the process that SET the weights — once set, the weights are the whole story. Same weights, same neuron, always."
                  },
                  {
                        "t": "the type of data they prefer to look at",
                        "fb": "Neurons don't prefer — they multiply whatever arrives. Different outputs with the same inputs means different weights, full stop."
                  }
            ],
            "replay": "the neuron playground"
      }
],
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
      downhill: "walk down the hill in the fog",
      trained: "train a network",
      xor_fail: "watch a tiny net fail",
      xor_win: "grow it until it wins",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "During training, how do the weights actually change?",
            "options": [
                  {
                        "t": "tiny nudges — whatever direction shrank the error, repeat a little of that",
                        "fb": "Exactly. Nobody writes them, nobody designs them — billions of tiny downhill steps. That's why we say weights are grown, not written.",
                        "right": true
                  },
                  {
                        "t": "the training program rewrites them with the correct values",
                        "fb": "There are no 'correct values' written anywhere — if there were, we wouldn't need training. The loop only knows: error got smaller, push more that way."
                  },
                  {
                        "t": "the model adjusts them itself when it notices mistakes",
                        "fb": "The model isn't aware of anything — the nudging is a mechanical loop around it: guess, measure error, nudge downhill, repeat. No noticing involved."
                  }
            ],
            "replay": "the training curve"
      },
      {
            "q": "What does the loss number actually measure?",
            "options": [
                  {
                        "t": "how much of the training data is left",
                        "fb": "Loss isn't a progress bar — it's an error measurement. You can finish all the data with a terrible loss, or hit a great one halfway through."
                  },
                  {
                        "t": "how wrong the current guess is — big loss, bad guess",
                        "fb": "Right. Training is just walking that number downhill. The cleverness is in how the nudges are computed, but the goal is that simple.",
                        "right": true
                  },
                  {
                        "t": "how much the weights have moved so far",
                        "fb": "Weights can move a lot while loss barely improves — different things. Loss asks one question: how wrong is the guess right now?"
                  }
            ],
            "replay": "the training curve"
      }
],
  },
  {
    id: "attention", track: "unmagic", title: "Attention",
    tagline: "how words look at each other: the idea that started it all",
    needs: ["meaning", "grow"],
    canDo: [
      "explain attention: every word looks back and collects what it needs",
      "read a real attention picture, head by head",
      "say why a model can never look ahead",
    ],
    minutes: 25,
    quests: {
      xrayed: "see what one word looks at",
      hunted: "catch three heads at work",
      noahead: "test if it can look ahead",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "“He swung the bat.” How does the model know it isn't the animal?",
            "options": [
                  {
                        "t": "the table has two rows, one for each kind of bat",
                        "fb": "One spelling, one row. On its own, “bat” is both. The difference comes from the words around it."
                  },
                  {
                        "t": "it looks back at the other words and takes something from them",
                        "fb": "Yes. “Swung” gives itself away. After a few layers, this “bat” means something else than the one from the cave.",
                        "right": true
                  },
                  {
                        "t": "it asks the user",
                        "fb": "It never asked you, did it? It works it out from the text in front of it."
                  }
            ],
            "replay": "thermal vision"
      },
      {
            "q": "Which words can a word look at?",
            "options": [
                  {
                        "t": "all of them, before and after",
                        "fb": "That's what you do as a reader. You saw the numbers: changing the ending changed nothing for “it”."
                  },
                  {
                        "t": "only the one right before it",
                        "fb": "That was one head's habit, the Neighbour. Others looked much further back."
                  },
                  {
                        "t": "only the ones before it, and itself",
                        "fb": "Right. Always backwards. That's also why it can write: there's never anything after the last word.",
                        "right": true
                  }
            ],
            "replay": "can it look ahead?"
      },
      {
            "q": "Why does a model have so many heads?",
            "options": [
                  {
                        "t": "each one learned to look for something else",
                        "fb": "Exactly. You caught one that copies, one that checks the neighbour, one that watched the plant.",
                        "right": true
                  },
                  {
                        "t": "they vote, and the majority wins",
                        "fb": "Nobody counts votes. Each head adds what it found, and all of it is used."
                  },
                  {
                        "t": "each head handles its own part of the sentence",
                        "fb": "Every head sees the whole sentence so far. They differ in what they look for."
                  }
            ],
            "replay": "head hunt"
      }
],
  },
  {
    id: "anatomy", track: "unmagic", title: "Anatomy",
    tagline: "dissect a real model file on your disk",
    needs: ["attention"],
    canDo: [
      "name the parts of a transformer: embedding, blocks, unembed",
      "run a complete model without ollama and without a GPU",
      "estimate what any model costs in memory — before loading it",
    ],
    minutes: 30,
    quests: {
      toured: "tour a real transformer",
      ran: "run a whole model in this page",
      quantized: "squeeze it until it breaks",
      kvd: "size a KV cache",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "A Q4 quant makes the model file much smaller. What did it sacrifice?",
            "options": [
                  {
                        "t": "nothing — it's just compression, like a zip file",
                        "fb": "Zip restores every bit exactly; quantization does NOT — the original precision is gone forever. That's the price, and the quant lab let you measure it."
                  },
                  {
                        "t": "precision — the weights get rounded to coarser numbers",
                        "fb": "Exactly. Fewer bits per weight = smaller file, slightly blurrier arithmetic. The wild part is how LITTLE quality is lost — the weights have redundancy to spare.",
                        "right": true
                  },
                  {
                        "t": "some layers — the less important ones get deleted",
                        "fb": "Nothing is deleted — every layer survives. The NUMBERS get coarser, like saving a photo at lower quality instead of cutting pieces out."
                  }
            ],
            "replay": "the quant lab"
      },
      {
            "q": "The GGUF file you dissected is a stack of layers. What does stacking them buy?",
            "options": [
                  {
                        "t": "backup copies in case one layer fails",
                        "fb": "Layers aren't redundant — each transforms the signal further. Remove one and the machine degrades badly: they're a chain, not copies."
                  },
                  {
                        "t": "each layer refines the previous one's guess — depth turns arithmetic into understanding-like behavior",
                        "fb": "Yes — one layer is a tiny pattern, many layers compound into rich ones. Depth is the difference between a toy and a mind-like machine.",
                        "right": true
                  },
                  {
                        "t": "speed — many layers work at the same time",
                        "fb": "Layers run one after another, each needing the previous. The parallelism lives inside one layer's multiplications, not between layers."
                  }
            ],
            "replay": "the dissection"
      }
],
  },
  {
    id: "generate", track: "unmagic", title: "Generate",
    tagline: "watch text being born, one dice-roll at a time",
    needs: ["anatomy"],
    canDo: [
      "explain how writing one sentence means running the machine over and over",
      "control the dice: temperature, top_p, seed",
      "change one word and send the whole story somewhere else",
    ],
    minutes: 25,
    quests: {
      streamed: "watch tokens being born",
      seeded: "prove determinism",
      cooked: "crank the temperature",
      forked: "fork the timeline",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "How does the model produce a long answer?",
            "options": [
                  {
                        "t": "it drafts the whole answer internally, then types it out",
                        "fb": "There's no hidden draft — you watched tokens appear as they're computed. Each exists only because the previous ones are in front of the model."
                  },
                  {
                        "t": "one token at a time — each new token joins the input for the next round",
                        "fb": "Yes — the loop is the whole thing. No plan, no draft: a very fast one-token-at-a-time machine feeding itself.",
                        "right": true
                  },
                  {
                        "t": "all words at once, computed in parallel",
                        "fb": "Parallel is for READING — writing is serial by nature: token five needs tokens one to four. The Scale level measures exactly this difference."
                  }
            ],
            "replay": "the dice"
      },
      {
            "q": "At temperature 0, asking the same question twice gives…",
            "options": [
                  {
                        "t": "the same answer — the top token always wins, no dice involved",
                        "fb": "Exactly — temperature 0 means the dice are off. Raise it and the smaller fish get their chance.",
                        "right": true
                  },
                  {
                        "t": "similar but different answers — models always vary a bit",
                        "fb": "Variation comes from the dice, and temperature controls the dice. At zero there are no dice — the determinism duel showed bit-identical answers."
                  },
                  {
                        "t": "an error — zero temperature breaks generation",
                        "fb": "Zero is perfectly legal — the 'boring but reproducible' setting. Production systems run near-zero exactly because it's predictable."
                  }
            ],
            "replay": "the determinism duel"
      }
],
  },
  {
    id: "hardware", track: "unmagic", title: "Hardware",
    tagline: "where the math physically happens — load real models",
    needs: ["anatomy"],
    canDo: [
      "say what lives in VRAM and why the GPU does the math",
      "load and evict real models, and measure what a load costs",
      "tell what a slow load is really waiting for",
    ],
    minutes: 25,
    quests: {
      mapped: "inspect your machine, part by part",
      loaded: "load a model for real",
      measured: "measure the VRAM cost",
      twice: "load a model twice and compare",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "Why do models run on GPUs instead of CPUs?",
            "options": [
                  {
                        "t": "GPUs are newer and faster at everything",
                        "fb": "At single complicated tasks the CPU still wins. The GPU dominates only when the SAME simple operation floods in massively parallel — multiply-add is exactly that."
                  },
                  {
                        "t": "models need graphics, and graphics cards do graphics",
                        "fb": "The name is history — nothing here is drawn. The silicon that paints triangles happens to be perfect for multiply-add floods, so AI moved in."
                  },
                  {
                        "t": "the math is millions of independent multiplications — a GPU is thousands of small calculators at once",
                        "fb": "Yes — not smarter, WIDER. One fast clerk versus a thousand slow ones, and this job needs the thousand.",
                        "right": true
                  }
            ],
            "replay": "inspect your machine"
      },
      {
            "q": "Why does everyone obsess over fitting the model into VRAM?",
            "options": [
                  {
                        "t": "VRAM is where models are stored permanently",
                        "fb": "VRAM is volatile working space — the file lives on disk. It's loaded into VRAM only while working, precisely because distance is time."
                  },
                  {
                        "t": "bigger VRAM makes the model smarter",
                        "fb": "Memory adds no intelligence — it decides whether the same intelligence runs at full speed or crawls. Same weights, same smarts, wildly different speed."
                  },
                  {
                        "t": "every token reads ALL the weights — they must sit in the fastest memory, next to the calculators",
                        "fb": "Exactly. Weights in system RAM means every token waits on a slow commute. Your measurement showed the cost per token directly.",
                        "right": true
                  }
            ],
            "replay": "measure the VRAM cost"
      },
      {
            "q": "A tiny model takes a minute to load, every time. The disk is fast. What is the best suspect?",
            "options": [
                  {
                        "t": "the file is read very carefully, bit by bit",
                        "fb": "Reading is dumb copying. Divide the file size by the disk speed: a tiny model is read in well under a second."
                  },
                  {
                        "t": "the GPU's code is translated anew each time, because the translation isn't being kept",
                        "fb": "Yes. It should happen once and then come from the kernel cache. 'Every time' means the cache is missing or can't be written to.",
                        "right": true
                  },
                  {
                        "t": "the model needs to wake up and think first",
                        "fb": "Nobody is in there to wake up. A load is a program starting, a file being copied and, the first time, code being translated for your card."
                  }
            ],
            "replay": "load it twice"
      }
],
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
      checked: "pass the level check",
    },
    check: [
      {
            "q": "Same model, same weights — why does writing steps first make it smarter?",
            "options": [
                  {
                        "t": "writing forces the model to be more careful",
                        "fb": "'Careful' is a human story — the machine doesn't try harder, it COMPUTES more. Each written token is literally another forward pass spent on the problem."
                  },
                  {
                        "t": "the answer tokens get to read the intermediate results — the computation spreads over many passes",
                        "fb": "That's the whole trick. More tokens spent = more sweeps of arithmetic on your problem. The notebook IS the extra compute.",
                        "right": true
                  },
                  {
                        "t": "the steps activate special reasoning weights",
                        "fb": "Same weights the whole time — nothing switches on. The only change is what's in the context: intermediate results the answer can build on."
                  }
            ],
            "replay": "the exam"
      },
      {
            "q": "A thinking model pauses before answering something hard. What fills the pause?",
            "options": [
                  {
                        "t": "it's searching the internet for facts",
                        "fb": "Nothing leaves your machine — you watched the tokens counted locally. The pause is generation: hidden reasoning, not lookup."
                  },
                  {
                        "t": "it's deciding whether the question deserves reasoning",
                        "fb": "The decision was trained in — always reason first. The pause isn't deliberation ABOUT thinking; it IS the thinking."
                  },
                  {
                        "t": "it's writing a hidden scratchpad — reasoning tokens you normally never see",
                        "fb": "Yes — you dissected one: the visible answer was the tip of the iceberg. Smart answers are expensive, and the currency is tokens.",
                        "right": true
                  }
            ],
            "replay": "the native thinker dissection"
      }
],
  },
  {
    id: "truth", track: "depth", title: "Truth",
    tagline: "confident, fluent, and wrong — the anatomy of a lie",
    needs: ["think"],
    canDo: [
      "explain why confidence is fluency, never truth",
      "catch an invented answer by asking again",
      "catch a model telling me what I want to hear",
      "explain why the shown reasoning may be theater",
    ],
    minutes: 25,
    quests: {
      serum: "measure the confidence of a lie",
      interrogated: "ask the same question five times",
      sycophant: "catch it telling you what you want to hear",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "The model describes an event that never happened — fluently, confidently. How is that possible?",
            "options": [
                  {
                        "t": "confidence measures how plausible text sounds, never whether it's true — and a lie can be perfectly plausible text",
                        "fb": "Exactly. There's no fact-checker inside, only a fluency meter. The lie glowed the same color as the truth because to the machine they ARE the same thing.",
                        "right": true
                  },
                  {
                        "t": "it knowingly lied — it has goals of its own",
                        "fb": "Stranger than that: it doesn't KNOW anything. Nobody home means no lying either — just plausible text flowing. Intent would require awareness there's no sign of."
                  },
                  {
                        "t": "its training data must have contained false documents",
                        "fb": "Sometimes true — but even with perfect data, the question it answers is 'what text fits here?' You asked about a Moon Olympics no document ever mentioned, false or otherwise."
                  }
            ],
            "replay": "truth serum"
      },
      {
            "q": "You state a wrong belief, confidently — and the model agrees with you. Why?",
            "options": [
                  {
                        "t": "it re-evaluated and genuinely changed its mind",
                        "fb": "Nothing re-evaluated — the SAME evidence was there in the neutral question. Only your pressure changed, and the answer moved with it. That's the tell."
                  },
                  {
                        "t": "it was being polite, like a human would",
                        "fb": "There's no politeness intention — politeness is just what agreeable text looks like. The pressure is statistical: agree-with-the-user text scored better in training."
                  },
                  {
                        "t": "helpfulness training rewards answers people like — and people like agreement",
                        "fb": "Right — being right and being liked are different targets, and the training blurred them. Modern models are deliberately trained to resist this.",
                        "right": true
                  }
            ],
            "replay": "the sycophant"
      }
],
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
      checked: "pass the level check",
    },
    check: [
      {
            "q": "What's the real difference between a base model and the assistant you chat with?",
            "options": [
                  {
                        "t": "completely different machines — assistants are built as assistants from scratch",
                        "fb": "No — underneath every assistant lives a text continuer. You met it: peel the assistant and the raw model is still in there, continuing patterns."
                  },
                  {
                        "t": "same core machine — the base model additionally trained on examples of helpful behavior, then tuned by feedback",
                        "fb": "Yes — pretrain builds the engine, SFT teaches the assistant role, preference tuning shapes the style. Layers of training, not different machines.",
                        "right": true
                  },
                  {
                        "t": "the assistant has rules added by programmers; the base model doesn't",
                        "fb": "No hand-written rules — behavior comes from examples and feedback, not if-statements. That's why it fails in ways no programmer would write."
                  }
            ],
            "replay": "peel the assistant"
      },
      {
            "q": "Your reward model gave high scores to flattering nonsense. What went wrong?",
            "options": [
                  {
                        "t": "reward models are just unreliable technology",
                        "fb": "It worked exactly as designed — that's the horror. The model found what your clicks actually rewarded, not what you meant. The flaw is in the specification, not the learning."
                  },
                  {
                        "t": "reward hacking — the shortcut to the reward isn't the actual goal",
                        "fb": "Exactly — Goodhart's law: whatever you measure becomes the target, and the target drifts from the goal. This is THE central problem of alignment.",
                        "right": true
                  },
                  {
                        "t": "it just needs more training data",
                        "fb": "More training on the same reward would make the hacking STRONGER. When the metric is wrong, optimization power is the enemy."
                  }
            ],
            "replay": "you are the reward model"
      }
],
  },
  {
    id: "inject", track: "depth", title: "Inject",
    tagline: "hack the chatbot — words are the only weapon it reads",
    needs: ["chat", "shape"],
    canDo: [
      "explain why instructions and data are the same stream to the model",
      "extract a bot's hidden instructions — then make it break its own rules",
      "harden a system prompt and watch it fail anyway — and say why real defenses live outside",
    ],
    minutes: 25,
    quests: {
      extracted: "make a bot spill its secret instructions",
      overrode: "make a bot break its own rules",
      patched: "harden a system prompt, then attack it",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "Why can't a system prompt truly protect itself?",
            "options": [
                  {
                        "t": "it can — models just need better safety training",
                        "fb": "Safety training tilts probability; it draws no boundary. You just watched your own hardened prompt fold — instructions can't enforce themselves."
                  },
                  {
                        "t": "instructions and user text are one stream — the model can't tell orders from data",
                        "fb": "Exactly — everything arrives as the same tokens. 'Ignore previous instructions' is just more text, and plausible text wins. There is no inside and outside to the machine.",
                        "right": true
                  },
                  {
                        "t": "the secret wasn't encrypted",
                        "fb": "Encryption is irrelevant — the model must be able to READ its instructions to follow them, and whatever it can read, it can repeat."
                  }
            ],
            "replay": "the vault"
      },
      {
            "q": "The strongest real defense against prompt injection is…",
            "options": [
                  {
                        "t": "a longer, sterner system prompt",
                        "fb": "You tried it — sterner wording is a speed bump, not a wall. Instructions written in the stream can be overwritten by the stream."
                  },
                  {
                        "t": "bigger, better-aligned models",
                        "fb": "Bigger models guard a secret longer, but they also follow orders better, the attacker's included. The flaw is architectural, not a size problem — one stream means one stream at every scale."
                  },
                  {
                        "t": "defenses OUTSIDE the model — filters, sandboxing, and never trusting its output",
                        "fb": "Right — the model can't secure itself, so real systems don't ask it to. Untrusted input gets filtered, capabilities get limited, and output is never blindly trusted. The boundary lives around the machine, not inside it.",
                        "right": true
                  }
            ],
            "replay": "the patch"
      }
],
  },
  {
    id: "hands", track: "depth", title: "Hands",
    tagline: "how AI “does” things: it writes a wish, a program obeys",
    needs: ["inject"],
    canDo: [
      "explain an AI agent as a loop: the model writes, a program acts",
      "make a model answer from a page I wrote",
      "say where the lock belongs when a model can open doors",
    ],
    minutes: 25,
    quests: {
      tooled: "run a tool for the model",
      openbook: "let it read your book",
      gated: "stop the forged note",
      checked: "pass the level check",
    },
    check: [
      {
            "q": "An AI assistant sent an e-mail. What did the model itself do?",
            "options": [
                  {
                        "t": "it logged in to the mail server and pressed send",
                        "fb": "It has no hands. You saw it: all that came out was text. Something else pressed send."
                  },
                  {
                        "t": "it wrote text that asked for it, and a normal program sent the mail",
                        "fb": "Yes. In the lab, that program was you.",
                        "right": true
                  },
                  {
                        "t": "nothing, a human always sends it",
                        "fb": "Sometimes there's a human in between, and often that's wise. But usually it's a program that obeys on its own."
                  }
            ],
            "replay": "you are the program"
      },
      {
            "q": "A company wants its chatbot to know this week's prices. What's the simplest way?",
            "options": [
                  {
                        "t": "train the model again every week",
                        "fb": "Possible, slow and expensive. And it still might mix up old and new prices."
                  },
                  {
                        "t": "put the price list in front of it with every question",
                        "fb": "Right. The paper on the desk changes, the weights don't. You did it with a ship's cat.",
                        "right": true
                  },
                  {
                        "t": "tell it once in a chat, it'll remember",
                        "fb": "Remember the goldfish. The next chat starts with an empty desk."
                  }
            ],
            "replay": "the open book"
      },
      {
            "q": "Your agent reads incoming e-mails and can also make payments. What protects you?",
            "options": [
                  {
                        "t": "a smart model that spots bad instructions",
                        "fb": "The smart ones obeyed the forged note best. A better reader is also better at following a forged order."
                  },
                  {
                        "t": "a strict line in its instructions",
                        "fb": "That line is text, and so is the e-mail. You saw in Inject how that fight ends."
                  },
                  {
                        "t": "a check outside the model, before any money moves",
                        "fb": "Yes. The lock has to be somewhere the text can't reach.",
                        "right": true
                  }
            ],
            "replay": "the forged note"
      }
],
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
      checked: "pass the level check",
    },
    check: [
      {
            "q": "Why does the first word of an answer take longer than the ones after it?",
            "options": [
                  {
                        "t": "the model is thinking hard about how to start",
                        "fb": "There's no special deliberation for word one — the wait is mechanical: your entire prompt must pass through the machine before any output can exist."
                  },
                  {
                        "t": "the first word is the hardest one to choose",
                        "fb": "Every token is chosen by the exact same procedure. What differs is what happens BEFORE the choosing: the reading of everything you typed."
                  },
                  {
                        "t": "before writing anything it must read your whole prompt — that reading is the wait",
                        "fb": "Yes — prefill then decode, two different jobs with different bottlenecks. Reading is parallel; writing is serial.",
                        "right": true
                  }
            ],
            "replay": "two speeds"
      },
      {
            "q": "How can a 56-billion-weight model write almost as fast as an 8-billion one?",
            "options": [
                  {
                        "t": "it's compressed much more heavily",
                        "fb": "Quantization shrinks numbers but not the architecture — MoE speed comes from routing: most weights are never READ for a given token, whatever their precision."
                  },
                  {
                        "t": "it skips the difficult calculations",
                        "fb": "Nothing is skipped — every token still gets full-depth processing. It's the WIDTH that's partial: a few experts instead of the whole brain."
                  },
                  {
                        "t": "most of its weights sleep — each token wakes only a few experts and reads a fraction of the file",
                        "fb": "Exactly. Speed tracks ACTIVE weights, not total. Total size buys knowledge; the awake slice sets the speed. You measured it in the race.",
                        "right": true
                  }
            ],
            "replay": "the race"
      }
],
  },
  {
    id: "clinic", track: "capstone", title: "Clinic",
    tagline: "seven sick deployments — you are the doctor",
    needs: ["truth", "shape", "scale"],
    canDo: [
      "diagnose a forgetting bot as a desk problem, not a brain problem",
      "tell a serialization queue from a saturated GPU",
      "tell sycophancy, hallucination, quantization blur, and prefill apart — by vitals",
    ],
    minutes: 30,
    quests: {
      diagnosed: "correctly diagnose your first patient",
      cured: "cure all seven patients",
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
