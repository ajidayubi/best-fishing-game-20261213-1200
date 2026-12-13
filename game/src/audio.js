// Mistmarrow Lake — every sound is synthesized with WebAudio.
// No audio files, no network: water, bells, splashes and reel clicks are all
// small oscillator/noise recipes. The context starts on the first user gesture.

let ctx = null;
let master = null;
let muted = false;
let ambientTimer = 0;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  master.connect(ctx.destination);
  startWater();
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.55;
  return muted;
}

export function isMuted() {
  return muted;
}

function noiseBuffer(seconds) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.max(1, rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function playNoise({ seconds = 0.3, type = "lowpass", freq = 800, freqEnd = null, gain = 0.2, q = 0.8 }) {
  if (!ctx || muted) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(seconds);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, ctx.currentTime);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), ctx.currentTime + seconds);
  filter.Q.value = q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, ctx.currentTime);
  env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
  src.connect(filter).connect(env).connect(master);
  src.start();
  src.stop(ctx.currentTime + seconds + 0.05);
}

function tone({ freq = 440, freqEnd = null, seconds = 0.25, type = "sine", gain = 0.15, delay = 0 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + seconds);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.05);
}

// A soft looping wash of water under everything.
function startWater() {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(3);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.035;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.11;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 140;
  lfo.connect(lfoGain).connect(filter.frequency);
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
}

// Occasional distant life: a bird, a far bell, a frog. Called from the frame
// loop with elapsed seconds; keeps the lake from ever sounding empty.
export function ambientTick(dt) {
  if (!ctx || muted) return;
  ambientTimer -= dt;
  if (ambientTimer > 0) return;
  ambientTimer = 4 + Math.random() * 7;
  const pick = Math.random();
  if (pick < 0.45) {
    const base = 1900 + Math.random() * 900;
    tone({ freq: base, freqEnd: base * 1.25, seconds: 0.14, type: "sine", gain: 0.03 });
    tone({ freq: base * 1.1, freqEnd: base * 0.9, seconds: 0.18, type: "sine", gain: 0.025, delay: 0.17 });
  } else if (pick < 0.75) {
    bell(0.05);
  } else {
    tone({ freq: 180, freqEnd: 120, seconds: 0.16, type: "triangle", gain: 0.04 });
    tone({ freq: 165, freqEnd: 110, seconds: 0.16, type: "triangle", gain: 0.035, delay: 0.22 });
  }
}

// The sunken bell: inharmonic partials, long decay. The lake's signature.
export function bell(volume = 0.16, base = 196) {
  if (!ctx || muted) return;
  const partials = [
    [1, 1],
    [2.02, 0.55],
    [2.74, 0.34],
    [3.76, 0.2],
    [5.4, 0.09],
  ];
  for (const [mult, amp] of partials) {
    tone({ freq: base * mult, seconds: 2.6 / mult, type: "sine", gain: volume * amp });
  }
}

export function castWhoosh(power) {
  playNoise({ seconds: 0.35 + power * 0.25, type: "bandpass", freq: 500, freqEnd: 1900, gain: 0.1 + power * 0.1, q: 1.6 });
}

export function plop(big = false) {
  tone({ freq: big ? 320 : 480, freqEnd: 90, seconds: 0.22, type: "sine", gain: big ? 0.22 : 0.14 });
  playNoise({ seconds: 0.18, type: "lowpass", freq: 1200, freqEnd: 300, gain: 0.08 });
}

export function nibble() {
  tone({ freq: 900, freqEnd: 620, seconds: 0.09, type: "triangle", gain: 0.05 });
}

export function biteAlarm() {
  bell(0.1, 392);
  tone({ freq: 1320, seconds: 0.12, type: "triangle", gain: 0.08 });
  tone({ freq: 1760, seconds: 0.16, type: "triangle", gain: 0.08, delay: 0.1 });
}

export function hookSet(perfect) {
  playNoise({ seconds: 0.16, type: "highpass", freq: 900, gain: 0.12 });
  tone({ freq: perfect ? 880 : 620, freqEnd: perfect ? 1320 : 760, seconds: 0.22, type: "triangle", gain: 0.12 });
  if (perfect) bell(0.07, 587);
}

export function reelClick(rate) {
  playNoise({ seconds: 0.03, type: "highpass", freq: 2400, gain: 0.025 + rate * 0.03 });
}

export function splash(size = 1) {
  playNoise({ seconds: 0.35 + size * 0.2, type: "bandpass", freq: 900, freqEnd: 260, gain: 0.12 + size * 0.08, q: 0.7 });
  tone({ freq: 240, freqEnd: 70, seconds: 0.3, type: "sine", gain: 0.1 });
}

export function lineSnap() {
  playNoise({ seconds: 0.08, type: "highpass", freq: 1800, gain: 0.2 });
  tone({ freq: 1400, freqEnd: 180, seconds: 0.35, type: "sawtooth", gain: 0.05 });
}

export function escapeSlip() {
  tone({ freq: 520, freqEnd: 240, seconds: 0.4, type: "triangle", gain: 0.09 });
  playNoise({ seconds: 0.3, type: "lowpass", freq: 700, freqEnd: 200, gain: 0.06 });
}

export function catchChime(rarity) {
  const notes = [523, 659, 784, 1046, 1318];
  const count = 3 + rarity;
  for (let i = 0; i < count; i++) {
    tone({ freq: notes[i % notes.length], seconds: 0.5, type: "triangle", gain: 0.11, delay: i * 0.09 });
  }
  if (rarity >= 2) bell(0.14, 262);
  if (rarity >= 3) bell(0.16, 196);
}

export function coinSound() {
  tone({ freq: 1568, seconds: 0.12, type: "square", gain: 0.035 });
  tone({ freq: 2093, seconds: 0.22, type: "square", gain: 0.035, delay: 0.07 });
}

export function uiClick() {
  tone({ freq: 740, freqEnd: 560, seconds: 0.07, type: "triangle", gain: 0.05 });
}

export function questDone() {
  for (const [i, f] of [659, 880, 1108].entries()) {
    tone({ freq: f, seconds: 0.4, type: "triangle", gain: 0.1, delay: i * 0.1 });
  }
}
