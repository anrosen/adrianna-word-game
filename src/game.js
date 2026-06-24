/* Bloom — grow a word into a vine of flowers, one letter at a time. */
(function () {
  "use strict";

  // ---------- dictionary ----------
  const WORDS = window.BLOOM_WORDS || [];
  const SEEDS = window.BLOOM_SEEDS || ["cat"];
  const DICT = new Map();           // word -> frequency rank (lower = more common)
  WORDS.forEach((w, i) => DICT.set(w, i));

  // ---------- love notes (revealed as the vine grows) ----------
  const LOVE_NOTES = [
    "Every word you grow here, I grew thinking of you. 💛",
    "You make the ordinary bloom — always have.",
    "If words were flowers, you'd be the whole garden.",
    "I'd plant a hundred of these just to watch you smile.",
    "Patient, clever, lovely — that's how you play, that's just you.",
    "Some letters change everything. So did meeting you.",
    "Keep going. I love watching your mind work.",
    "However long your vine, mine for you is longer.",
    "Made for you, by Andrew — with all my love. 🌷",
  ];

  // ---------- flower palette ----------
  const PETAL_COLORS = [
    "#ff6ea9", "#9b7be8", "#ffb84d", "#ff8fb3", "#7ec8e3",
    "#c084fc", "#ff7e7e", "#5ad1a5", "#ffd166", "#f48fb1",
  ];
  const BOUQUET_EMOJI = ["🌸", "🌷", "🌹", "🌺", "🌻", "💐", "🪻", "🏵️"];

  // ---------- state ----------
  let state = null;

  function freshState(seed) {
    return {
      seed: seed,
      chain: [seed],          // list of words, base -> tip
      score: 0,
      hintsLeft: 3,
      notesShown: 0,
      maxLen: seed.length,
      mode: state ? state.mode : "daily",
    };
  }

  // ---------- persistence ----------
  const LS = {
    get best() { return +(localStorage.getItem("bloom.best") || 0); },
    set best(v) { localStorage.setItem("bloom.best", v); },
    get longest() { return +(localStorage.getItem("bloom.longest") || 0); },
    set longest(v) { localStorage.setItem("bloom.longest", v); },
    get seenHowto() { return localStorage.getItem("bloom.howto") === "1"; },
    set seenHowto(v) { localStorage.setItem("bloom.howto", v ? "1" : "0"); },
  };

  // ---------- helpers ----------
  function letterCount(w) {
    const m = {};
    for (const ch of w) m[ch] = (m[ch] || 0) + 1;
    return m;
  }

  // Is `next` a valid growth of `prev`? (all of prev's letters + exactly one more)
  // returns { ok:true } or { ok:false, reason:"..." }
  function checkGrowth(prev, next) {
    if (!/^[a-z]+$/.test(next)) return { ok: false, reason: "Letters only, love 🙂" };
    if (next.length !== prev.length + 1)
      return { ok: false, reason: "Add exactly one new letter (keep the rest)." };
    const pc = letterCount(prev), nc = letterCount(next);
    for (const ch in pc) {
      if ((nc[ch] || 0) < pc[ch])
        return { ok: false, reason: "Keep every letter of “" + prev + "”, then add one." };
    }
    if (!DICT.has(next)) return { ok: false, reason: "Hmm, I don't know that word 🌱" };
    return { ok: true };
  }

  // which letter is newly added going prev -> next
  function addedLetter(prev, next) {
    const pc = letterCount(prev), nc = letterCount(next);
    for (const ch in nc) if ((nc[ch] || 0) > (pc[ch] || 0)) return ch;
    return "";
  }

  function wordPoints(w) { return w.length * w.length; }

  // find a valid next word for hints / "still growable?" — prefer common words
  function findGrowth(prev, exclude) {
    const pc = letterCount(prev);
    let best = null, bestRank = Infinity;
    const target = prev.length + 1;
    // scan dictionary; it's ordered by frequency so we can stop early once found common
    for (let i = 0; i < WORDS.length; i++) {
      const w = WORDS[i];
      if (w.length !== target) continue;
      if (exclude && exclude.has(w)) continue;
      const nc = letterCount(w);
      let ok = true;
      for (const ch in pc) { if ((nc[ch] || 0) < pc[ch]) { ok = false; break; } }
      if (ok) { best = w; bestRank = i; break; } // first hit is most common
    }
    return best;
  }

  // ---------- daily seed (deterministic per date) ----------
  function dailySeed() {
    const d = new Date();
    const key = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    // simple hash
    let h = key % 2147483647;
    h = (h * 48271) % 2147483647;
    return SEEDS[h % SEEDS.length];
  }
  function randomSeed() {
    return SEEDS[Math.floor(Math.random() * SEEDS.length)];
  }

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const vine = $("vine");
  const input = $("wordInput");
  const toastEl = $("toast");

  // ---------- rendering ----------
  function flowerSVG(len, idx) {
    const size = Math.min(26 + (len - 3) * 6, 58);
    const r = size / 2;
    const petalColor = PETAL_COLORS[idx % PETAL_COLORS.length];
    const petals = Math.min(5 + Math.max(0, len - 4), 9);
    const cx = r, cy = r, pr = r * 0.42, dist = r * 0.5;
    let p = "";
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const x = cx + Math.cos(a) * dist;
      const y = cy + Math.sin(a) * dist;
      p += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pr.toFixed(1)}" fill="${petalColor}"/>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${p}<circle cx="${cx}" cy="${cy}" r="${(r*0.34).toFixed(1)}" fill="var(--sun)"/></svg>`;
  }

  function nodeEl(word, prev, idx, isSeed) {
    const el = document.createElement("div");
    el.className = "node" + (isSeed ? " seed" : " pop");
    const newCh = isSeed ? "" : addedLetter(prev, word);
    let wordHtml = word;
    if (newCh) {
      // highlight one instance of the newly added letter
      const at = word.indexOf(newCh);
      wordHtml = word.slice(0, at) + '<span class="new">' + newCh + "</span>" + word.slice(at + 1);
    }
    el.innerHTML =
      '<div class="bloom">' + (isSeed ? seedSprout() : flowerSVG(word.length, idx)) + "</div>" +
      '<div class="word">' + wordHtml + "</div>" +
      '<div class="pts">' + (isSeed ? "seed" : "+" + wordPoints(word)) + "</div>";
    return el;
  }

  function seedSprout() {
    return '<svg width="26" height="26" viewBox="0 0 26 26">' +
      '<path d="M13 24 V12" stroke="var(--leaf-deep)" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M13 15 C7 14 6 9 6 9 C12 9 13 14 13 15Z" fill="var(--leaf)"/>' +
      '<path d="M13 13 C19 12 20 7 20 7 C14 7 13 12 13 13Z" fill="var(--leaf)"/>' +
      "</svg>";
  }

  function renderAll() {
    vine.innerHTML = "";
    state.chain.forEach((w, i) => {
      const prev = i > 0 ? state.chain[i - 1] : null;
      vine.appendChild(nodeEl(w, prev, i, i === 0));
    });
    updateHUD();
  }

  function appendNode(word, prev, idx) {
    vine.appendChild(nodeEl(word, prev, idx, false));
  }

  function updateHUD() {
    $("score").textContent = state.score;
    $("chain").textContent = state.chain.length;
    $("best").textContent = LS.best;
    $("hintCount").textContent = "(" + state.hintsLeft + ")";
    $("hintBtn").disabled = state.hintsLeft <= 0;
    $("undoBtn").disabled = state.chain.length <= 1;
    const tip = state.chain[state.chain.length - 1];
    $("currentHint").innerHTML =
      "growing from <b>" + tip + "</b> — make a " + (tip.length + 1) + "-letter word";
    input.placeholder = tip + " + one letter…";
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg, kind) {
    toastEl.textContent = msg;
    toastEl.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = "toast"; }, 2200);
  }

  // ---------- love notes ----------
  function maybeRevealNote() {
    // reveal a new note each time the vine reaches a new longest word length
    const tip = state.chain[state.chain.length - 1];
    if (tip.length > state.maxLen) {
      state.maxLen = tip.length;
      if (state.notesShown < LOVE_NOTES.length) {
        addNote(LOVE_NOTES[state.notesShown]);
        state.notesShown++;
      }
    }
  }
  function addNote(text) {
    const box = $("notes");
    box.hidden = false;
    const li = document.createElement("li");
    li.textContent = text;
    $("notesList").appendChild(li);
  }

  // ---------- core: try to grow ----------
  function attemptGrow(raw) {
    const next = (raw || "").trim().toLowerCase();
    if (!next) return;
    const tip = state.chain[state.chain.length - 1];
    if (state.chain.includes(next)) {
      return fail("“" + next + "” already bloomed this round 🌸");
    }
    const res = checkGrowth(tip, next);
    if (!res.ok) return fail(res.reason);

    // success!
    const prev = tip;
    state.chain.push(next);
    const gained = wordPoints(next);
    state.score += gained;
    appendNode(next, prev, state.chain.length - 1);
    input.value = "";
    bumpScore();
    maybeRevealNote();
    updateHUD();
    celebrateWord(next, gained);

    // best score
    if (state.score > LS.best) LS.best = state.score;
    if (state.chain.length > LS.longest) LS.longest = state.chain.length;

    // can it still grow?
    if (!findGrowth(next, new Set(state.chain))) {
      setTimeout(() => endBloom(true), 650);
    }
  }

  function fail(reason) {
    toast(reason, "bad");
    input.classList.remove("shake");
    void input.offsetWidth; // reflow to restart animation
    input.classList.add("shake");
  }

  function celebrateWord(word, pts) {
    const cheers = ["lovely!", "gorgeous 🌸", "yes!", "blooming!", "so pretty", "nice one 💛", "beautiful"];
    if (word.length >= 7) toast("magnificent — " + word.length + " letters! +" + pts, "good");
    else toast(cheers[Math.floor(Math.random() * cheers.length)] + "  +" + pts, "good");
  }

  function bumpScore() {
    const s = $("score");
    s.style.transition = "transform 0.2s";
    s.style.transform = "scale(1.35)";
    setTimeout(() => { s.style.transform = "none"; }, 200);
  }

  // ---------- end of a bloom ----------
  function endBloom(autoStuck) {
    const chain = state.chain;
    const tip = chain[chain.length - 1];
    const overlay = $("overlay");
    // bouquet: one flower per word grown
    const bq = $("overlayBouquet");
    bq.innerHTML = "";
    const n = Math.min(chain.length - 1, 18);
    for (let i = 0; i < Math.max(n, 1); i++) {
      const s = document.createElement("span");
      s.textContent = BOUQUET_EMOJI[i % BOUQUET_EMOJI.length];
      s.style.animationDelay = (i * 0.06) + "s";
      bq.appendChild(s);
    }
    const grown = chain.length - 1;
    let title, msg;
    if (grown === 0) {
      title = "A fresh seed 🌱";
      msg = "No blooms yet — give it a try! Add one letter to “" + state.seed + "”.";
    } else if (autoStuck) {
      title = "Fully bloomed! 🌸";
      msg = "“" + tip + "” can't grow any further — what a vine. " +
            (grown >= 4 ? "You're a natural at this." : "Try a new seed and beat it!");
    } else {
      title = "Beautiful bloom!";
      msg = "You grew “" + state.seed + "” all the way to “" + tip + "”.";
    }
    $("overlayTitle").textContent = title;
    $("overlayMsg").textContent = msg;
    $("overlayStats").innerHTML =
      stat(grown, "flowers") + stat(state.score, "score") + stat(tip.length, "longest word");
    overlay.hidden = false;
    rainPetals(28);
  }
  function stat(v, label) {
    return '<div class="s"><b>' + v + "</b><small>" + label + "</small></div>";
  }

  // ---------- share ----------
  function shareText() {
    const chain = state.chain;
    const grown = chain.length - 1;
    return "🌸 Bloom — I grew " + chain[0] + " → " + chain[chain.length - 1] +
      "\n" + grown + " flowers · " + state.score + " points" +
      "\n" + chain.join(" → ");
  }
  function doShare() {
    const text = shareText();
    if (navigator.share) {
      navigator.share({ text: text }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(
        () => toast("Copied your bloom to share 🌷", "good"),
        () => toast(text)
      );
    } else {
      toast("Your bloom: " + chain0());
    }
  }
  function chain0() { return state.chain.join(" → "); }

  // ---------- petals ----------
  function spawnPetals() {
    const wrap = $("petals");
    const glyphs = ["🌸", "🌷", "🌺", "💮", "🪷", "❀"];
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("span");
      s.className = "p";
      s.textContent = glyphs[i % glyphs.length];
      s.style.left = Math.random() * 100 + "vw";
      s.style.fontSize = 12 + Math.random() * 18 + "px";
      s.style.animationDuration = 9 + Math.random() * 11 + "s";
      s.style.animationDelay = -Math.random() * 12 + "s";
      s.style.opacity = 0.3 + Math.random() * 0.4;
      wrap.appendChild(s);
    }
  }
  function rainPetals(count) {
    const wrap = $("petals");
    const glyphs = ["🌸", "🌷", "🌺", "💛", "🪷"];
    for (let i = 0; i < count; i++) {
      const s = document.createElement("span");
      s.className = "p";
      s.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      s.style.left = Math.random() * 100 + "vw";
      s.style.fontSize = 16 + Math.random() * 18 + "px";
      const dur = 4 + Math.random() * 3;
      s.style.animationDuration = dur + "s";
      s.style.opacity = 0.8;
      wrap.appendChild(s);
      setTimeout(() => s.remove(), dur * 1000);
    }
  }

  // ---------- new game ----------
  function startGame(mode) {
    const seed = mode === "free" ? randomSeed() : dailySeed();
    state = freshState(seed);
    state.mode = mode;
    $("notes").hidden = true;
    $("notesList").innerHTML = "";
    $("overlay").hidden = true;
    renderAll();
    input.value = "";
    input.focus();
  }

  // ---------- wiring ----------
  function init() {
    spawnPetals();
    $("best").textContent = LS.best;

    // how-to: show on first visit
    if (LS.seenHowto) $("howto").hidden = true;
    const closeHowto = () => { $("howto").hidden = true; LS.seenHowto = true; input.focus(); };
    $("howtoClose").addEventListener("click", closeHowto);
    $("howtoStart").addEventListener("click", closeHowto);
    $("helpBtn").addEventListener("click", () => { $("howto").hidden = false; });

    $("growform").addEventListener("submit", (e) => {
      e.preventDefault();
      attemptGrow(input.value);
    });
    $("growBtn").addEventListener("click", () => attemptGrow(input.value));

    $("hintBtn").addEventListener("click", () => {
      if (state.hintsLeft <= 0) return;
      const tip = state.chain[state.chain.length - 1];
      const g = findGrowth(tip, new Set(state.chain));
      if (!g) { toast("This one's fully bloomed 🌸", "good"); return; }
      state.hintsLeft--;
      const ch = addedLetter(tip, g);
      // gentle hint: reveal the new letter + first letter, not the whole word
      toast("try adding a “" + ch.toUpperCase() + "” … starts with “" + g[0] + "”", "good");
      updateHUD();
    });

    $("undoBtn").addEventListener("click", () => {
      if (state.chain.length <= 1) return;
      const removed = state.chain.pop();
      state.score -= wordPoints(removed);
      if (state.score < 0) state.score = 0;
      renderAll();
      toast("plucked “" + removed + "” 🍃");
    });

    $("shareBtn").addEventListener("click", doShare);
    $("overlayShare").addEventListener("click", doShare);
    $("newBtn").addEventListener("click", () => startGame(state.mode));
    $("overlayAgain").addEventListener("click", () => startGame(state.mode === "daily" ? "free" : state.mode));

    $("modeDaily").addEventListener("click", () => switchMode("daily"));
    $("modeFree").addEventListener("click", () => switchMode("free"));

    startGame("daily");
  }

  function switchMode(mode) {
    $("modeDaily").classList.toggle("active", mode === "daily");
    $("modeFree").classList.toggle("active", mode === "free");
    startGame(mode);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
