// Procedural WebAudio: a 128 BPM house loop with intensity layers, plus game SFX.
// Everything is synthesized at runtime, so the APK carries no audio files.

let ctx = null, master, musicBus, musicFilter, duck, sfxBus, windGain, windFilter, noiseBuf;
let intensity = 0, nextStep = 0, step = 0, timer = null, muted = false;

const BPM = 128, SPB = 60 / BPM / 4;          // seconds per 16th
// Am - F - C - G, one bar each (MIDI roots + chord tones)
const PROG = [
  { root: 45, chord: [57, 60, 64] },
  { root: 41, chord: [53, 57, 60] },
  { root: 48, chord: [55, 60, 64] },
  { root: 43, chord: [55, 59, 62] },
];
const SCALE = [69, 72, 74, 76, 79, 81, 84, 88];   // A minor pentatonic, used for combo chimes
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function init() {
  if (ctx) { if (ctx.state === 'suspended' && !muted) ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = 0.9;
  master.connect(comp).connect(ctx.destination);
  musicFilter = ctx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 900; musicFilter.Q.value = 0.8;
  duck = ctx.createGain();                       // sidechain-style pump driven by the kick
  musicBus = ctx.createGain(); musicBus.gain.value = 0.55;
  musicFilter.connect(duck).connect(musicBus).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);

  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // continuous wind that follows swing speed
  const wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 1.2;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  wind.connect(windFilter).connect(windGain).connect(sfxBus); wind.start();

  nextStep = ctx.currentTime + 0.1;
  timer = setInterval(schedule, 25);
}

export function setIntensity(level) {
  if (!ctx || level === intensity) return;
  intensity = level;
  const f = [900, 2600, 5200, 16000][level];
  musicFilter.frequency.setTargetAtTime(f, ctx.currentTime, 0.25);
}

export function update(speed, playing) {
  if (!ctx) return;
  const t = ctx.currentTime, s = Math.min(1, speed / 3.2);
  windGain.gain.setTargetAtTime(playing ? s * s * 0.32 : 0, t, 0.08);
  windFilter.frequency.setTargetAtTime(300 + s * 1800, t, 0.08);
}

export function pause(on) {
  if (!ctx) return;
  muted = on;
  on ? ctx.suspend() : ctx.resume();
}

// ---------- music ----------
function schedule() {
  if (!ctx || ctx.state !== 'running') { if (ctx) nextStep = ctx.currentTime + 0.05; return; }
  while (nextStep < ctx.currentTime + 0.12) {
    playStep(step, nextStep);
    nextStep += SPB;
    step = (step + 1) % 64;
  }
}

function playStep(s, t) {
  const bar = PROG[Math.floor(s / 16)], i = s % 16, lv = intensity;
  if (i % 4 === 0 && (lv > 0 || i === 0 || i === 8)) kick(t, lv > 0 ? 1 : 0.6);
  if (lv > 0 && (i === 4 || i === 12)) clap(t);
  if (i % 4 === 2) hat(t, 0.11, 0.09);                         // open-ish offbeat hat
  if (lv >= 2 && i % 2 === 1) hat(t, 0.03, 0.05);              // 16th shuffle
  if (i % 4 === 2 || (lv >= 1 && i % 8 === 7)) bass(t, hz(bar.root + (i % 8 === 7 ? 12 : 0)));
  if ((lv >= 1 && (i === 3 || i === 10)) || (lv === 0 && i === 0)) stab(t, bar.chord, lv === 0 ? 1.4 : 0.22);
  if (lv >= 2) {
    const notes = [...bar.chord, bar.chord[0] + 12];
    lead(t, hz(notes[(i * 3) % 4] + 12), lv >= 3 ? 0.07 : 0.045);
  }
  if (lv >= 3 && i === 0 && s % 32 === 0) crash(t, 0.12);
}

function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function kick(t, v) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  env(g, t, 0.002, 0.9 * v, 0.32);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
  // duck the rest of the music for that pumping feel
  duck.gain.cancelScheduledValues(t);
  duck.gain.setValueAtTime(0.35, t);
  duck.gain.linearRampToValueAtTime(1, t + 0.22);
}

function noiseHit(t, type, freq, q, peak, dec, dest = musicFilter) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  env(g, t, 0.001, peak, dec);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 1.5); s.stop(t + dec + 0.05);
  return f;
}
const clap = (t) => { noiseHit(t, 'bandpass', 1600, 0.9, 0.5, 0.16); noiseHit(t + 0.012, 'bandpass', 2200, 1, 0.3, 0.1); };
const hat = (t, dec, v) => noiseHit(t, 'highpass', 8000, 0.7, v * 2.2, dec);
const crash = (t, v) => noiseHit(t, 'highpass', 5000, 0.5, v * 3, 1.4);

function bass(t, f) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = f; o2.frequency.value = f / 2;
  lp.type = 'lowpass'; lp.Q.value = 6;
  lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(180, t + 0.16);
  env(g, t, 0.004, 0.32, 0.2);
  o.connect(lp); o2.connect(lp); lp.connect(g).connect(musicFilter);
  o.start(t); o2.start(t); o.stop(t + 0.26); o2.stop(t + 0.26);
}

function stab(t, chord, dec) {
  const g = ctx.createGain();
  env(g, t, 0.005, 0.11, dec);
  g.connect(musicFilter);
  for (const m of chord) for (const det of [-7, 7]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    o.connect(g); o.start(t); o.stop(t + dec + 0.05);
  }
}

function lead(t, f, v) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.value = f;
  env(g, t, 0.003, v, 0.09);
  o.connect(g).connect(musicFilter); o.start(t); o.stop(t + 0.12);
}

// ---------- sfx ----------
function tone(f, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0, a = 0.003 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
  env(g, t, a, vol, dur);
  o.connect(g).connect(sfxBus); o.start(t); o.stop(t + dur + a + 0.05);
}
function sweep(from, to, dur, vol, q = 2, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const f = noiseHit(t, 'bandpass', from, q, vol, dur, sfxBus);
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
}

export function pump(perfect, combo) {
  sweep(500, 3200, 0.22, perfect ? 0.5 : 0.35);
  const n = SCALE[Math.min(combo, SCALE.length) - 1] || SCALE[0];
  tone(hz(n), 0.35, { type: 'triangle', vol: perfect ? 0.22 : 0.14 });
  if (perfect) tone(hz(n + 12), 0.25, { vol: 0.08, delay: 0.03 });
  tone(90, 0.12, { type: 'sine', vol: 0.35, slide: -40 });
}

export function brake() {
  sweep(3200, 900, 0.28, 0.4, 6);
  tone(160, 0.14, { type: 'square', vol: 0.08, slide: -80 });
}

export function pop(tier) {
  if (!ctx) return;
  noiseHit(ctx.currentTime, 'highpass', 2500, 0.7, 0.6, 0.06, sfxBus);
  const base = [600, 760, 900][tier];
  tone(base, 0.14, { vol: 0.25, slide: base * 1.4 });
  if (tier >= 1) tone(base * 2, 0.18, { type: 'triangle', vol: 0.1, delay: 0.06 });
  if (tier === 2) [0, 1, 2, 3].forEach((k) => tone(hz(84 + [0, 4, 7, 12][k]), 0.14, { type: 'square', vol: 0.05, delay: 0.09 + k * 0.05 }));
}

export function bolts() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [1, 2.76, 5.4, 8.93].forEach((r, k) => tone(220 * r, 0.5 - k * 0.08, { type: 'sine', vol: 0.16 / (k + 1) }));
  noiseHit(t, 'lowpass', 1200, 0.7, 0.8, 0.45, sfxBus);
  tone(70, 0.6, { vol: 0.5, slide: -30 });
  // spring "boing"
  const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(420, t + 0.1); o.frequency.exponentialRampToValueAtTime(110, t + 0.8);
  lfo.frequency.value = 18; lg.gain.value = 40; lfo.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t + 0.1); g.gain.exponentialRampToValueAtTime(0.18, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
  o.connect(g).connect(sfxBus); o.start(t + 0.1); lfo.start(t + 0.1); o.stop(t + 0.9); lfo.stop(t + 0.9);
}

export function count(n) { tone(n > 0 ? 660 : 1320, n > 0 ? 0.12 : 0.4, { type: 'square', vol: 0.09 }); if (n === 0 && ctx) crash(ctx.currentTime, 0.1); }

export function fever() {
  sweep(300, 6000, 0.6, 0.4, 1.5);
  [0, 4, 7, 12, 16].forEach((s, k) => tone(hz(69 + s), 0.18, { type: 'square', vol: 0.07, delay: 0.05 + k * 0.06 }));
}

// over-the-top: big whoosh, sub drop and a rising run that climbs with the loop chain
export function loop(chain) {
  if (!ctx) return;
  sweep(250, 5200, 0.5, 0.55, 1.2);
  tone(110, 0.45, { vol: 0.45, slide: -60 });
  crash(ctx.currentTime, 0.12);
  const up = Math.min(chain - 1, 4) * 2;
  [0, 3, 7, 10, 12].forEach((s, k) => tone(hz(69 + up + s), 0.16, { type: 'square', vol: 0.07, delay: 0.04 + k * 0.05 }));
}

export function alarm() { tone(1250, 0.08, { type: 'square', vol: 0.06 }); tone(940, 0.08, { type: 'square', vol: 0.06, delay: 0.1 }); }

export function end() { [12, 7, 4, 0, -5].forEach((s, k) => tone(hz(69 + s), 0.22, { type: 'triangle', vol: 0.14, delay: k * 0.09 })); }

export function click() { tone(1500, 0.04, { type: 'square', vol: 0.05 }); }

export const state = () => (ctx ? ctx.state : 'none');
