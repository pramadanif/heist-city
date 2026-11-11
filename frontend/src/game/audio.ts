// Sample-based audio: music, sound effects and ambience on separate buses, with music that follows the scene.
// Files live in /public/audio (see LICENSES.md there). Anything missing falls back to the old synth beeps in sfx.ts.
export type Bus = 'music' | 'sfx' | 'amb';

/** Name → file under /audio. Filled from the downloaded packs; missing names simply do nothing. */
export const MANIFEST: Record<string, string> = {
  briefing: 'music/briefing.mp3',
  explore_loop: 'music/explore_loop.mp3',
  heist_action: 'music/heist_action.mp3',
  lose: 'music/lose.mp3',
  title_theme: 'music/title_theme.mp3',
  win: 'music/win.mp3',
  car_crash: 'sfx/car_crash.mp3',
  car_door: 'sfx/car_door.mp3',
  car_horn: 'sfx/car_horn.mp3',
  city_night_ambience_loop: 'sfx/city_night_ambience_loop.mp3',
  data_beeps: 'sfx/data_beeps.mp3',
  fail_buzz: 'sfx/fail_buzz.mp3',
  footstep_1: 'sfx/footstep_1.mp3',
  footstep_2: 'sfx/footstep_2.mp3',
  footstep_3: 'sfx/footstep_3.mp3',
  footstep_4: 'sfx/footstep_4.mp3',
  gold_clink: 'sfx/gold_clink.mp3',
  lock_click: 'sfx/lock_click.mp3',
  phone_message: 'sfx/phone_message.mp3',
  phone_open: 'sfx/phone_open.mp3',
  police_siren_loop: 'sfx/police_siren_loop.wav',
  river_water_loop: 'sfx/river_water_loop.mp3',
  scan_ping: 'sfx/scan_ping.mp3',
  scan_result: 'sfx/scan_result.mp3',
  success_chime: 'sfx/success_chime.mp3',
  tire_skid: 'sfx/tire_skid.wav',
  ui_back: 'sfx/ui_back.mp3',
  ui_click: 'sfx/ui_click.mp3',
  ui_hover: 'sfx/ui_hover.mp3',
  vault_unlock: 'sfx/vault_unlock.mp3',
  whoosh: 'sfx/whoosh.mp3',
  zama_spot: 'voice/zama-spot.mp3',
};

import { VOICE } from './prologue';
for (const i of Object.keys(VOICE)) MANIFEST[`line-${i}`] = `voice/line-${i}.mp3`;

let ctx: AudioContext | null = null;
// after a hot reload of this module, pick the page's context back up (see sfx.init)
queueMicrotask(() => { const c = (window as unknown as { __heistCtx?: AudioContext }).__heistCtx; if (c) { audioContext(c); void preloadAll(); } });
let master: GainNode, buses: Record<Bus, GainNode>;
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
const VOL: Record<Bus, number> = { music: 0.5, sfx: 0.85, amb: 0.45 };

export function audioContext(c: AudioContext) {
  if (ctx) return;
  ctx = c;
  // a limiter at the end of the chain: music, sirens and tyres stacked together can pass full scale, and the
  // hard clipping that follows is heard as a harsh buzz
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 4; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
  limiter.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(limiter);
  buses = { music: ctx.createGain(), sfx: ctx.createGain(), amb: ctx.createGain() };
  (Object.keys(buses) as Bus[]).forEach(b => { buses[b].gain.value = VOL[b]; buses[b].connect(master); });
}

export function setMasterMuted(m: boolean) { if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05); }

function load(name: string): Promise<AudioBuffer | null> {
  const file = MANIFEST[name];
  if (!ctx || !file) return Promise.resolve(null);
  const hit = buffers.get(name); if (hit) return Promise.resolve(hit);
  let p = loading.get(name);
  if (!p) {
    p = fetch(`/audio/${file}`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then(b => ctx!.decodeAudioData(b)).then(buf => { buffers.set(name, buf); return buf; })
      .catch(() => null);
    loading.set(name, p);
  }
  return p;
}

/** Decode everything up front (during the loading screen) so the first play is instant. */
export function preloadAll() { return Promise.all(Object.keys(MANIFEST).map(load)); }
export const has = (name: string) => !!MANIFEST[name];

/** One-shot. Returns false when the sample is unavailable, so callers can fall back to a synth. */
export function play(name: string, opts: { vol?: number; rate?: number; bus?: Bus; detune?: number } = {}) {
  const buf = buffers.get(name);
  if (!ctx || !buf) { void load(name); return false; }
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; src.playbackRate.value = opts.rate ?? 1; if (opts.detune) src.detune.value = opts.detune;
  g.gain.value = opts.vol ?? 1;
  src.connect(g).connect(buses[opts.bus ?? 'sfx']); src.start();
  return true;
}

/** A looping voice whose volume and pitch can be driven every frame (engine, siren, ambience, music). */
export class Loop {
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private vol = -1;
  private rate = 1;
  constructor(private name: string, private bus: Bus) {}
  /** fades to `vol` over `t` seconds, starting the loop on first use */
  set(vol: number, rate = 1, t = 0.15) {
    if (!ctx) return;
    if (!this.src) {
      const buf = buffers.get(this.name);
      if (!buf) { void load(this.name); return; }
      if (vol <= 0.001) return;
      this.src = ctx.createBufferSource(); this.src.buffer = buf; this.src.loop = true;
      this.gain = ctx.createGain(); this.gain.gain.value = 0;
      this.src.connect(this.gain).connect(buses[this.bus]); this.src.start();
      this.vol = -1; this.rate = 1;
    }
    // only schedule a change when the target actually moves: fresh automation every frame can be heard as a buzz
    if (Math.abs(vol - this.vol) > 0.002) { this.gain!.gain.setTargetAtTime(vol, ctx.currentTime, t / 3); this.vol = vol; }
    if (Math.abs(rate - this.rate) > 0.002) { this.src.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.08); this.rate = rate; }
  }
  stop(t = 0.6) {
    if (!ctx || !this.src || !this.gain) return;
    const src = this.src; this.gain.gain.setTargetAtTime(0, ctx.currentTime, t / 3);
    setTimeout(() => { try { src.stop(); } catch { /* already stopped */ } }, t * 1000 + 200);
    this.src = null; this.gain = null;
  }
}

/** Music: one track at a time, crossfaded. */
let current: { name: string; loop: Loop } | null = null;
export function music(name: string | null, vol = 1) {
  if (current?.name === name) { if (name) current.loop.set(vol, 1, 1.5); return; }
  current?.loop.stop(1.8);
  current = name && has(name) ? { name, loop: new Loop(name, 'music') } : null;
  current?.loop.set(vol, 1, 2.5);
}
/** Duck the music under dialogue or a stinger. */
export function duckMusic(vol: number, t = 0.6) { current?.loop.set(vol, 1, t); }

/** Dev-only snapshot of the audio engine, for debugging. */
export const audioDebug = () => ({ ctx: ctx?.state ?? 'none', loaded: [...buffers.keys()], loading: loading.size, music: current?.name ?? null });
if (import.meta.env.DEV) Object.assign(window, { __audio: audioDebug });

/**
 * A car engine made of soft oscillators (a triangle fundamental with in-tune sine harmonics) under a lowpass
 * that opens with revs: a smooth hum, never a buzz. No sample, so no loop seam to click.
 */
export class SynthEngine {
  private nodes: { o: OscillatorNode[]; f: BiquadFilterNode; g: GainNode } | null = null;
  /** same call shape as Loop.set; the fade time is fixed */
  set(vol: number, rate = 1, _t?: number) {
    if (!ctx) return;
    if (!this.nodes) {
      if (vol <= 0.001) return;
      const g = ctx.createGain(); g.gain.value = 0;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
      const o = (['triangle', 'sine', 'sine'] as OscillatorType[]).map(type => { const n = ctx!.createOscillator(); n.type = type; n.connect(f); n.start(); return n; });
      f.connect(g).connect(buses.sfx);
      this.nodes = { o, f, g };
    }
    const base = 34 * rate, t = ctx.currentTime;
    this.nodes.o[0].frequency.setTargetAtTime(base, t, 0.08);
    this.nodes.o[1].frequency.setTargetAtTime(base * 2, t, 0.08); // second harmonic, in tune: no beating rattle
    this.nodes.o[2].frequency.setTargetAtTime(base * 0.5, t, 0.08);
    this.nodes.f.frequency.setTargetAtTime(160 + base * 3, t, 0.1);
    this.nodes.g.gain.setTargetAtTime(vol * 0.5, t, 0.1);
  }
  stop() { if (!ctx || !this.nodes) return; const n = this.nodes; n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); setTimeout(() => n.o.forEach(o => o.stop()), 900); this.nodes = null; }
}
