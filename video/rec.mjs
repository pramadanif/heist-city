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

/** Frames with their real timestamps → constant 60 fps H.264 (each frame held until the next one). */
export function encode(dir, out, { fps = 60 } = {}) {
  const frames = JSON.parse(require('node:fs').readFileSync(join(dir, 'frames.json'), 'utf8'));
  let list = '';
  for (let i = 0; i < frames.length; i++) {
    const d = i + 1 < frames.length ? frames[i + 1][1] - frames[i][1] : 1 / fps;
    list += `file '${frames[i][0]}'\nduration ${Math.max(d, 0.001).toFixed(4)}\n`;
  }
  list += `file '${frames[frames.length - 1][0]}'\n`;
  writeFileSync(join(dir, 'list.txt'), list);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'),
    '-vf', `fps=${fps},format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', out]);
  return out;
}

/**
 * Film frame by frame: the game steps exactly 1/60 s per frame (window.__step, dev only) and each frame is
 * screenshotted, so the clip is a perfect 60 fps however slowly this machine renders. For 3D shots; the DOM
 * overlays keep wall-clock time, so keep UI-heavy shots on record().
 */
export async function film(page, dir, { frames = 300, until, quality = 92, maxFrames = 6000 } = {}) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const list = [];
  await page.evaluate(() => window.__offline(true));
  try {
    for (let i = 0; i < maxFrames; i++) {
      if (until ? await page.evaluate(until) : i >= frames) break;
      await page.evaluate(() => window.__step(1));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true });
      const file = `f${String(i).padStart(6, '0')}.jpg`;
      writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
      list.push([file, i / 60]);
    }
  } finally { await page.evaluate(() => window.__offline(false)); }
  writeFileSync(join(dir, 'frames.json'), JSON.stringify(list));
  return list;
}
