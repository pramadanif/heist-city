// Stills for the pitch edit, drawn by Chrome so they use the game's own type: subtitles (transparent PNGs laid
// over the footage) and full-frame cards. This ffmpeg build has no drawtext/libass, so text arrives as images.
import { launch } from './rec.mjs';
import { pathToFileURL } from 'node:url';
import { resolve, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const font = p => pathToFileURL(resolve('../frontend/node_modules/@fontsource', p)).href;
const own = p => pathToFileURL(resolve('node_modules/@fontsource', p)).href;
export const HEAD = `<meta charset="utf-8">
<link rel="stylesheet" href="${font('bebas-neue/400.css')}">
<link rel="stylesheet" href="${font('barlow-condensed/500.css')}">
<link rel="stylesheet" href="${font('barlow-condensed/600.css')}">
<link rel="stylesheet" href="${font('barlow-condensed/700.css')}">
<link rel="stylesheet" href="${font('jetbrains-mono/400.css')}">
<link rel="stylesheet" href="${own('inter/500.css')}">
<link rel="stylesheet" href="${own('inter/600.css')}">
<link rel="stylesheet" href="${own('inter/700.css')}">
<link rel="stylesheet" href="${own('inter/800.css')}">
<style>
  html, body { margin: 0; width: 100vw; height: 100vh; background: transparent; overflow: hidden; color: #fff; font-family: 'Inter', sans-serif; }
  /* Netflix: ≤ 42 characters a line, two lines at most, centred, white; no box (an outline and shadow instead);
     the last line at least 1/12 of the height above the bottom edge (90 px at 1080p). */
  .subwrap { position: absolute; left: 0; right: 0; bottom: 92px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .sub { white-space: nowrap; text-align: center; color: #fff; font: 600 33px/1.3 'Inter'; letter-spacing: -.005em;
    -webkit-text-stroke: 3px rgba(0, 0, 0, .85); paint-order: stroke fill;
    text-shadow: 0 2px 4px rgba(0, 0, 0, .7), 0 0 12px rgba(0, 0, 0, .45); }
  .sub b { color: #ffd76a; font-weight: 600; }
  .tag { display: flex; font: 700 16px 'Barlow Condensed'; letter-spacing: .16em; text-transform: uppercase; border-radius: 3px; overflow: hidden; opacity: .92; }
  .tag span { padding: 4px 10px; background: #ffcf4a; color: #0a0d14; }
  .tag code { padding: 4px 10px; background: rgba(0, 0, 0, .7); color: #9ec5ff; font: 400 15px 'JetBrains Mono'; letter-spacing: 0; text-transform: none; }
  .track { width: 720px; height: 3px; border-radius: 2px; background: rgba(255, 207, 74, .35); }
  .next { position: absolute; right: 48px; top: 40px; max-width: 620px; padding: 12px 18px; border-left: 4px solid #9ec5ff; background: rgba(6, 8, 14, .8);
    font: 500 28px/1.25 'Barlow Condensed'; color: rgba(255, 255, 255, .8); }
  .next small { display: block; font: 700 16px 'Barlow Condensed'; letter-spacing: .16em; text-transform: uppercase; color: #9ec5ff; }
  .card { position: absolute; inset: 0; background: radial-gradient(ellipse at 30% 20%, #18223a 0%, #070a12 70%); padding: 110px 140px; box-sizing: border-box; }
  .card h1 { margin: 0 0 18px; font: 400 104px/0.95 'Bebas Neue'; letter-spacing: .02em; }
  .card h2 { margin: 0 0 40px; font: 500 38px/1.35 'Inter'; color: rgba(255, 255, 255, .8); }
  .y { color: #ffcf4a; } .b { color: #9ec5ff; } .r { color: #ff7a66; }
  table { border-collapse: collapse; width: 100%; font: 500 32px/1.3 'Inter'; }
  th { text-align: left; font: 700 20px 'Inter'; letter-spacing: .12em; text-transform: uppercase; color: rgba(255, 255, 255, .55); padding: 0 0 14px; }
  td { padding: 16px 0; border-top: 1px solid rgba(255, 255, 255, .12); }
  .mono { font-family: 'JetBrains Mono'; font-size: 26px; }
  .subwrap.top { top: 56px; bottom: auto; }
  /* over busy game UI the subtitle gets a thin dark band, so it never reads into the text under it */
  .subwrap.top .sub { padding: 4px 16px 6px; border-radius: 4px; background: rgba(0, 0, 0, .72); }
  .next.low { top: auto; bottom: 60px; }
  .note { margin: 26px 0 0; font: 500 26px/1.4 'Inter'; color: rgba(255, 255, 255, .7); }
  table.tx { font-size: 26px; } table.tx td { padding: 7px 0; }
  .card td { padding: 12px 0; }
  /* the hook: a big headline over the opening shot, a soft dark wash on its side so it reads over any frame */
  .hookwrap { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; padding: 0 0 60px 120px;
    background: linear-gradient(90deg, rgba(4, 6, 12, .8) 0%, rgba(4, 6, 12, .5) 42%, rgba(4, 6, 12, 0) 72%); }
  .hookwrap h1 { margin: 0; font: 400 124px/0.95 'Bebas Neue'; letter-spacing: .01em; text-shadow: 0 4px 24px rgba(0, 0, 0, .6); }
  .hookwrap p { margin: 28px 0 0; font: 600 36px 'Inter'; color: rgba(255, 255, 255, .86); }
  /* chapter title: where we are in the round, and the contract call behind it */
  .chap { position: absolute; left: 56px; top: 280px; padding: 16px 34px 18px 22px; border-left: 6px solid #ffcf4a;
    background: linear-gradient(90deg, rgba(5, 7, 12, .9), rgba(5, 7, 12, .7) 75%, rgba(5, 7, 12, 0)); }
  .chap small { display: block; font: 700 18px 'Inter'; letter-spacing: .2em; text-transform: uppercase; color: #ffcf4a; }
  .chap h3 { margin: 2px 0 6px; font: 400 80px/1 'Bebas Neue'; letter-spacing: .015em; }
  .chap code { font: 400 24px 'JetBrains Mono'; color: #9ec5ff; }
  .chap p { margin: 10px 0 0; max-width: 560px; font: 500 25px/1.35 'Inter'; color: rgba(255, 255, 255, .85); }
  /* what the police see next to what only the player sees: the whole point of FHE, in two rows */
  .see { position: absolute; right: 56px; top: 300px; width: 470px; border-radius: 6px; overflow: hidden; background: rgba(5, 7, 12, .88);
    box-shadow: 0 10px 40px rgba(0, 0, 0, .5); font: 600 30px/1.2 'Inter'; }
  .see.left { right: auto; left: 56px; }
  .see > div { padding: 14px 22px 16px; }
  .see small { display: block; margin-bottom: 6px; font: 700 15px 'Inter'; letter-spacing: .16em; text-transform: uppercase; }
  .see .pol { border-left: 6px solid #ff7a66; } .see .pol small { color: #ff9a8a; }
  .see .you { border-left: 6px solid #ffcf4a; background: rgba(255, 207, 74, .08); } .see .you small { color: #ffcf4a; }
  .label { position: absolute; padding: 6px 14px; border-radius: 4px; background: #ffcf4a; color: #0a0d14; font: 700 24px 'Inter'; letter-spacing: .04em; }
  /* letterboxed cinematics: the subtitle sits in the black band under the picture, clear of the game's captions */
  .subwrap.bar { bottom: 22px; }
  .chip { position: absolute; right: 48px; bottom: 150px; padding: 6px 12px; background: rgba(0, 0, 0, .62); color: rgba(255, 255, 255, .82);
    font: 600 17px 'Inter'; letter-spacing: .1em; text-transform: uppercase; border-right: 3px solid #ff7a66; }
  .foot { position: absolute; left: 140px; right: 140px; bottom: 70px; font: 500 26px 'Barlow Condensed'; color: rgba(255, 255, 255, .62); }
</style>`;

/** Render each { file, html } to a 1920×1080 PNG; transparent where the page has no background. */
/** Returns, for items with a `rect` selector, that element's box in page pixels (keyed by file). */
export async function renderStills(items, { width = 1920, height = 1080 } = {}) {
  const { browser, page } = await launch({ width, height, headed: false });
  const rects = {};
  for (const it of items) {
    // a file page, so the local font files may load (setContent pages can't read file:// URLs)
    const tmp = join(dirname(it.file), '_still.html');
    writeFileSync(tmp, `<!doctype html><html><head>${HEAD}</head><body>${it.html}</body></html>`);
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    if (it.rect) rects[it.file] = await page.$eval(it.rect, e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    await page.screenshot({ path: it.file, omitBackground: true, type: 'png' });
  }
  await browser.close();
  return rects;
}

/**
 * Render moving scenes: each { dir, html, dur, t0? } page defines window.at(t), which draws the frame at t seconds;
 * every frame becomes dir/0000.png (transparent where the page has no background), at `fps` frames a second.
 */
export async function renderSeqs(items, { fps = 60, width = 1920, height = 1080 } = {}) {
  const { mkdirSync, rmSync } = await import('node:fs');
  const { browser, page } = await launch({ width, height, headed: false });
  for (const it of items) {
    rmSync(it.dir, { recursive: true, force: true }); mkdirSync(it.dir, { recursive: true });
    const tmp = join(it.dir, '_seq.html');
    writeFileSync(tmp, `<!doctype html><html><head>${HEAD}</head><body>${it.html}</body></html>`);
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const n = Math.max(1, Math.round(it.dur * fps));
    for (let i = 0; i < n; i++) {
      await page.evaluate(t => window.at(t), (it.t0 ?? 0) + i / fps);
      await page.screenshot({ path: join(it.dir, `${String(i).padStart(4, '0')}.png`), omitBackground: true, type: 'png' });
    }
  }
  await browser.close();
}
