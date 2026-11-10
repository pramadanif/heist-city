// Tiny synthesized sound effects. No audio files to load.
let ctx: AudioContext | null = null;
let muted = false;

function tone(f: number, d = 0.12, type: OscillatorType = 'sine', vol = 0.08, slide?: number, delay = 0) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
}

export const sfx = {
  /** Creating an AudioContext costs ~250 ms, so do it while the loading screen is up; it starts suspended. */
  init() { if (!ctx) { try { ctx = new AudioContext(); } catch { ctx = null; } } },
  unlock() { if (!ctx) sfx.init(); if (ctx && ctx.state !== 'running') void ctx.resume(); },
  setMuted(m: boolean) { muted = m; },
  ping() { tone(880, 0.25, 'sine', 0.07, 1320); tone(1320, 0.3, 'sine', 0.05, 990, 0.12); },
  step() { tone(620, 0.05, 'square', 0.02); },
  decrypt() { for (let i = 0; i < 5; i++) tone(400 + i * 160, 0.06, 'square', 0.025, undefined, i * 0.045); },
  whoosh() {
    if (muted || !ctx) return;
    const t = ctx.currentTime, len = 0.5, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + len); f.Q.value = 0.8;
    g.gain.value = 0.12; src.buffer = buf; src.connect(f).connect(g).connect(ctx.destination); src.start(t);
  },
  door() { tone(220, 0.12, 'triangle', 0.06, 160); },
  engine() { tone(90, 0.4, 'sawtooth', 0.04, 160); },
  bump() { tone(110, 0.1, 'square', 0.04); },
  shatter() { tone(1800, 0.15, 'triangle', 0.05, 600); tone(2400, 0.1, 'square', 0.02, 900); },
  roadblock() { tone(300, 0.2, 'square', 0.05, 200); },
  siren() { for (let i = 0; i < 6; i++) tone(i % 2 ? 620 : 900, 0.22, 'sawtooth', 0.04, undefined, i * 0.23); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, undefined, i * 0.12)); },
  lose() { [440, 370, 311].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.05, undefined, i * 0.18)); },
};
