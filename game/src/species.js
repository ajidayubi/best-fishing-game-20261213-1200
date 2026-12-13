// Mistmarrow Lake — the fish, the spots and the tackle.
// Every name here is invented for this lake: no real-world species, no borrowed
// game. A fish is a small bundle of numbers the fight and the shop both read:
// how deep it cruises, how hard it pulls, how long it runs, what it is worth.

export const SPOTS = [
  {
    id: "dock",
    name: "Lantern Dock",
    key: "1",
    blurb: "Warm shallows under the lamps. Gentle fish, quick bites.",
    depth: [0.18, 0.52],
    unlock: 0,
    tint: "#ffd98a",
  },
  {
    id: "reeds",
    name: "Whisper Reeds",
    key: "2",
    blurb: "Reed beds where the mist sits thick. Trickier, richer fish.",
    depth: [0.38, 0.74],
    unlock: 60,
    tint: "#9fe8c0",
  },
  {
    id: "bell",
    name: "The Sunken Bell",
    key: "3",
    blurb: "Deep cold water over the drowned bell. Legends cruise here.",
    depth: [0.62, 0.96],
    unlock: 220,
    tint: "#a8c8ff",
  },
];

export const BAITS = [
  { id: "crumb", name: "Dock Crumb", cost: 0, pull: 1.0, rare: 0.0, blurb: "Free, and the small fry know it." },
  { id: "moth", name: "Pale Moth", cost: 35, pull: 1.25, rare: 0.06, blurb: "Draws fish from further off." },
  { id: "ember", name: "Ember Grub", cost: 90, pull: 1.45, rare: 0.13, blurb: "Glows. Deep fish cannot resist." },
  { id: "bellmote", name: "Bell Mote", cost: 200, pull: 1.7, rare: 0.22, blurb: "A speck of bell-metal. The lake notices." },
];

// rarity: 0 common, 1 uncommon, 2 rare, 3 legendary
export const RARITY = [
  { name: "Common", color: "#cfe3d8", stars: 1 },
  { name: "Uncommon", color: "#7fe0b2", stars: 2 },
  { name: "Rare", color: "#7cc4ff", stars: 3 },
  { name: "Legendary", color: "#ffd166", stars: 5 },
];

// weightKg is [min, max]; value is coins per kilo, rounded up at the stall.
export const SPECIES = [
  // Lantern Dock
  { id: "duskminnow", name: "Dusk Minnow", spot: "dock", rarity: 0, weightKg: [0.08, 0.4], value: 6, fight: 0.35, stamina: 0.5, hue: 95, shape: "slim", note: "Comes up silver, leaves gold." },
  { id: "lampperch", name: "Lamp Perch", spot: "dock", rarity: 0, weightKg: [0.3, 1.4], value: 9, fight: 0.55, stamina: 0.8, hue: 42, shape: "round", note: "Hovers in the lamplight, watching you back." },
  { id: "buttoncarp", name: "Button Carp", spot: "dock", rarity: 1, weightKg: [0.8, 3.2], value: 13, fight: 0.8, stamina: 1.2, hue: 28, shape: "round", note: "Round as a coat button, twice as stubborn." },
  { id: "teakettle", name: "Teakettle Trout", spot: "dock", rarity: 1, weightKg: [0.6, 2.4], value: 16, fight: 1.0, stamina: 1.0, hue: 160, shape: "slim", note: "Whistles faintly when it jumps. Nobody knows why." },
  { id: "grandmother", name: "The Grandmother", spot: "dock", rarity: 2, weightKg: [2.5, 6.5], value: 26, fight: 1.25, stamina: 1.8, hue: 275, shape: "long", note: "Oldest fish at the dock. She has opinions." },
  { id: "firstlight", name: "First-Light Koi", spot: "dock", rarity: 3, weightKg: [1.8, 4.2], value: 60, fight: 1.5, stamina: 2.0, hue: 18, shape: "long", note: "Only bites while the sky is changing its mind." },
  // Whisper Reeds
  { id: "reedshiner", name: "Reed Shiner", spot: "reeds", rarity: 0, weightKg: [0.15, 0.7], value: 11, fight: 0.6, stamina: 0.7, hue: 130, shape: "slim", note: "Flashes green between the stems." },
  { id: "murmurbream", name: "Murmur Bream", spot: "reeds", rarity: 0, weightKg: [0.7, 2.8], value: 14, fight: 0.85, stamina: 1.3, hue: 200, shape: "round", note: "Travels in a school that sounds like rain." },
  { id: "sighingpike", name: "Sighing Pike", spot: "reeds", rarity: 1, weightKg: [1.2, 4.5], value: 20, fight: 1.3, stamina: 1.4, hue: 150, shape: "long", note: "Sighs before it strikes. A fair warning." },
  { id: "paperheron", name: "Paper Heron Fish", spot: "reeds", rarity: 1, weightKg: [0.9, 3.0], value: 23, fight: 1.15, stamina: 1.6, hue: 320, shape: "slim", note: "Fins like folded paper. Handle gently." },
  { id: "widowglass", name: "Widowglass Eel", spot: "reeds", rarity: 2, weightKg: [1.5, 5.0], value: 34, fight: 1.55, stamina: 2.1, hue: 250, shape: "eel", note: "You can see its heart. It can see yours." },
  { id: "mistwife", name: "The Mistwife", spot: "reeds", rarity: 3, weightKg: [3.0, 7.5], value: 80, fight: 1.8, stamina: 2.6, hue: 190, shape: "long", note: "The reeds bow when she passes." },
  // The Sunken Bell
  { id: "bellbass", name: "Bell Bass", spot: "bell", rarity: 0, weightKg: [1.0, 4.0], value: 22, fight: 1.2, stamina: 1.7, hue: 220, shape: "round", note: "Its swim bladder rings, very softly, at depth." },
  { id: "coldiron", name: "Cold-Iron Sturgeon", spot: "bell", rarity: 1, weightKg: [3.0, 9.0], value: 30, fight: 1.6, stamina: 2.4, hue: 210, shape: "long", note: "Armoured like a dropped anchor." },
  { id: "choirfish", name: "Choir Fish", spot: "bell", rarity: 1, weightKg: [1.4, 4.8], value: 36, fight: 1.45, stamina: 2.0, hue: 265, shape: "slim", note: "One of seven. The others are listening." },
  { id: "drownedking", name: "Drowned King", spot: "bell", rarity: 2, weightKg: [5.0, 12.0], value: 48, fight: 1.95, stamina: 3.0, hue: 45, shape: "round", note: "Wears a crown of weed. Rules nothing, proudly." },
  { id: "bellringer", name: "The Bellringer", spot: "bell", rarity: 2, weightKg: [4.0, 10.0], value: 55, fight: 2.1, stamina: 2.8, hue: 175, shape: "eel", note: "When it turns, the whole lake hears one note." },
  { id: "oldmistmarrow", name: "Old Mistmarrow", spot: "bell", rarity: 3, weightKg: [8.0, 18.0], value: 120, fight: 2.5, stamina: 4.0, hue: 285, shape: "long", note: "The lake itself, wearing a fish. Good luck." },
];

export const UPGRADES = [
  { id: "rod", name: "Rod", icon: "🎣", levels: ["Willow Switch", "Ash Rod", "Glass Rod", "Bellwood Rod"], costs: [0, 70, 180, 380], blurb: "A stronger rod bends further before the line complains." },
  { id: "reel", name: "Reel", icon: "🌀", levels: ["Hand Spool", "Brass Reel", "Swift Reel", "Bell Reel"], costs: [0, 60, 160, 340], blurb: "A faster reel wins line back while the fish rests." },
  { id: "line", name: "Line", icon: "🧵", levels: ["Twine", "Silk Line", "Silver Line", "Bellwire"], costs: [0, 50, 140, 300], blurb: "Better line forgives a moment of panic." },
  { id: "lantern", name: "Lantern", icon: "🏮", levels: ["Candle Jar", "Oil Lantern", "Storm Lantern", "Bell Lantern"], costs: [0, 45, 120, 260], blurb: "Brighter light thins the mist and shows fish sooner." },
];

export const QUESTS = [
  { id: "q1", text: "Land 3 fish in one day", goal: 3, kind: "count", reward: 25 },
  { id: "q2", text: "Land a fish over 3 kg", goal: 3, kind: "weight", reward: 40 },
  { id: "q3", text: "Land a Rare (or better) fish", goal: 2, kind: "rarity", reward: 60 },
  { id: "q4", text: "Earn 150 coins in one day", goal: 150, kind: "earn", reward: 50 },
  { id: "q5", text: "Fill 6 pages of the journal", goal: 6, kind: "journal", reward: 90 },
  { id: "q6", text: "Land 8 fish in one day", goal: 8, kind: "count", reward: 80 },
];

export function speciesAtSpot(spotId) {
  return SPECIES.filter((s) => s.spot === spotId);
}

export function rollSpecies(spotId, bait, rng) {
  const pool = speciesAtSpot(spotId);
  // Rarity weights, nudged by the bait's rare bonus.
  const weights = pool.map((s) => {
    const base = [52, 30, 13, 5][s.rarity];
    const lift = s.rarity >= 2 ? 1 + bait.rare * 6 : 1;
    return base * lift;
  });
  let total = 0;
  for (const w of weights) total += w;
  let pick = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return pool[i];
  }
  return pool[0];
}

export function rollWeight(species, rng) {
  const [lo, hi] = species.weightKg;
  // Skew small: most fish are ordinary, a few are stories.
  const t = Math.pow(rng(), 1.6);
  return Math.round((lo + (hi - lo) * t) * 100) / 100;
}
