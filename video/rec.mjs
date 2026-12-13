// Screen recorder for the pitch footage: Chrome DevTools screencast → JPEG frames with timestamps → a constant
// 60 fps video by ffmpeg. Used by the take scripts; works against the dev server (window.__game, window.__rt).
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const require = (await import('node:module')).createRequire(import.meta.url);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch({ width = 1920, height = 1080, profile, headed = !!process.env.HEADED } = {}) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: headed ? false : 'new', userDataDir: profile,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`],
    defaultViewport: { width, height, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  return { browser, page };
}

/** Start recording frames into dir; returns stop() which writes the frame list with real timestamps. */
export async function record(page, dir, { quality = 92 } = {}) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const frames = [];
  let n = 0;
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const file = `f${String(n++).padStart(6, '0')}.jpg`;
    writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
    frames.push([file, metadata.timestamp]);
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality, everyNthFrame: 1 });
  return async () => {
    await cdp.send('Page.stopScreencast').catch(() => {});
    writeFileSync(join(dir, 'frames.json'), JSON.stringify(frames));
    return frames;
  };
}

/**
 * Frames → 60 fps H.264. Filmed frames are exactly 1/60 s apart, so they go in as an image sequence at 60 fps, one
 * frame each. (A concat list with per-file durations read them at ffmpeg's 25 fps image default and then padded to
 * 60 by repeating frames: smooth footage came out at ~25 fps.)
 */
export function encode(dir, out, { fps = 60 } = {}) {
  const frames = JSON.parse(require('node:fs').readFileSync(join(dir, 'frames.json'), 'utf8'));
  const first = +frames[0][0].match(/\d+/)[0];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-start_number', String(first), '-i', join(dir, 'f%06d.jpg'),
    '-frames:v', String(frames.length), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-r', String(fps), out]);
  return out;
}

/**
 * A virtual clock for the page: while it is on, performance.now, Date.now, setTimeout, setInterval,
 * requestAnimationFrame and every CSS animation or transition move only when vstep() is called, 1/60 s at a time.
 * Off again, pending timers and frames go back to the real clock. With the scene stepped the same way
 * (window.__step), each screenshot is one exact 60 fps frame of everything on screen, UI included.
 */
const VCLOCK = () => {
  if (window.__vclock) return;
  const N = { st: window.setTimeout.bind(window), ct: window.clearTimeout.bind(window), si: window.setInterval.bind(window), ci: window.clearInterval.bind(window),
    raf: window.requestAnimationFrame.bind(window), caf: window.cancelAnimationFrame.bind(window), now: performance.now.bind(performance), dnow: Date.now };
  window.__nativeRaf = N.raf;
  const v = { on: false, t: 0, dt0: 0, seq: 1e9, end: -1, timers: new Map(), real: new Map(), frames: new Map(), anims: new Map() };
  const now = () => (v.on ? v.t : N.now());
  performance.now = now;
  Date.now = () => (v.on ? v.dt0 + v.t : N.dnow());
  window.setTimeout = (fn, ms = 0, ...a) => {
    if (!v.on) return N.st(fn, ms, ...a);
    const id = ++v.seq; v.timers.set(id, { at: Math.max(v.t + Math.max(0, +ms || 0), v.end + 0.001), fn, a }); return id;
  };
  window.setInterval = (fn, ms = 0, ...a) => {
    if (!v.on) return N.si(fn, ms, ...a);
    const id = ++v.seq; v.timers.set(id, { at: Math.max(v.t + Math.max(1, +ms || 0), v.end + 0.001), fn, a, every: Math.max(1, +ms || 0) }); return id;
  };
  const clear = id => { if (v.timers.delete(id)) return; if (v.real.has(id)) { N.ct(v.real.get(id)); N.ci(v.real.get(id)); v.real.delete(id); return; } N.ct(id); N.ci(id); };
  window.clearTimeout = clear; window.clearInterval = clear;
  window.requestAnimationFrame = fn => { if (!v.on) return N.raf(fn); const id = ++v.seq; v.frames.set(id, fn); return id; };
  window.cancelAnimationFrame = id => { if (!v.frames.delete(id)) N.caf(id); };
  window.__vclock = on => {
    if (on === v.on) return;
    if (on) { v.t = N.now(); v.dt0 = N.dnow() - v.t; v.on = true; return; }
    v.on = false;
    // hand everything still pending back to the real clock, keeping how long it had left
    for (const [id, x] of v.timers) {
      const run = () => { if (x.every) { v.real.set(id, N.si(() => x.fn(...x.a), x.every)); } else { v.real.delete(id); x.fn(...x.a); } };
      v.real.set(id, N.st(run, Math.max(0, x.at - v.t)));
    }
    v.timers.clear();
    for (const fn of v.frames.values()) N.raf(fn);
    v.frames.clear();
    for (const a of v.anims.keys()) { try { if (a.playState === 'paused') a.play(); } catch {} }
    v.anims.clear();
  };
  window.__vstep = (ms = 1000 / 60) => {
    const end = v.t + ms;
    // timers due in this frame, in time order; a timer set while this frame runs waits for the next one (as a
    // browser clamps nested timers), so a timer that keeps re-arming itself can't spin forever
    v.end = end;
    for (let guard = 0; guard < 5000; guard++) {
      let next = null;
      for (const [id, x] of v.timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [id, x];
      if (!next) break;
      const [id, x] = next;
      v.t = Math.max(v.t, x.at);
      if (x.every) x.at = Math.max(x.at + x.every, end + 0.001); else v.timers.delete(id);
      try { x.fn(...x.a); } catch (e) { console.error(e); }
    }
    v.t = end;
    v.end = -1;
    const fr = [...v.frames.values()]; v.frames.clear();
    for (const fn of fr) { try { fn(v.t); } catch (e) { console.error(e); } }
    const live = document.getAnimations();
    if (v.anims.size > 2000) { const keep = new Set(live); for (const a of v.anims.keys()) if (!keep.has(a)) v.anims.delete(a); }
    for (const a of live) {
      if (!v.anims.has(a)) v.anims.set(a, v.t - (a.currentTime ?? 0));
      try { a.pause(); a.currentTime = v.t - v.anims.get(a); } catch {}
    }
  };
};

/**
 * Film frame by frame at a true 60 fps: the page runs on the virtual clock and the scene steps exactly 1/60 s per
 * frame (window.__step, dev only), and each frame is screenshotted, however slowly this machine renders.
 * `events` are [seconds, async fn] run when the film reaches that moment (key presses, clicks).
 */
export async function film(page, dir, { frames = 300, until, quality = 92, maxFrames = 6000, events = [], vclock = true, skim, settle = true } = {}) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const list = [];
  const todo = [...events].sort((a, b) => a[0] - b[0]);
  let skipped = 0;
  await page.evaluate(() => window.__fullRes?.()); // full resolution for every shot (dev hook, see Scene.tsx)
  await sleep(150);
  if (vclock) await page.evaluate(VCLOCK);
  await page.evaluate(on => { window.__offline(true); if (on) window.__vclock(true); }, vclock);
  try {
    for (let i = 0; i < maxFrames; i++) {
      while (todo.length && todo[0][0] <= i / 60) await todo.shift()[1]();
      if (until ? await page.evaluate(until) : i >= frames) break;
      await page.evaluate(on => { if (on) window.__vstep(); window.__step(1); }, vclock);
      // skim: past the opening, while `skim` holds, the game runs on without being filmed (a jump cut in the clip)
      if (skim && i > skim.head && skipped < 30000 && (await page.evaluate(skim.when))) { i--; skipped++; continue; }
      // wait until the frame just drawn is on screen: the GPU done with it and the compositor past it, or the
      // screenshot can catch the previous frame (a heavy scene then films as ~25 fps of repeated frames)
      if (settle) await page.evaluate(() => new Promise(done => {
        window.__gl?.getContext().finish();
        const raf = window.__nativeRaf ?? window.requestAnimationFrame;
        raf(() => raf(() => done()));
      }));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true });
      const file = `f${String(i).padStart(6, '0')}.jpg`;
      writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
      list.push([file, i / 60]);
    }
    for (const [, fn] of todo) await fn(); // anything scheduled past the end still happens
  } finally { await page.evaluate(() => { window.__vclock?.(false); window.__offline(false); }); }
  writeFileSync(join(dir, 'frames.json'), JSON.stringify(list));
  await cdp.detach().catch(() => {});
  return list;
}
