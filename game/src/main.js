// Mistmarrow Lake — The Bell Below the Water.
// A complete fishing game in one canvas: aim and charge a cast, watch the
// bobber among the fish shadows, strike when the little bell rings, then fight
// the fish on a tension line — hold to reel, ease off when it runs, keep the
// needle in the green. Sell nothing by hand: the stall counts every catch into
// the day's worth, coins buy tackle, baits and new spots, and the journal
// fills across days. Static files only, no network, keyboard and mouse.

import { SPOTS, BAITS, SPECIES, RARITY, UPGRADES, QUESTS, rollSpecies, rollWeight } from "./species.js";
import * as Snd from "./audio.js";

const W = 1280;
const H = 720;
const SURFACE = 302; // waterline y
const canvas = document.getElementById("lake");
const ctx = canvas.getContext("2d");

// ---------- deterministic rng for staged screenshots ----------
const params = new URLSearchParams(location.search);
const SHOT = params.get("shot");
let seed = Number(params.get("seed") || 7) >>> 0;
function rng() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const rand = SHOT ? rng : Math.random;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- persistent progress ----------
const SAVE_KEY = "mistmarrow-lake-v1";
const freshSave = () => ({
  coins: 40,
  day: 1,
  spot: "dock",
  bait: "crumb",
  ownedBaits: ["crumb"],
  unlockedSpots: ["dock"],
  tackle: { rod: 0, reel: 0, line: 0, lantern: 0 },
  journal: {}, // speciesId -> { count, bestKg }
  questsDone: [],
  totalCaught: 0,
  bestKg: 0,
});
let save = freshSave();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw && !SHOT) save = { ...freshSave(), ...JSON.parse(raw) };
} catch { /* private mode: play unsaved */ }
function persist() {
  if (SHOT) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ }
}

// ---------- day state ----------
const DAY_SECONDS = 300; // 06:00 -> 20:00 in five real minutes
const game = {
  screen: "title", // title | play | dayend
  phase: "aim", // aim | charging | flying | waiting | bite | fight | caught | escaped
  time: 0,
  dayT: 0.06, // 0..1 across the day
  mouse: { x: 820, y: 430 },
  charge: 0,
  chargeDir: 1,
  castFrom: { x: 318, y: 238 },
  bobber: null, // {x,y,vx,vy,landed,sink}
  target: null,
  waitTimer: 0,
  biteTimer: 0,
  nibbles: 0,
  hooked: null, // {species, kg, value, perfect}
  fight: null,
  dayLog: [], // {name, kg, value, rarity}
  dayEarned: 0,
  dayCaught: 0,
  panel: null, // log | shop
  lastCatch: null,
  message: "",
  messageT: 0,
  shake: 0,
  bellPulse: 0,
  reelClickT: 0,
};

// Ambient life and effects.
const fishShadows = [];
const ripples = [];
const particles = [];
const mistBands = [];
const stars = [];
for (let i = 0; i < 90; i++) stars.push({ x: rand() * W, y: rand() * 240, r: 0.6 + rand() * 1.5, tw: rand() * 6.28 });
for (let i = 0; i < 7; i++) mistBands.push({ y: 250 + i * 26 + rand() * 14, speed: 4 + rand() * 9, off: rand() * W, alpha: 0.05 + rand() * 0.09 });

function currentSpot() { return SPOTS.find((s) => s.id === save.spot) || SPOTS[0]; }
function currentBait() { return BAITS.find((b) => b.id === save.bait) || BAITS[0]; }
function tacklePower() {
  return {
    rod: 1 + save.tackle.rod * 0.22, // tension headroom
    reel: 1 + save.tackle.reel * 0.28, // line recovered per second
    line: 1 + save.tackle.line * 0.3, // forgiveness before a snap
    lantern: save.tackle.lantern, // mist thinning
  };
}

function spawnShadow(nearBobber = false) {
  const spot = currentSpot();
  const depth = lerp(spot.depth[0], spot.depth[1], rand());
  const species = rollSpecies(spot.id, currentBait(), rand);
  const fromLeft = rand() < 0.5;
  return {
    species,
    x: nearBobber && game.bobber ? game.bobber.x + (rand() - 0.5) * 420 : (fromLeft ? 330 : 1260),
    y: SURFACE + 40 + depth * (H - SURFACE - 110),
    vx: (fromLeft ? 1 : -1) * (14 + rand() * 26),
    size: 26 + species.rarity * 9 + rand() * 22,
    wob: rand() * 6.28,
    curious: 0,
  };
}
for (let i = 0; i < 9; i++) {
  const s = spawnShadow();
  s.x = 360 + rand() * 880;
  fishShadows.push(s);
}

function addRipple(x, y, big = false) {
  ripples.push({ x, y, r: big ? 10 : 5, max: big ? 90 : 46, alpha: 0.75 });
}
function addParticles(x, y, n, color, speed = 130, gravity = 340, life = 0.7) {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const v = speed * (0.3 + rand() * 0.9);
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.55,
      life: life * (0.5 + rand() * 0.8), maxLife: life, color, r: 1.5 + rand() * 2.6, gravity,
    });
  }
}
function say(text, seconds = 2.6) {
  game.message = text;
  game.messageT = seconds;
  renderPrompt();
}

// ---------- DOM helpers ----------
const $ = (id) => document.getElementById(id);
const els = {
  hud: $("hud"), spots: $("spots"), baitBar: $("bait-bar"), prompt: $("prompt"),
  toast: $("toast"), title: $("title-screen"), catchCard: $("catch-card"),
  panel: $("panel"), panelTitle: $("panel-title"), panelBody: $("panel-body"),
  dayEnd: $("day-end"), dayEndTitle: $("day-end-title"), dayEndBody: $("day-end-body"),
};
let toastTimer = 0;
function toast(text) {
  els.toast.textContent = text;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3400);
}

function clockText() {
  const mins = 360 + game.dayT * 840; // 06:00..20:00
  const hh = Math.floor(mins / 60);
  const mm = Math.floor(mins % 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
function journalCount() { return Object.keys(save.journal).length; }

function renderHud() {
  $("hud-day").textContent = `☀ Day ${save.day}`;
  $("hud-clock").textContent = `🕰 ${clockText()}`;
  $("sun-fill").style.width = `${Math.round(game.dayT * 100)}%`;
  $("hud-coins").textContent = `🪙 ${save.coins}`;
  $("hud-catch").textContent = `🐟 ${game.dayCaught} caught today`;
  $("hud-journal").textContent = `📖 ${journalCount()}/${SPECIES.length}`;
}

function renderSpots() {
  els.spots.innerHTML = "";
  for (const spot of SPOTS) {
    const unlocked = save.unlockedSpots.includes(spot.id);
    const btn = document.createElement("button");
    btn.className = "spot-btn" + (spot.id === save.spot ? " active" : "") + (unlocked ? "" : " locked");
    btn.innerHTML = unlocked
      ? `<b>${spot.key} · ${spot.name}</b><small>${spot.blurb}</small>`
      : `<b>🔒 ${spot.name} — ${spot.unlock} 🪙</b><small>${spot.blurb}</small>`;
    btn.onclick = () => { Snd.ensureAudio(); Snd.uiClick(); chooseSpot(spot); };
    els.spots.appendChild(btn);
  }
}

function renderBaits() {
  const list = $("bait-list");
  list.innerHTML = "";
  for (const bait of BAITS) {
    const owned = save.ownedBaits.includes(bait.id);
    const btn = document.createElement("button");
    btn.className = "bait-btn" + (bait.id === save.bait ? " active" : "") + (owned ? "" : " locked");
    btn.textContent = owned ? bait.name : `${bait.name} ${bait.cost}🪙`;
    btn.title = bait.blurb;
    btn.onclick = () => { Snd.ensureAudio(); Snd.uiClick(); chooseBait(bait); };
    list.appendChild(btn);
  }
}

function chooseSpot(spot) {
  if (game.phase === "fight" || game.phase === "bite") return;
  if (!save.unlockedSpots.includes(spot.id)) {
    if (save.coins >= spot.unlock) {
      save.coins -= spot.unlock;
      save.unlockedSpots.push(spot.id);
      toast(`🔓 ${spot.name} unlocked — the mist parts.`);
      Snd.coinSound();
    } else {
      toast(`🔒 ${spot.name} needs ${spot.unlock} 🪙 — sell more fish first.`);
      return;
    }
  }
  save.spot = spot.id;
  resetCast();
  persist(); renderSpots(); renderHud();
  say(`<b>${spot.name}</b> — aim with the mouse, hold to cast.`);
}

function chooseBait(bait) {
  if (!save.ownedBaits.includes(bait.id)) {
    if (save.coins >= bait.cost) {
      save.coins -= bait.cost;
      save.ownedBaits.push(bait.id);
      toast(`🪱 ${bait.name} bought. ${bait.blurb}`);
      Snd.coinSound();
    } else {
      toast(`🪱 ${bait.name} costs ${bait.cost} 🪙.`);
      return;
    }
  }
  save.bait = bait.id;
  persist(); renderBaits(); renderHud();
}

function cycleBait() {
  const owned = BAITS.filter((b) => save.ownedBaits.includes(b.id));
  const i = owned.findIndex((b) => b.id === save.bait);
  chooseBait(owned[(i + 1) % owned.length]);
}

// ---------- casting & the bite ----------
function resetCast() {
  game.phase = "aim";
  game.bobber = null;
  game.hooked = null;
  game.fight = null;
  game.charge = 0;
  els.catchCard.classList.add("hidden");
  renderPrompt();
}

function aimPoint() {
  // The cast lands where the mouse points, kept on open water.
  return {
    x: clamp(game.mouse.x, 420, 1235),
    y: clamp(game.mouse.y, SURFACE + 46, H - 70),
  };
}

function startCharge() {
  if (game.screen !== "play" || game.panel) return;
  if (game.phase === "aim") {
    game.phase = "charging";
    game.charge = 0;
    game.chargeDir = 1;
  }
}

function releaseCast() {
  if (game.phase !== "charging") return;
  const target = aimPoint();
  const power = 0.35 + game.charge * 0.85;
  const from = game.castFrom;
  const flight = 0.55 + game.charge * 0.5;
  game.target = target;
  game.bobber = {
    x: from.x, y: from.y,
    vx: (target.x - from.x) / flight,
    vy: (target.y - from.y) / flight - 0.5 * 620 * flight,
    landed: false, sink: 0, t: 0,
  };
  game.phase = "flying";
  Snd.castWhoosh(power);
  renderPrompt();
}

function landBobber() {
  const b = game.bobber;
  b.landed = true;
  b.x = game.target.x;
  b.y = SURFACE + 4;
  game.phase = "waiting";
  game.nibbles = 0;
  // Deeper, better bait and the right spot all shorten the wait.
  const spot = currentSpot();
  const depthT = clamp((game.target.y - SURFACE) / (H - SURFACE), 0, 1);
  const inBand = depthT >= spot.depth[0] - 0.08 && depthT <= spot.depth[1] + 0.08;
  const base = inBand ? 2.2 : 4.6;
  game.waitTimer = base + rand() * 3.4 / currentBait().pull;
  game.deepCast = depthT;
  addRipple(b.x, SURFACE + 6, true);
  addParticles(b.x, SURFACE + 2, 16, "#cfeef5", 110);
  Snd.plop(game.charge > 0.7);
  // Curious shadows drift toward the splash.
  for (const s of fishShadows) if (rand() < 0.55) s.curious = 1;
  say(inBand ? "The bobber settles. <b>Watch the bell…</b>" : "Shallow water here — fish may take their time. <b>Watch the bell…</b>");
}

function startBite() {
  game.phase = "bite";
  game.biteTimer = 0.95; // strike window
  const species = rollSpecies(save.spot, currentBait(), rand);
  const kg = rollWeight(species, rand);
  game.hooked = {
    species, kg,
    value: Math.max(2, Math.ceil(kg * species.value)),
    perfect: false,
  };
  game.bellPulse = 1;
  if (game.bobber) {
    addRipple(game.bobber.x, SURFACE + 6, true);
    addParticles(game.bobber.x, SURFACE, 22, "#ffe9bb", 150);
  }
  Snd.biteAlarm();
  renderPrompt();
}

function strike() {
  if (game.phase !== "bite") return;
  const left = game.biteTimer;
  game.hooked.perfect = left > 0.62;
  const power = tacklePower();
  game.fight = {
    distance: 1, // 1 = far, 0 = at the dock
    tension: 0.42,
    stamina: game.hooked.species.stamina * (0.75 + game.hooked.kg / 9),
    staminaMax: game.hooked.species.stamina * (0.75 + game.hooked.kg / 9),
    mood: "run", // run | rest | surge
    moodT: 0.8 + rand() * 0.9,
    fishX: game.bobber ? game.bobber.x : 900,
    fishY: clamp(game.target ? game.target.y : 520, SURFACE + 70, H - 80),
    fishVx: -60,
    danger: 0, // time spent in the red
    slack: 0, // time spent with a slack line
    reeling: false,
    jumpT: 0,
    perfect: game.hooked.perfect,
    rod: power.rod, reel: power.reel, line: power.line,
  };
  game.phase = "fight";
  game.shake = game.hooked.perfect ? 5 : 3;
  Snd.hookSet(game.hooked.perfect);
  Snd.splash(0.6 + game.hooked.species.rarity * 0.3);
  say(game.hooked.perfect
    ? "✨ <b>Perfect strike!</b> Hold to reel — ease off when it runs!"
    : "🎣 <b>Hooked!</b> Hold to reel — ease off when it runs!", 3.2);
}

function missBite() {
  game.phase = "aim";
  game.bobber = null;
  game.hooked = null;
  Snd.escapeSlip();
  say("…gone. The bell stops. <b>Cast again.</b>");
  renderPrompt();
}

// ---------- the fight ----------
function updateFight(dt) {
  const f = game.fight;
  const sp = game.hooked.species;
  const pull = sp.fight * (0.7 + game.hooked.kg / 10);

  f.moodT -= dt;
  if (f.moodT <= 0) {
    const tired = f.stamina / f.staminaMax < 0.35;
    if (f.mood === "rest") {
      f.mood = rand() < (tired ? 0.18 : 0.42) ? "surge" : "run";
      f.moodT = 0.9 + rand() * 1.1;
      if (f.mood === "surge") { Snd.splash(0.8); game.shake = Math.max(game.shake, 4); }
    } else {
      f.mood = "rest";
      f.moodT = (tired ? 1.5 : 0.9) + rand() * 1.1;
    }
  }

  const fishPull = f.mood === "surge" ? pull * 1.75 : f.mood === "run" ? pull : pull * 0.22;
  if (f.reeling) {
    f.tension += dt * (0.2 + fishPull * 0.19) / f.rod;
    const gain = dt * 0.1 * f.reel * (f.mood === "rest" ? 1.9 : f.mood === "surge" ? 0.25 : 0.8);
    f.distance -= gain;
    f.stamina -= dt * (f.mood === "rest" ? 0.34 : 0.16);
    game.reelClickT -= dt;
    if (game.reelClickT <= 0) { game.reelClickT = 0.09; Snd.reelClick(clamp(f.tension, 0, 1)); }
  } else {
    f.tension -= dt * 0.55;
    f.distance += dt * 0.028 * fishPull; // it takes line back
    f.stamina += dt * 0.05; // and catches its breath
  }
  f.tension += dt * fishPull * 0.1;
  f.tension = clamp(f.tension, 0, 1.18);
  f.distance = clamp(f.distance, 0, 1.12);
  f.stamina = clamp(f.stamina, 0, f.staminaMax);

  // Fish position follows distance: far right when fresh, to the dock when beaten.
  const targetX = lerp(392, 1150, clamp(f.distance, 0, 1));
  f.fishVx += ((targetX - f.fishX) * 2.2 - f.fishVx) * dt * 2.4;
  f.fishX += f.fishVx * dt;
  const depthBase = lerp(SURFACE + 96, H - 96, clamp((game.deepCast || 0.5), 0, 1));
  f.fishY += ((depthBase + Math.sin(game.time * 2.1) * 26) - f.fishY) * dt * 1.6;
  if (f.mood === "surge" && rand() < dt * 1.4) f.jumpT = 0.55;
  if (f.jumpT > 0) f.jumpT -= dt;
  if (rand() < dt * 6) addRipple(f.fishX, SURFACE + 5, false);
  if (f.mood !== "rest" && rand() < dt * 10) {
    addParticles(f.fishX, Math.min(f.fishY, SURFACE + 30), 2, "#dff4f7", 70, 200, 0.5);
  }

  // Danger and slack are the two ways to lose.
  if (f.tension > 0.94) {
    f.danger += dt;
    game.shake = Math.max(game.shake, 2.5);
    if (f.danger > 0.9 * f.line) return loseFish("snap");
  } else f.danger = Math.max(0, f.danger - dt * 1.6);
  if (f.tension < 0.07 && f.mood !== "rest") {
    f.slack += dt;
    if (f.slack > 1.5) return loseFish("slip");
  } else f.slack = Math.max(0, f.slack - dt * 1.4);

  if (f.distance <= 0.02 || f.stamina <= 0) return landFish();
  renderPrompt();
}

function loseFish(how) {
  const name = game.hooked.species.name;
  game.phase = "aim";
  game.bobber = null;
  game.fight = null;
  game.hooked = null;
  if (how === "snap") {
    Snd.lineSnap();
    say(`💥 The line <b>snapped</b> — the ${name} keeps the hook as a souvenir.`);
  } else {
    Snd.escapeSlip();
    say(`🌫 Slack line… the ${name} shakes free and is gone.`);
  }
  renderPrompt();
}

function landFish() {
  const { species, kg, value, perfect } = game.hooked;
  const bonus = perfect ? Math.ceil(value * 0.25) : 0;
  const total = value + bonus;
  const isNew = !save.journal[species.id];
  const entry = save.journal[species.id] || { count: 0, bestKg: 0 };
  entry.count += 1;
  entry.bestKg = Math.max(entry.bestKg, kg);
  save.journal[species.id] = entry;
  save.coins += total;
  save.totalCaught += 1;
  save.bestKg = Math.max(save.bestKg, kg);
  game.dayCaught += 1;
  game.dayEarned += total;
  game.dayLog.push({ name: species.name, kg, value: total, rarity: species.rarity, spot: currentSpot().name });
  game.lastCatch = { species, kg, value: total, bonus, isNew };
  game.phase = "caught";
  game.fight = null;
  game.bobber = null;
  addParticles(360, SURFACE + 10, 42, "#ffe9bb", 190);
  addRipple(360, SURFACE + 8, true);
  Snd.splash(0.7 + species.rarity * 0.35);
  Snd.catchChime(species.rarity);
  setTimeout(() => Snd.coinSound(), 420);
  showCatchCard();
  checkQuests();
  persist(); renderHud(); renderSpots(); renderBaits();
  say(`🐟 <b>${species.name}</b> counted! +${total} 🪙 — hold to cast again.`, 3.4);
}

function showCatchCard() {
  const c = game.lastCatch;
  if (!c) return;
  const r = RARITY[c.species.rarity];
  els.catchCard.innerHTML = `
    ${c.isNew ? '<span class="new-tag">✦ NEW IN THE JOURNAL</span>' : ""}
    <h3>${c.species.name}</h3>
    <div class="stars" style="color:${r.color}">${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)} ${r.name}</div>
    <div class="weight">⚖ ${c.kg.toFixed(2)} kg · ${currentSpot().name}</div>
    <div class="worth">🪙 ${c.value} coins${c.bonus ? ` <small>(+${c.bonus} perfect strike)</small>` : ""}</div>
    <p class="note">“${c.species.note}”</p>
    <div class="counted">Catch #${game.dayCaught} today · the day is worth <b>${game.dayEarned} 🪙</b> so far</div>`;
  els.catchCard.classList.remove("hidden");
}

function checkQuests() {
  for (const q of QUESTS) {
    if (save.questsDone.includes(q.id)) continue;
    let done = false;
    if (q.kind === "count") done = game.dayCaught >= q.goal;
    if (q.kind === "weight") done = game.lastCatch && game.lastCatch.kg >= q.goal;
    if (q.kind === "rarity") done = game.lastCatch && game.lastCatch.species.rarity >= q.goal;
    if (q.kind === "earn") done = game.dayEarned >= q.goal;
    if (q.kind === "journal") done = journalCount() >= q.goal;
    if (done) {
      save.questsDone.push(q.id);
      save.coins += q.reward;
      toast(`📜 Quest done: ${q.text} — +${q.reward} 🪙`);
      Snd.questDone();
    }
  }
}

// ---------- panels: log, journal, stall ----------
function openPanel(kind) {
  game.panel = kind;
  els.panel.classList.remove("hidden");
  if (kind === "log") renderLogPanel();
  else renderShopPanel();
}
function closePanel() {
  game.panel = null;
  els.panel.classList.add("hidden");
}

function renderLogPanel() {
  els.panelTitle.textContent = `📖 Catch Log — Day ${save.day}`;
  const rows = game.dayLog.length
    ? game.dayLog.map((r, i) => `
      <div class="log-row"><span><span class="fish-name" style="color:${RARITY[r.rarity].color}">${i + 1}. ${r.name}</span>
      <span class="dim"> · ${r.spot}</span></span><span>${r.kg.toFixed(2)} kg · <b>${r.value} 🪙</b></span></div>`).join("")
    : `<p class="panel-note">Nothing yet today. The bell is waiting under the water…</p>`;
  const journal = SPECIES.map((s) => {
    const j = save.journal[s.id];
    return j
      ? `<div class="journal-cell found"><span class="jn" style="color:${RARITY[s.rarity].color}">${s.name}</span>
         ${RARITY[s.rarity].name} · caught ×${j.count}<br>best ${j.bestKg.toFixed(2)} kg</div>`
      : `<div class="journal-cell"><span class="jn dim">? ? ?</span><span class="dim">${SPOTS.find((x) => x.id === s.spot).name} · ${RARITY[s.rarity].name}</span></div>`;
  }).join("");
  const quests = QUESTS.map((q) => {
    const done = save.questsDone.includes(q.id);
    return `<div class="quest-row ${done ? "done" : ""}"><span>${done ? "✔" : "○"} ${q.text}</span><span>${q.reward} 🪙</span></div>`;
  }).join("");
  els.panelBody.innerHTML = `
    <div class="panel-cols">
      <div>
        <h4>TODAY'S CATCH — COUNTED AT THE STALL</h4>
        ${rows}
        <div class="log-total"><span>${game.dayCaught} fish today</span><span>the day is worth <b>${game.dayEarned} 🪙</b></span></div>
        <h4 style="margin-top:18px">QUESTS</h4>${quests}
      </div>
      <div>
        <h4>THE JOURNAL — ${journalCount()}/${SPECIES.length} SPECIES</h4>
        <div class="journal-grid">${journal}</div>
        <p class="panel-note">Lifetime: ${save.totalCaught} fish landed · heaviest ${save.bestKg.toFixed(2)} kg.
        Rare fish ring the sunken bell — listen for it.</p>
      </div>
    </div>`;
}

function renderShopPanel() {
  els.panelTitle.textContent = `🏪 The Stall — ${save.coins} 🪙 in your purse`;
  const tackleRows = UPGRADES.map((u) => {
    const lvl = save.tackle[u.id];
    const maxed = lvl >= u.levels.length - 1;
    const cost = maxed ? null : u.costs[lvl + 1];
    return `<div class="shop-row">
      <div class="shop-info"><b>${u.icon} ${u.name}: ${u.levels[lvl]}</b>
      <span class="pips">${"●".repeat(lvl + 1)}${"○".repeat(u.levels.length - lvl - 1)}</span>
      <small>${maxed ? "The finest the stall sells." : `Next: ${u.levels[lvl + 1]} — ${u.blurb}`}</small></div>
      <button class="buy-btn" data-upgrade="${u.id}" ${maxed || save.coins < cost ? "disabled" : ""}>
        ${maxed ? "MAX" : `${cost} 🪙`}</button></div>`;
  }).join("");
  const baitRows = BAITS.map((b) => {
    const owned = save.ownedBaits.includes(b.id);
    return `<div class="shop-row">
      <div class="shop-info"><b>🪱 ${b.name}</b><small>${b.blurb}</small></div>
      <button class="buy-btn" data-bait="${b.id}" ${owned || save.coins < b.cost ? "disabled" : ""}>
        ${owned ? "OWNED" : `${b.cost} 🪙`}</button></div>`;
  }).join("");
  const spotRows = SPOTS.map((s) => {
    const owned = save.unlockedSpots.includes(s.id);
    return `<div class="shop-row">
      <div class="shop-info"><b>📍 ${s.name}</b><small>${s.blurb}</small></div>
      <button class="buy-btn" data-spot="${s.id}" ${owned || save.coins < s.unlock ? "disabled" : ""}>
        ${owned ? "OPEN" : `${s.unlock} 🪙`}</button></div>`;
  }).join("");
  els.panelBody.innerHTML = `
    <div class="panel-cols">
      <div><h4>TACKLE — FIGHT HARDER FISH</h4>${tackleRows}
        <p class="panel-note">Today so far: ${game.dayCaught} fish, worth ${game.dayEarned} 🪙.
        Coins land in your purse the moment a fish is counted.</p></div>
      <div><h4>BAITS — CALL RARER FISH</h4>${baitRows}
        <h4 style="margin-top:16px">SPOTS — NEW WATER</h4>${spotRows}</div>
    </div>`;
  els.panelBody.querySelectorAll("[data-upgrade]").forEach((btn) => {
    btn.onclick = () => {
      const u = UPGRADES.find((x) => x.id === btn.dataset.upgrade);
      const lvl = save.tackle[u.id];
      const cost = u.costs[lvl + 1];
      if (save.coins < cost) return;
      save.coins -= cost;
      save.tackle[u.id] += 1;
      Snd.coinSound();
      toast(`${u.icon} ${u.levels[lvl + 1]} — yours.`);
      persist(); renderHud(); renderShopPanel();
    };
  });
  els.panelBody.querySelectorAll("[data-bait]").forEach((btn) => {
    btn.onclick = () => { chooseBait(BAITS.find((b) => b.id === btn.dataset.bait)); renderShopPanel(); };
  });
  els.panelBody.querySelectorAll("[data-spot]").forEach((btn) => {
    btn.onclick = () => { closePanel(); chooseSpot(SPOTS.find((s) => s.id === btn.dataset.spot)); };
  });
}

// ---------- day flow ----------
function startDay() {
  game.screen = "play";
  game.dayT = 0.04;
  game.dayLog = [];
  game.dayEarned = 0;
  game.dayCaught = 0;
  els.title.classList.add("hidden");
  els.dayEnd.classList.add("hidden");
  els.hud.classList.remove("hidden");
  els.spots.classList.remove("hidden");
  els.baitBar.classList.remove("hidden");
  resetCast();
  renderHud(); renderSpots(); renderBaits();
  say(`<b>Day ${save.day}</b> at ${currentSpot().name}. Aim with the mouse — <b>hold Space / click</b> to charge a cast.`, 4);
}

function endDay() {
  game.screen = "dayend";
  game.phase = "aim";
  game.bobber = null;
  game.fight = null;
  els.catchCard.classList.add("hidden");
  closePanel();
  const best = game.dayLog.reduce((a, r) => (r.value > (a?.value || 0) ? r : a), null);
  els.dayEndTitle.textContent = `Day ${save.day} was worth ${game.dayEarned} 🪙`;
  els.dayEndBody.innerHTML = `
    <div class="row"><span>🐟 Fish counted at the stall</span><b>${game.dayCaught}</b></div>
    <div class="row"><span>⚖ Total weight</span><b>${game.dayLog.reduce((a, r) => a + r.kg, 0).toFixed(2)} kg</b></div>
    <div class="row"><span>🏆 Best of the day</span><b>${best ? `${best.name} · ${best.value} 🪙` : "—"}</b></div>
    <div class="row"><span>📖 Journal</span><b>${journalCount()}/${SPECIES.length} species</b></div>
    <div class="row grand"><span>🪙 Purse for tomorrow's tackle</span><b>${save.coins} 🪙</b></div>
    <p class="panel-note">The bell rings once, far below, as the lamps come on.
    ${journalCount() >= SPECIES.length ? "Every page of the journal is full — you are the lake's own legend now." : "Somewhere out there, a page of the journal is still blank."}</p>`;
  els.dayEnd.classList.remove("hidden");
  Snd.bell(0.18, 196);
  persist();
}

function renderPrompt() {
  if (game.screen !== "play" || game.panel) { els.prompt.classList.add("hidden"); return; }
  let html = "";
  let alarm = false;
  if (game.phase === "bite") { html = "🔔 <b>STRIKE!</b> Space / click — NOW!"; alarm = true; }
  else if (game.phase === "fight" && game.fight) {
    const f = game.fight;
    html = f.mood === "surge" ? "🌊 <b>It surges!</b> Ease off — don't snap the line!"
      : f.mood === "rest" ? "💨 <b>It rests…</b> Reel! Reel! Reel!"
      : f.tension > 0.82 ? "⚠ <b>Tension!</b> Ease off a moment!"
      : "🎣 Hold to reel · release to ease · keep the needle green";
  }
  else if (game.messageT > 0) html = game.message;
  else if (game.phase === "aim" || game.phase === "caught") html = "Aim with the mouse · <b>hold</b> Space / click to cast";
  else if (game.phase === "charging") html = "Release to cast — land it on the ripples!";
  else if (game.phase === "waiting") html = "Watch the bobber bell…";
  if (!html) { els.prompt.classList.add("hidden"); return; }
  els.prompt.innerHTML = html;
  els.prompt.classList.toggle("alarm", alarm);
  els.prompt.classList.remove("hidden");
}

// ---------- painting the lake ----------
function skyPalette() {
  // Dawn -> noon -> dusk -> lamp-lit night, driven by the day clock.
  const t = game.screen === "title" ? 0.16 : game.dayT;
  const stops = [
    { t: 0, top: "#2c4a6b", mid: "#e8907c", low: "#ffd9a0", water: "#1d4a56", deep: "#0d2c3a" },
    { t: 0.28, top: "#5fa8c9", mid: "#bfe3e2", low: "#fdf3cf", water: "#1f6a72", deep: "#103c4a" },
    { t: 0.62, top: "#4a86b8", mid: "#a8d4dd", low: "#ffe9bb", water: "#1b5f6e", deep: "#0e3648" },
    { t: 0.86, top: "#3a3f6e", mid: "#c96f5e", low: "#ffb35c", water: "#173f52", deep: "#0a2636" },
    { t: 1, top: "#101c38", mid: "#2c3a5e", low: "#5e4a6e", water: "#102f42", deep: "#071c2a" },
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i].t && t <= stops[i + 1].t) { a = stops[i]; b = stops[i + 1]; break; }
  }
  const mix = (c1, c2, k) => {
    const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const [r1, g1, b1] = p(c1), [r2, g2, b2] = p(c2);
    return `rgb(${Math.round(lerp(r1, r2, k))},${Math.round(lerp(g1, g2, k))},${Math.round(lerp(b1, b2, k))})`;
  };
  const k = clamp((t - a.t) / Math.max(0.001, b.t - a.t), 0, 1);
  return {
    top: mix(a.top, b.top, k), mid: mix(a.mid, b.mid, k), low: mix(a.low, b.low, k),
    water: mix(a.water, b.water, k), deep: mix(a.deep, b.deep, k), t,
  };
}

function drawSky(pal) {
  const g = ctx.createLinearGradient(0, 0, 0, SURFACE);
  g.addColorStop(0, pal.top); g.addColorStop(0.62, pal.mid); g.addColorStop(1, pal.low);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, SURFACE + 2);
  // Stars fade in at the day's edges.
  const starAlpha = clamp(Math.abs(pal.t - 0.5) * 1.6 - 0.35, 0, 0.85);
  if (starAlpha > 0) {
    for (const s of stars) {
      ctx.globalAlpha = starAlpha * (0.55 + 0.45 * Math.sin(game.time * 1.7 + s.tw));
      ctx.fillStyle = "#fffbe8";
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Sun on its arc; moon opposite.
  const sunA = Math.PI * (0.08 + pal.t * 0.84);
  const sunX = W / 2 - Math.cos(sunA) * 520;
  const sunY = SURFACE - Math.sin(sunA) * 235 - 12;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  glow.addColorStop(0, "rgba(255,236,180,0.95)");
  glow.addColorStop(0.25, "rgba(255,196,110,0.45)");
  glow.addColorStop(1, "rgba(255,196,110,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  ctx.fillStyle = "#fff3cf";
  ctx.beginPath(); ctx.arc(sunX, sunY, 27, 0, 6.29); ctx.fill();
  // Far mountains, then the pine shore.
  ctx.fillStyle = "rgba(38,66,88,0.75)";
  ctx.beginPath();
  ctx.moveTo(0, SURFACE);
  const peaks = [[0, 196], [150, 118], [300, 176], [470, 96], [640, 168], [810, 108], [980, 182], [1130, 124], [1280, 190]];
  for (const [x, y] of peaks) ctx.lineTo(x, y);
  ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,244,214,0.8)";
  for (const [x, y] of peaks.slice(1, -1)) {
    if (y > 140) continue;
    ctx.beginPath();
    ctx.moveTo(x - 17, y + 22); ctx.lineTo(x, y); ctx.lineTo(x + 17, y + 22);
    ctx.lineTo(x + 6, y + 15); ctx.lineTo(x, y + 21); ctx.lineTo(x - 7, y + 14);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#17352e";
  ctx.beginPath();
  ctx.moveTo(0, SURFACE);
  for (let x = 0; x <= W; x += 64) ctx.lineTo(x, SURFACE - 34 - Math.sin(x * 0.011 + 2) * 15);
  ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 46; i++) {
    const x = (i * 173) % W + Math.sin(i * 7.3) * 18;
    const base = SURFACE - 30 - Math.sin(x * 0.011 + 2) * 15;
    const hgt = 30 + ((i * 37) % 34);
    drawPine(x, base, hgt, "#122b25");
  }
}

function drawPine(x, base, hgt, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x - 2, base - hgt * 0.22, 4, hgt * 0.22);
  for (let i = 0; i < 3; i++) {
    const wdt = hgt * (0.52 - i * 0.13);
    const y = base - hgt * (0.16 + i * 0.27);
    ctx.beginPath();
    ctx.moveTo(x - wdt / 2, y); ctx.lineTo(x, y - hgt * 0.34); ctx.lineTo(x + wdt / 2, y);
    ctx.closePath(); ctx.fill();
  }
}

function drawWater(pal) {
  const g = ctx.createLinearGradient(0, SURFACE, 0, H);
  g.addColorStop(0, pal.water); g.addColorStop(1, pal.deep);
  ctx.fillStyle = g;
  ctx.fillRect(0, SURFACE, W, H - SURFACE);
  // Sun glitter path.
  const sunA = Math.PI * (0.08 + pal.t * 0.84);
  const sunX = W / 2 - Math.cos(sunA) * 520;
  for (let i = 0; i < 42; i++) {
    const y = SURFACE + 8 + i * 9.5;
    const spread = 26 + i * 4.4;
    const x = sunX + Math.sin(i * 12.9 + game.time * 1.3) * spread * 0.55;
    const len = 14 + ((i * 29) % 44);
    ctx.globalAlpha = 0.34 - i * 0.006;
    ctx.strokeStyle = "#ffe9bb";
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x + len / 2, y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Drifting light rays under the surface.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = "#cfeef5";
  for (let i = 0; i < 5; i++) {
    const x = 420 + i * 190 + Math.sin(game.time * 0.24 + i * 1.7) * 34;
    ctx.beginPath();
    ctx.moveTo(x, SURFACE); ctx.lineTo(x + 64, SURFACE);
    ctx.lineTo(x + 190, H); ctx.lineTo(x + 40, H);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Surface wavelets.
  ctx.strokeStyle = "rgba(230,250,248,0.5)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 26; i++) {
    const x = ((i * 211 + game.time * 17) % (W + 90)) - 45;
    const y = SURFACE + 4 + ((i * 47) % 26);
    const len = 16 + ((i * 31) % 30);
    ctx.globalAlpha = 0.16 + ((i * 13) % 10) / 40;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y - 2.6, x + len, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // The lake bed, weed and the drowned bell itself.
  ctx.fillStyle = "rgba(8,26,32,0.9)";
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, H - 26 - Math.sin(x * 0.008 + 1) * 13);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(64,160,120,0.55)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 34; i++) {
    const x = 380 + ((i * 97) % 880);
    const sway = Math.sin(game.time * 0.9 + i * 1.3) * 9;
    ctx.beginPath();
    ctx.moveTo(x, H - 24);
    ctx.quadraticCurveTo(x + sway, H - 62, x + sway * 1.7, H - 88 - ((i * 23) % 40));
    ctx.stroke();
  }
  drawSunkenBell(1035, H - 96);
}

function drawSunkenBell(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.32);
  const pulse = game.bellPulse;
  if (pulse > 0) {
    ctx.strokeStyle = `rgba(255,217,138,${pulse * 0.55})`;
    ctx.lineWidth = 3;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, (1 - pulse) * 150 + i * 34, 0, 6.29);
      ctx.stroke();
    }
  }
  const g = ctx.createLinearGradient(-44, -58, 44, 34);
  g.addColorStop(0, "#8a7a4a"); g.addColorStop(0.5, "#5e5638"); g.addColorStop(1, "#38331f");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-16, -58);
  ctx.quadraticCurveTo(-40, -30, -42, 18);
  ctx.lineTo(-52, 32); ctx.lineTo(52, 32); ctx.lineTo(42, 18);
  ctx.quadraticCurveTo(40, -30, 16, -58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#2e2a18";
  ctx.fillRect(-52, 30, 104, 8);
  ctx.beginPath(); ctx.arc(0, -64, 11, 0, 6.29); ctx.fill();
  ctx.fillStyle = "rgba(120,200,160,0.35)";
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(-34 + i * 11, 22 - ((i * 17) % 30), 4.5, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

function drawFishShape(x, y, size, hue, shape, flip, alpha, detail = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -1 : 1, 1);
  ctx.globalAlpha = alpha;
  const len = size * (shape === "eel" ? 2.5 : shape === "long" ? 1.9 : shape === "slim" ? 1.65 : 1.35);
  const tall = size * (shape === "round" ? 0.78 : shape === "eel" ? 0.3 : 0.52);
  const wig = Math.sin(game.time * 6 + x * 0.02) * size * 0.06;
  // Tail.
  ctx.fillStyle = detail ? `hsl(${hue} 62% 42%)` : "rgba(10,34,44,0.85)";
  ctx.beginPath();
  ctx.moveTo(-len / 2, 0);
  ctx.lineTo(-len / 2 - size * 0.52, -tall * 0.75 + wig);
  ctx.lineTo(-len / 2 - size * 0.4, 0);
  ctx.lineTo(-len / 2 - size * 0.52, tall * 0.75 + wig);
  ctx.closePath(); ctx.fill();
  // Body.
  const g = ctx.createLinearGradient(0, -tall / 2, 0, tall / 2);
  if (detail) {
    g.addColorStop(0, `hsl(${hue} 72% 62%)`);
    g.addColorStop(0.55, `hsl(${hue} 66% 46%)`);
    g.addColorStop(1, `hsl(${hue} 58% 30%)`);
  } else {
    g.addColorStop(0, "rgba(14,44,56,0.92)");
    g.addColorStop(1, "rgba(8,28,38,0.92)");
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-len / 2, 0);
  ctx.quadraticCurveTo(-len * 0.1, -tall / 2, len * 0.32, -tall * 0.3);
  ctx.quadraticCurveTo(len / 2, -tall * 0.1, len / 2, 0);
  ctx.quadraticCurveTo(len / 2, tall * 0.14, len * 0.3, tall * 0.32);
  ctx.quadraticCurveTo(-len * 0.1, tall / 2, -len / 2, 0);
  ctx.fill();
  // Dorsal fin.
  ctx.fillStyle = detail ? `hsl(${hue} 70% 38%)` : "rgba(10,34,44,0.85)";
  ctx.beginPath();
  ctx.moveTo(-len * 0.16, -tall * 0.36);
  ctx.quadraticCurveTo(len * 0.02, -tall * 0.85, len * 0.2, -tall * 0.3);
  ctx.quadraticCurveTo(0, -tall * 0.22, -len * 0.16, -tall * 0.36);
  ctx.fill();
  if (detail) {
    // Scales, gill, eye, belly shine.
    ctx.strokeStyle = `hsla(${hue} 80% 78% / 0.5)`;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(-len * 0.22 + i * len * 0.13, 0, tall * 0.3, -1.1, 1.1);
      ctx.stroke();
    }
    ctx.strokeStyle = `hsl(${hue} 60% 26%)`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(len * 0.24, 0, tall * 0.34, -1.25, 1.25);
    ctx.stroke();
    ctx.fillStyle = "#fffbe8";
    ctx.beginPath(); ctx.arc(len * 0.38, -tall * 0.14, size * 0.09, 0, 6.29); ctx.fill();
    ctx.fillStyle = "#12242e";
    ctx.beginPath(); ctx.arc(len * 0.395, -tall * 0.14, size * 0.05, 0, 6.29); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.ellipse(len * 0.05, tall * 0.24, len * 0.3, tall * 0.14, 0, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

function drawDockAndFisher() {
  // Reeds at the right shore.
  ctx.strokeStyle = "#1e4a38";
  ctx.lineWidth = 4;
  for (let i = 0; i < 22; i++) {
    const x = 1188 + ((i * 29) % 86);
    const sway = Math.sin(game.time * 1.1 + i) * 5;
    ctx.beginPath();
    ctx.moveTo(x, SURFACE + 16);
    ctx.quadraticCurveTo(x + sway, SURFACE - 52, x + sway * 1.8, SURFACE - 92 - ((i * 19) % 44));
    ctx.stroke();
    if (i % 3 === 0) {
      ctx.fillStyle = "#5e4630";
      ctx.fillRect(x + sway * 1.8 - 3, SURFACE - 104 - ((i * 19) % 44), 6, 22);
    }
  }
  // Dock planks and posts.
  const dockY = SURFACE + 14;
  ctx.fillStyle = "#4a3520";
  for (const px of [46, 150, 252, 336]) ctx.fillRect(px, dockY, 15, 118);
  ctx.fillStyle = "#6e4f2c";
  ctx.fillRect(0, dockY - 13, 372, 15);
  ctx.fillStyle = "#7d5a33";
  for (let x = 4; x < 366; x += 34) ctx.fillRect(x, dockY - 13, 29, 15);
  ctx.strokeStyle = "rgba(40,26,12,0.65)";
  ctx.lineWidth = 1.4;
  for (let x = 4; x < 366; x += 34) { ctx.strokeRect(x, dockY - 13, 29, 15); }
  // Tackle box, bucket, coiled rope.
  ctx.fillStyle = "#8a3b2e";
  ctx.fillRect(96, dockY - 42, 58, 29);
  ctx.fillStyle = "#a34a38";
  ctx.fillRect(96, dockY - 42, 58, 8);
  ctx.fillStyle = "#d9c9a8";
  ctx.fillRect(118, dockY - 36, 14, 7);
  ctx.fillStyle = "#3e5e6e";
  ctx.beginPath();
  ctx.moveTo(196, dockY - 34); ctx.lineTo(232, dockY - 34);
  ctx.lineTo(227, dockY - 13); ctx.lineTo(201, dockY - 13);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#c9b083";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(286, dockY - 16, 21, 6, 0, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(286, dockY - 19, 15, 4.4, 0, 0, 6.29); ctx.stroke();
  // Lantern posts with warm halos (brighter as tackle improves).
  const lampGlow = 0.5 + save.tackle.lantern * 0.22 + clamp(game.dayT - 0.55, 0, 0.45);
  for (const lx of [58, 352]) {
    ctx.fillStyle = "#3a2a18";
    ctx.fillRect(lx - 3, dockY - 118, 6, 105);
    const halo = ctx.createRadialGradient(lx, dockY - 128, 3, lx, dockY - 128, 92);
    halo.addColorStop(0, `rgba(255,217,138,${0.55 * lampGlow})`);
    halo.addColorStop(1, "rgba(255,217,138,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(lx - 96, dockY - 224, 192, 192);
    ctx.fillStyle = "#2c1e10";
    ctx.fillRect(lx - 11, dockY - 146, 22, 30);
    ctx.fillStyle = "#ffd98a";
    const flick = 0.85 + Math.sin(game.time * 11 + lx) * 0.1;
    ctx.globalAlpha = flick;
    ctx.fillRect(lx - 7, dockY - 142, 14, 22);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#2c1e10";
    ctx.beginPath();
    ctx.moveTo(lx - 14, dockY - 146); ctx.lineTo(lx, dockY - 158); ctx.lineTo(lx + 14, dockY - 146);
    ctx.closePath(); ctx.fill();
  }

  // The fisher: a small, determined silhouette with a bending rod.
  const fx = 300;
  const fy = dockY - 13;
  const bob = Math.sin(game.time * 1.6) * 1.6;
  const fighting = game.phase === "fight";
  const lean = fighting ? clamp(game.fight.tension, 0, 1) * 9 : game.phase === "charging" ? -game.charge * 7 : 2;
  ctx.save();
  ctx.translate(fx, fy + bob * 0.4);
  // Legs and boots.
  ctx.strokeStyle = "#22303c";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-3, -44); ctx.lineTo(-9, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5, -44); ctx.lineTo(13, -4); ctx.stroke();
  ctx.fillStyle = "#171f28";
  ctx.fillRect(-17, -7, 17, 7);
  ctx.fillRect(7, -7, 18, 7);
  // Coat.
  const coat = ctx.createLinearGradient(0, -104, 0, -40);
  coat.addColorStop(0, "#b8542e"); coat.addColorStop(1, "#8a3b22");
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-13 + lean * 0.4, -102);
  ctx.quadraticCurveTo(16 + lean, -100, 15, -58);
  ctx.lineTo(17, -40); ctx.lineTo(-14, -40); ctx.lineTo(-15, -72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd98a";
  ctx.fillRect(-14, -52, 31, 5);
  // Head, hat, scarf.
  ctx.fillStyle = "#e8b48c";
  ctx.beginPath(); ctx.arc(2 + lean * 0.7, -114, 13, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#2e4a3e";
  ctx.beginPath(); ctx.ellipse(2 + lean * 0.7, -124, 21, 5.5, -0.06, 0, 6.29); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-9 + lean * 0.7, -124);
  ctx.quadraticCurveTo(2 + lean * 0.7, -142, 13 + lean * 0.7, -124);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#e8c85c";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-6 + lean * 0.6, -102);
  ctx.quadraticCurveTo(-22, -92 + Math.sin(game.time * 2.2) * 3, -30, -78 + Math.sin(game.time * 2.2 + 1) * 4);
  ctx.stroke();
  // Arms to the rod grip.
  const grip = { x: 30 + lean, y: -82 };
  ctx.strokeStyle = "#9c4526";
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(8 + lean * 0.5, -94); ctx.quadraticCurveTo(22 + lean, -92, grip.x, grip.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6 + lean * 0.5, -84); ctx.quadraticCurveTo(20 + lean, -76, grip.x - 6, grip.y + 7); ctx.stroke();
  ctx.fillStyle = "#e8b48c";
  ctx.beginPath(); ctx.arc(grip.x, grip.y, 5.5, 0, 6.29); ctx.fill();
  ctx.restore();

  // Rod: bends with charge and with fight tension. Tip is the line's anchor.
  const tension = fighting ? clamp(game.fight.tension, 0, 1.1) : game.phase === "charging" ? game.charge * 0.5 : 0.08;
  const rodBase = { x: fx + 30 + lean, y: fy - 82 + bob * 0.4 };
  const rodTip = {
    x: rodBase.x + 118 - tension * 44,
    y: rodBase.y - 74 + tension * 62,
  };
  game.castFrom = rodTip;
  ctx.strokeStyle = "#5e4630";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(rodBase.x - 16, rodBase.y + 11);
  ctx.quadraticCurveTo(rodBase.x + 62, rodBase.y - 58 + tension * 30, rodTip.x, rodTip.y);
  ctx.stroke();
  ctx.strokeStyle = "#8a6a42";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rodBase.x, rodBase.y);
  ctx.quadraticCurveTo(rodBase.x + 62, rodBase.y - 58 + tension * 30, rodTip.x, rodTip.y);
  ctx.stroke();
  // Reel.
  ctx.fillStyle = "#c9a24a";
  ctx.beginPath(); ctx.arc(rodBase.x + 4, rodBase.y + 8, 8, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#7a5e22";
  ctx.beginPath(); ctx.arc(rodBase.x + 4, rodBase.y + 8, 3.4, 0, 6.29); ctx.fill();
  return rodTip;
}

function drawLineAndBobber(rodTip) {
  const b = game.bobber;
  ctx.lineCap = "round";
  if (game.phase === "aim" || game.phase === "charging" || game.phase === "caught") {
    // Aim marker and predicted arc.
    if (game.screen === "play" && !game.panel) {
      const target = aimPoint();
      const pulse = 1 + Math.sin(game.time * 4) * 0.12;
      ctx.strokeStyle = "rgba(255,233,187,0.9)";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(target.x, SURFACE + 7, 30 * pulse, 8 * pulse, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(target.x, SURFACE + 7, 15 * pulse, 4.4 * pulse, 0, 0, 6.29); ctx.stroke();
      ctx.setLineDash([3, 7]);
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.beginPath();
      ctx.moveTo(rodTip.x, rodTip.y);
      ctx.quadraticCurveTo((rodTip.x + target.x) / 2, Math.min(rodTip.y, SURFACE) - 120 - game.charge * 70, target.x, SURFACE + 6);
      ctx.stroke();
      ctx.setLineDash([]);
      // Depth marker: where the bait will hang.
      ctx.strokeStyle = "rgba(255,233,187,0.35)";
      ctx.beginPath(); ctx.moveTo(target.x, SURFACE + 8); ctx.lineTo(target.x, target.y); ctx.stroke();
      ctx.fillStyle = "#ffd98a";
      ctx.beginPath(); ctx.arc(target.x, target.y, 4, 0, 6.29); ctx.fill();
    }
    if (game.phase === "charging") drawChargeBar(rodTip);
    return;
  }
  if (!b && game.phase !== "fight") return;

  let end;
  if (game.phase === "fight" && game.fight) {
    const f = game.fight;
    const jump = f.jumpT > 0 ? Math.sin((0.55 - f.jumpT) / 0.55 * Math.PI) * 92 : 0;
    end = { x: f.fishX + f.fishVx * 0.04, y: f.fishY - jump };
    if (jump > 24) {
      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(-0.7 + (0.55 - f.jumpT) * 1.6);
      drawFishShape(0, 0, 46 + game.hooked.species.rarity * 8, game.hooked.species.hue, game.hooked.species.shape, false, 1, true);
      ctx.restore();
    } else {
      drawFishShape(end.x, end.y, 48 + game.hooked.species.rarity * 9, game.hooked.species.hue, game.hooked.species.shape, f.fishVx > 30, 1, true);
    }
    // Hook glint at the mouth.
    ctx.fillStyle = "#fff3cf";
    ctx.beginPath(); ctx.arc(end.x + 34, end.y - 4, 3, 0, 6.29); ctx.fill();
  } else {
    end = { x: b.x, y: b.y };
  }

  // The line: taut and singing in a fight, slack and curved while waiting.
  const taut = game.phase === "fight" ? clamp(game.fight.tension, 0, 1) : 0.15;
  const sag = lerp(64, 4, taut);
  const vib = game.phase === "fight" && game.fight.tension > 0.8 ? Math.sin(game.time * 46) * 2.2 : 0;
  ctx.strokeStyle = game.phase === "fight" && game.fight.tension > 0.9 ? "rgba(255,140,90,0.95)" : "rgba(245,250,246,0.92)";
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(rodTip.x, rodTip.y);
  ctx.quadraticCurveTo((rodTip.x + end.x) / 2 + vib, (rodTip.y + end.y) / 2 + sag, end.x, end.y);
  ctx.stroke();

  if (game.phase === "flying" || game.phase === "waiting" || game.phase === "bite") {
    drawBobber(b.x, b.y, game.phase === "bite");
    if (b.landed) {
      // Bait hanging below the bobber.
      const baitY = game.target ? game.target.y : b.y + 90;
      ctx.strokeStyle = "rgba(245,250,246,0.55)";
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(b.x, b.y + 8); ctx.lineTo(b.x + Math.sin(game.time * 1.8) * 5, baitY); ctx.stroke();
      ctx.fillStyle = "#ffd98a";
      ctx.beginPath(); ctx.arc(b.x + Math.sin(game.time * 1.8) * 5, baitY, 4.4, 0, 6.29); ctx.fill();
      if (currentBait().id === "ember" || currentBait().id === "bellmote") {
        const glow = ctx.createRadialGradient(b.x, baitY, 2, b.x, baitY, 42);
        glow.addColorStop(0, "rgba(255,190,90,0.55)");
        glow.addColorStop(1, "rgba(255,190,90,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(b.x - 44, baitY - 44, 88, 88);
      }
    }
  }
  if (game.phase === "bite" && b) {
    ctx.font = "bold 54px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd166";
    ctx.strokeStyle = "rgba(60,30,4,0.9)";
    ctx.lineWidth = 7;
    const yy = SURFACE - 58 + Math.sin(game.time * 16) * 5;
    ctx.strokeText("!", b.x, yy);
    ctx.fillText("!", b.x, yy);
  }
}

function drawBobber(x, y, biting) {
  const dip = biting ? 9 : Math.sin(game.time * 2.6 + x * 0.01) * 2.4;
  ctx.save();
  ctx.translate(x, y + dip);
  ctx.rotate(Math.sin(game.time * 2.1) * 0.14 + (biting ? 0.4 : 0));
  ctx.fillStyle = "#e8e2d2";
  ctx.beginPath(); ctx.arc(0, 0, 10, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#c93b2e";
  ctx.beginPath(); ctx.arc(0, 0, 10, Math.PI, 6.29); ctx.fill();
  ctx.fillStyle = "#f4ecd8";
  ctx.fillRect(-10, -1.6, 20, 3.2);
  // The little bell on top — the game's namesake in miniature.
  ctx.strokeStyle = "#8a6a2a";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, -16); ctx.stroke();
  const bellG = ctx.createLinearGradient(-6, -26, 6, -14);
  bellG.addColorStop(0, "#ffe3a1"); bellG.addColorStop(1, "#c9973a");
  ctx.fillStyle = bellG;
  ctx.beginPath();
  ctx.moveTo(-6, -15);
  ctx.quadraticCurveTo(-5, -25, 0, -26);
  ctx.quadraticCurveTo(5, -25, 6, -15);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(-7, -16, 14, 2.6);
  ctx.restore();
  if (biting) {
    ctx.strokeStyle = "rgba(255,209,102,0.85)";
    ctx.lineWidth = 2.6;
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(x, SURFACE + 7, 20 + i * 17 + Math.sin(game.time * 10) * 3, 6 + i * 4.4, 0, 0, 6.29);
      ctx.stroke();
    }
  }
}

function drawChargeBar(rodTip) {
  const x = rodTip.x + 26;
  const y = rodTip.y - 66;
  ctx.fillStyle = "rgba(8,22,30,0.78)";
  roundRect(x, y, 190, 26, 13);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,217,138,0.6)";
  ctx.lineWidth = 1.6;
  roundRect(x, y, 190, 26, 13);
  ctx.stroke();
  const g = ctx.createLinearGradient(x, y, x + 190, y);
  g.addColorStop(0, "#7fe0b2"); g.addColorStop(0.65, "#ffd98a"); g.addColorStop(1, "#ff8a5c");
  ctx.fillStyle = g;
  roundRect(x + 3, y + 3, 184 * game.charge, 20, 10);
  ctx.fill();
  ctx.fillStyle = "#fff3d6";
  ctx.font = "bold 14px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("CAST POWER", x + 95, y - 8);
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFightHud() {
  if (game.phase !== "fight" || !game.fight) return;
  const f = game.fight;
  const sp = game.hooked.species;
  const x = W / 2 - 270;
  const y = 64;
  ctx.fillStyle = "rgba(8,22,30,0.8)";
  roundRect(x, y, 540, 122, 18);
  ctx.fill();
  ctx.strokeStyle = RARITY[sp.rarity].color;
  ctx.lineWidth = 1.8;
  roundRect(x, y, 540, 122, 18);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#fdf6df";
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText(`${sp.name} · ${game.hooked.kg.toFixed(2)} kg`, W / 2, y + 32);
  // Tension bar with the green zone.
  const bx = x + 34, bw = 472, by = y + 48;
  ctx.fillStyle = "#23343e";
  roundRect(bx, by, bw, 20, 10); ctx.fill();
  ctx.fillStyle = "rgba(127,224,178,0.75)";
  ctx.fillRect(bx + bw * 0.3, by + 2, bw * 0.42, 16);
  ctx.fillStyle = "rgba(255,209,102,0.8)";
  ctx.fillRect(bx + bw * 0.72, by + 2, bw * 0.18, 16);
  ctx.fillStyle = "rgba(255,107,80,0.9)";
  ctx.fillRect(bx + bw * 0.9, by + 2, bw * 0.1, 16);
  const needle = bx + bw * clamp(f.tension, 0, 1);
  ctx.fillStyle = "#fffbe8";
  ctx.beginPath();
  ctx.moveTo(needle, by - 6); ctx.lineTo(needle - 8, by - 17); ctx.lineTo(needle + 8, by - 17);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(needle - 2, by - 4, 4, 28);
  ctx.font = "italic 14.5px Georgia, serif";
  ctx.fillStyle = "#dfeee2";
  const moodText = f.mood === "surge" ? "🌊 surging — ease off!" : f.mood === "rest" ? "💨 resting — reel now!" : "running…";
  ctx.fillText(`line tension · ${moodText}`, W / 2, by + 42);
  // Distance-to-dock and stamina pips.
  ctx.textAlign = "left";
  ctx.font = "14px Georgia, serif";
  ctx.fillStyle = "#a8e6c3";
  ctx.fillText(`to the dock ${"▰".repeat(Math.round((1 - clamp(f.distance, 0, 1)) * 10))}${"▱".repeat(Math.round(clamp(f.distance, 0, 1) * 10))}`, bx, y + 112);
  ctx.textAlign = "right";
  ctx.fillStyle = "#ffd98a";
  const stam = clamp(f.stamina / f.staminaMax, 0, 1);
  ctx.fillText(`fish stamina ${"▰".repeat(Math.round(stam * 10))}${"▱".repeat(10 - Math.round(stam * 10))}`, bx + bw, y + 112);
  ctx.textAlign = "center";
}

function drawMist(pal) {
  const thin = 1 - save.tackle.lantern * 0.16;
  for (const band of mistBands) {
    const drift = (game.time * band.speed + band.off) % (W + 520) - 260;
    ctx.globalAlpha = band.alpha * thin * (0.7 + pal.t * 0.7);
    ctx.fillStyle = "#eef6f2";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(drift + i * 330, band.y + Math.sin(game.time * 0.3 + i) * 5, 230, 17, 0, 0, 6.29);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawEffects(dt) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.r += dt * 56;
    r.alpha -= dt * 0.85;
    if (r.alpha <= 0 || r.r > r.max) { ripples.splice(i, 1); continue; }
    ctx.strokeStyle = `rgba(225,248,246,${r.alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.26, 0, 0, 6.29);
    ctx.stroke();
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Rising bubbles from the deep.
  ctx.strokeStyle = "rgba(210,240,245,0.5)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    const x = 430 + ((i * 167) % 800) + Math.sin(game.time * 1.4 + i * 2.2) * 7;
    const y = H - 40 - ((game.time * (16 + (i % 5) * 5) + i * 61) % (H - SURFACE - 90));
    ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, 6.29); ctx.stroke();
  }
}

function drawShadows(dt) {
  const bait = currentBait();
  for (const s of fishShadows) {
    const bob = game.bobber;
    const attracted = (game.phase === "waiting" || game.phase === "bite") && bob && bob.landed;
    if (attracted && s.curious > 0) {
      const tx = bob.x + Math.sin(game.time * 0.9 + s.wob) * 66;
      const ty = (game.target ? game.target.y : SURFACE + 130) + Math.cos(game.time * 1.1 + s.wob) * 30;
      s.vx += clamp(tx - s.x, -1, 1) * dt * 46 * bait.pull;
      s.y += clamp(ty - s.y, -1, 1) * dt * 30;
      s.vx = clamp(s.vx, -74, 74);
    } else {
      s.y += Math.sin(game.time * 0.8 + s.wob) * dt * 7;
    }
    s.x += s.vx * dt;
    if (s.x < 350) { s.x = 350; s.vx = Math.abs(s.vx); }
    if (s.x > 1252) { s.x = 1252; s.vx = -Math.abs(s.vx); }
    if (rand() < dt * 0.05) s.vx *= -1;
    const near = bob && bob.landed ? clamp(1 - Math.abs(s.x - bob.x) / 340, 0, 1) : 0;
    const alpha = 0.34 + near * 0.5 + save.tackle.lantern * 0.05;
    drawFishShape(s.x, s.y, s.size, s.species.hue, s.species.shape, s.vx < 0, clamp(alpha, 0, 0.95), near > 0.72);
    if (rand() < dt * 0.4) addRipple(s.x, SURFACE + 5, false);
  }
}

// ---------- update & main loop ----------
function update(dt) {
  game.time += dt;
  if (game.messageT > 0) {
    game.messageT -= dt;
    if (game.messageT <= 0) renderPrompt();
  }
  game.bellPulse = Math.max(0, game.bellPulse - dt * 0.55);
  game.shake = Math.max(0, game.shake - dt * 16);
  Snd.ambientTick(dt);

  if (game.screen === "play" && !game.panel) {
    game.dayT += dt / DAY_SECONDS;
    if (game.dayT >= 1) { game.dayT = 1; endDay(); }
    if (Math.floor(game.time * 2) !== Math.floor((game.time - dt) * 2)) renderHud();
  }

  if (game.phase === "charging") {
    game.charge += game.chargeDir * dt * 0.85;
    if (game.charge >= 1) { game.charge = 1; game.chargeDir = -1; }
    if (game.charge <= 0) { game.charge = 0; game.chargeDir = 1; }
  } else if (game.phase === "flying" && game.bobber) {
    const b = game.bobber;
    b.t += dt;
    b.vy += 620 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y >= SURFACE + 4 && b.vy > 0) landBobber();
  } else if (game.phase === "waiting") {
    game.waitTimer -= dt;
    // Nibbles telegraph the real bite.
    if (game.waitTimer < 1.5 && game.nibbles < 2 && rand() < dt * 2.2) {
      game.nibbles += 1;
      if (game.bobber) addRipple(game.bobber.x, SURFACE + 6, false);
      Snd.nibble();
      say("…a nibble. <b>Wait for the bell.</b>", 1.4);
    }
    if (game.waitTimer <= 0) startBite();
  } else if (game.phase === "bite") {
    game.biteTimer -= dt;
    if (game.biteTimer <= 0) missBite();
  } else if (game.phase === "fight") {
    updateFight(dt);
  }
}

function frame(now) {
  const dt = clamp((now - (frame.last || now)) / 1000, 0, 0.05);
  frame.last = now;
  update(dt);
  const pal = skyPalette();
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((rand() - 0.5) * game.shake, (rand() - 0.5) * game.shake);
  }
  drawSky(pal);
  drawWater(pal);
  drawShadows(dt);
  const rodTip = drawDockAndFisher();
  drawLineAndBobber(rodTip);
  drawMist(pal);
  drawEffects(dt);
  drawFightHud();
  ctx.restore();
  requestAnimationFrame(frame);
}

// ---------- input: keyboard and mouse do the same things ----------
function pressAction() {
  Snd.ensureAudio();
  if (game.screen !== "play" || game.panel) return;
  if (game.phase === "bite") strike();
  else if (game.phase === "fight" && game.fight) game.fight.reeling = true;
  else if (game.phase === "aim" || game.phase === "caught") {
    els.catchCard.classList.add("hidden");
    startCharge();
  }
}
function releaseAction() {
  if (game.phase === "charging") releaseCast();
  if (game.phase === "fight" && game.fight) game.fight.reeling = false;
}

canvas.addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  game.mouse.x = (e.clientX - r.left) / r.width * W;
  game.mouse.y = (e.clientY - r.top) / r.height * H;
});
canvas.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  pressAction();
});
window.addEventListener("pointerup", releaseAction);

window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === " " || k === "enter") {
    e.preventDefault();
    if (game.screen === "title") { Snd.ensureAudio(); startDay(); return; }
    if (game.screen === "dayend") { nextDay(); return; }
    pressAction();
  } else if (k === "1" || k === "2" || k === "3") {
    Snd.ensureAudio();
    chooseSpot(SPOTS[Number(k) - 1]);
  } else if (k === "b") { Snd.ensureAudio(); cycleBait(); }
  else if (k === "l") { Snd.ensureAudio(); game.panel === "log" ? closePanel() : openPanel("log"); renderPrompt(); }
  else if (k === "s") { Snd.ensureAudio(); game.panel === "shop" ? closePanel() : openPanel("shop"); renderPrompt(); }
  else if (k === "m") toggleSound();
  else if (k === "escape") { closePanel(); renderPrompt(); }
});
window.addEventListener("keyup", (e) => {
  if (e.key === " ") releaseAction();
});

function toggleSound() {
  Snd.ensureAudio();
  const muted = Snd.setMuted(!Snd.isMuted());
  $("btn-sound").textContent = muted ? "🔇" : "🔊";
  toast(muted ? "🔇 The lake goes quiet." : "🔊 Water, birds, and a far-off bell.");
}

function nextDay() {
  save.day += 1;
  persist();
  startDay();
}

$("btn-start").onclick = () => { Snd.ensureAudio(); Snd.bell(0.12, 262); startDay(); };
$("btn-next-day").onclick = () => { Snd.ensureAudio(); nextDay(); };
$("btn-log").onclick = () => { Snd.ensureAudio(); Snd.uiClick(); openPanel("log"); renderPrompt(); };
$("btn-shop").onclick = () => { Snd.ensureAudio(); Snd.uiClick(); openPanel("shop"); renderPrompt(); };
$("btn-sound").onclick = toggleSound;
$("panel-close").onclick = () => { closePanel(); renderPrompt(); };

// ---------- staged screenshots (?shot=title|fight|catch|stall) ----------
// Real renders of this same code with a seeded lake: each shot sets up the
// exact state a player would reach, so the screenshots show the true game.
function stageShot() {
  if (!SHOT) return;
  save = freshSave();
  save.coins = 342;
  save.day = 3;
  save.unlockedSpots = ["dock", "reeds", "bell"];
  save.ownedBaits = ["crumb", "moth", "ember"];
  save.bait = "ember";
  save.spot = "bell";
  save.tackle = { rod: 2, reel: 2, line: 1, lantern: 2 };
  save.totalCaught = 23;
  save.bestKg = 7.84;
  for (const id of ["duskminnow", "lampperch", "buttoncarp", "teakettle", "reedshiner", "murmurbream", "sighingpike", "bellbass", "choirfish", "grandmother"]) {
    save.journal[id] = { count: 2, bestKg: 1.4 };
  }
  if (SHOT === "title") {
    game.screen = "title";
    game.dayT = 0.16;
    game.phase = "waiting";
    game.target = { x: 905, y: 545 };
    game.bobber = { x: 905, y: SURFACE + 4, vx: 0, vy: 0, landed: true, sink: 0, t: 0 };
    return;
  }
  startDay();
  game.dayT = SHOT === "stall" ? 0.72 : 0.34;
  game.dayCaught = 6;
  game.dayEarned = 214;
  game.dayLog = [
    { name: "Lamp Perch", kg: 1.12, value: 11, rarity: 0, spot: "Lantern Dock" },
    { name: "Teakettle Trout", kg: 1.86, value: 30, rarity: 1, spot: "Lantern Dock" },
    { name: "Sighing Pike", kg: 3.24, value: 65, rarity: 1, spot: "Whisper Reeds" },
    { name: "Bell Bass", kg: 2.71, value: 60, rarity: 0, spot: "The Sunken Bell" },
    { name: "Choir Fish", kg: 1.33, value: 48, rarity: 1, spot: "The Sunken Bell" },
  ];
  game.dayCaught = game.dayLog.length;
  game.dayEarned = game.dayLog.reduce((a, r) => a + r.value, 0);
  renderHud();
  if (SHOT === "fight") {
    const species = SPECIES.find((s) => s.id === "bellringer");
    game.hooked = { species, kg: 6.42, value: 354, perfect: true };
    game.deepCast = 0.78;
    game.target = { x: 880, y: 560 };
    game.bobber = { x: 880, y: SURFACE + 4, vx: 0, vy: 0, landed: true, sink: 0, t: 0 };
    game.fight = {
      distance: 0.46, tension: 0.58, stamina: 1.7, staminaMax: 2.8,
      mood: "run", moodT: 99, fishX: 842, fishY: 548, fishVx: -40,
      danger: 0, slack: 0, reeling: true, jumpT: 0.34, perfect: true,
      rod: 1.44, reel: 1.56, line: 1.3,
    };
    game.phase = "fight";
    game.bellPulse = 0.72;
    say("🎣 <b>The Bellringer is on!</b> Hold to reel — ease off when it surges!", 99);
  } else if (SHOT === "catch") {
    const species = SPECIES.find((s) => s.id === "drownedking");
    game.lastCatch = { species, kg: 7.84, value: 471, bonus: 94, isNew: true };
    game.dayLog.push({ name: species.name, kg: 7.84, value: 471, rarity: 2, spot: "The Sunken Bell" });
    game.dayCaught = game.dayLog.length;
    game.dayEarned = game.dayLog.reduce((a, r) => a + r.value, 0);
    game.phase = "caught";
    game.target = { x: 760, y: 520 };
    game.bobber = null;
    showCatchCard();
    renderHud();
    say("🐟 <b>Drowned King</b> counted! +471 🪙 — the day is worth <b>685 🪙</b>.", 99);
  } else if (SHOT === "stall") {
    game.phase = "aim";
    game.mouse = { x: 830, y: 500 };
    openPanel("log");
  }
  renderPrompt();
}

stageShot();
renderHud();
requestAnimationFrame(frame);
