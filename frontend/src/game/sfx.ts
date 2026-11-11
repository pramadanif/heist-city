// Game sound effects: recorded samples (audio.ts) with the original synth beeps as a fallback.
import { audioContext, play, preloadAll, setMasterMuted } from './audio';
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
  init() {
    if (ctx) return;
    // one context for the whole page, reused across hot reloads so sound never silently detaches
    const w = window as unknown as { __heistCtx?: AudioContext };
    // 'playback' asks for a larger output buffer: a busy frame (3D rendering) can no longer starve the audio
    // thread, which is heard as a crackling buzz
    try { ctx = w.__heistCtx ?? new AudioContext({ latencyHint: 'playback' }); w.__heistCtx = ctx; } catch { ctx = null; return; }
    audioContext(ctx); void preloadAll();
    // browsers start audio suspended until the first gesture; any click, key or touch unlocks it
    const resume = () => { if (ctx && ctx.state !== 'running') void ctx.resume(); if (ctx?.state === 'running') ['pointerdown', 'keydown', 'touchstart'].forEach(e => removeEventListener(e, resume, true)); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(e => addEventListener(e, resume, true));
  },
  unlock() { if (!ctx) sfx.init(); if (ctx && ctx.state !== 'running') void ctx.resume(); },
  setMuted(m: boolean) { muted = m; setMasterMuted(m); },
  ping() { if (play('scan_ping', { vol: 0.9 })) return;  tone(880, 0.25, 'sine', 0.07, 1320); tone(1320, 0.3, 'sine', 0.05, 990, 0.12); },
  step() { if (play('ui_click', { vol: 0.35, rate: 1.1 })) return;  tone(620, 0.05, 'square', 0.02); },
  decrypt() { if (play('scan_result', { vol: 0.7 })) return;  for (let i = 0; i < 5; i++) tone(400 + i * 160, 0.06, 'square', 0.025, undefined, i * 0.045); },
  whoosh() {
    if (play('whoosh', { vol: 0.7 })) return;
    if (muted || !ctx) return;
    const t = ctx.currentTime, len = 0.5, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + len); f.Q.value = 0.8;
    g.gain.value = 0.12; src.buffer = buf; src.connect(f).connect(g).connect(ctx.destination); src.start(t);
  },
  door() { if (play('car_door', { vol: 0.8 })) return;  tone(220, 0.12, 'triangle', 0.06, 160); },
  engine() { /* the engine loop in AudioDirector takes over */ },
  bump() { if (play('car_crash', { vol: 0.8 })) return;  tone(110, 0.1, 'square', 0.04); },
  shatter() { if (play('lock_click', { vol: 0.6, rate: 0.9 + Math.random() * 0.2 })) return;  tone(1800, 0.15, 'triangle', 0.05, 600); tone(2400, 0.1, 'square', 0.02, 900); },
  roadblock() { if (play('lock_click', { vol: 0.55, rate: 0.55 })) return;  tone(300, 0.2, 'square', 0.05, 200); },
  siren() { if (play('police_siren_loop', { vol: 0.55 })) return;  for (let i = 0; i < 6; i++) tone(i % 2 ? 620 : 900, 0.22, 'sawtooth', 0.04, undefined, i * 0.23); },
  win() { if (play('win', { vol: 0.9, bus: 'music' })) { play('success_chime', { vol: 0.5 }); return; }  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, undefined, i * 0.12)); },
  lose() { if (play('lose', { vol: 0.9, bus: 'music' })) return;  [440, 370, 311].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.05, undefined, i * 0.18)); },
  hover() { play('ui_hover', { vol: 0.5 }); },
  click() { if (!play('ui_click', { vol: 0.7 })) tone(700, 0.05, 'square', 0.03); },
  back() { play('ui_back', { vol: 0.7 }); },
  phoneOpen() { play('phone_open', { vol: 0.7 }); },
  message() { play('phone_message', { vol: 0.6 }); },
  lock() { play('lock_click', { vol: 0.8, rate: 0.8 }); },
  vault() { play('vault_unlock', { vol: 0.9 }); },
  gold() { play('gold_clink', { vol: 0.45, rate: 0.95 + Math.random() * 0.15 }); },
  horn() { play('car_horn', { vol: 0.7 }); },
  /** the vault alarm: a soft two-tone bell for a few seconds */
  alarm() { for (let i = 0; i < 14; i++) tone(i % 2 ? 740 : 988, 0.2, 'sine', 0.05, undefined, i * 0.22); },
  footstep(run: boolean) { play(`footstep_${1 + Math.floor(Math.random() * 4)}`, { vol: run ? 0.42 : 0.3, rate: 0.92 + Math.random() * 0.16 }); },
};
