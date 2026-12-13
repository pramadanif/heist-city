// Three thumbnail options (1280×720), built from real frames of the game: Paris at night is the hook (Zama is a
// Paris company, and the game is set there), the gold and the chase make it look like something to play.
//   node thumbs.mjs <take>   → work/<take>/thread/thumb-{a,b,c}.png and .jpg
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderStills } from './cards.mjs';

const take = process.argv[2] ?? 'take5.noindex', dir = resolve('work', take, 'thread'), src = f => pathToFileURL(join(dir, 'src', f)).href;
/** a 1920×1080 frame cropped to [x, y, w, h], filling a box of width W */
const img = (f, [x, y, w, h], W, style = '') => {
  const k = W / w;
  return `<div style="position:absolute;overflow:hidden;width:${W}px;height:${Math.round(h * k)}px;${style}"><img src="${src(f)}" style="position:absolute;left:${-x * k}px;top:${-y * k}px;width:${1920 * k}px"></div>`;
};
const css = `<style>
  .big { position:absolute; font:400 132px/0.86 'Bebas Neue'; color:#fff; letter-spacing:.005em; text-shadow:0 6px 28px rgba(0,0,0,.75); }
  .big .g { color:#ffcf4a; }
  .pill { position:absolute; padding:8px 16px; border-radius:6px; background:#ffcf4a; color:#0a0d14; font:800 26px 'Inter'; letter-spacing:.02em; }
  .card { border-radius:14px; border:5px solid #fff; box-shadow:0 14px 40px rgba(0,0,0,.6); }
  .tagline { position:absolute; font:700 30px 'Inter'; color:#fff; text-shadow:0 2px 12px rgba(0,0,0,.8); }
</style>`;

const thumbs = {
  // A: the Eiffel Tower at night, the gold in a card, the money line
  a: `${css}${img('play-0.6.png', [660, 118, 1260, 709], 1280, 'left:0;top:0')}
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(4,6,14,.97) 0%,rgba(4,6,14,.93) 46%,rgba(4,6,14,0) 70%)"></div>
    <div style="position:absolute;left:0;top:290px;width:600px;height:110px;background:#040610"></div>
    <div class="big" style="left:56px;top:56px"><span class="g">€40M in gold</span><br>hidden<br>in Paris</div>
    <div class="pill" style="left:58px;top:420px">ENCRYPTED ONCHAIN · FIND IT</div>
    ${img('heist-2.6.png', [780, 140, 640, 420], 300, 'left:62px;top:486px;transform:rotate(-3deg)').replace('position:absolute;', 'position:absolute;border-radius:12px;border:4px solid #fff;box-shadow:0 12px 30px rgba(0,0,0,.6);')}`,
  // B: the chase at the Arc, the tower in a card, the dare
  b: `${css}${img('heist-15.3.png', [0, 118, 1200, 675], 1280, 'left:0;top:0')}
    <div style="position:absolute;inset:0;background:linear-gradient(0deg,rgba(4,6,14,.9) 0%,rgba(4,6,14,.2) 55%,rgba(4,6,14,.35) 100%)"></div>
    <div class="big" style="left:56px;bottom:116px;font-size:120px">Outrun <span class="g">Paris</span> police</div>
    <div class="tagline" style="left:60px;bottom:64px">They see every move. Not your route.</div>
    ${img('play-0.6.png', [1180, 118, 740, 842], 250, 'right:52px;top:40px;transform:rotate(3deg)').replace('position:absolute;', 'position:absolute;border-radius:12px;border:4px solid #fff;box-shadow:0 12px 30px rgba(0,0,0,.6);')}
    <div class="pill" style="right:60px;top:342px;transform:rotate(3deg)">PARIS · 9:40 PM</div>`,
  // C: split on a diagonal, the Eiffel Tower at night on the left, the open vault full of gold on the right
  c: `${css}${img('play-0.6.png', [1130, 118, 790, 842], 680, 'left:0;top:-4px')}
    <div style="position:absolute;inset:0;clip-path:polygon(52% 0,100% 0,100% 100%,38% 100%)">${img('heist-2.6.png', [140, 118, 1280, 720], 1280, 'left:0;top:0')}</div>
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(4,6,14,.88) 0%,rgba(4,6,14,.55) 36%,rgba(4,6,14,0) 52%)"></div>
    <div style="position:absolute;inset:0;clip-path:polygon(51.6% 0,52.4% 0,38.4% 100%,37.6% 100%);background:#ffcf4a"></div>
    <div class="big" style="left:56px;top:110px">The<br><span class="g">Paris</span><br>gold heist</div>
    <div class="pill" style="left:58px;top:480px">THE POLICE CAN'T SEE IT</div>
    <div class="tagline" style="left:60px;top:546px;font-size:27px;width:470px;line-height:1.35">Every secret encrypted onchain. Play free in your browser.</div>`,
};
await renderStills(Object.entries(thumbs).map(([k, html]) => ({ file: join(dir, `thumb-${k}.png`), html })), { width: 1280, height: 720 });
// the site's share card (1200×630, shown when the link is posted): option B, laid out for the wider frame
const share = `${css}${img('heist-15.3.png', [0, 150, 1200, 630], 1200, 'left:0;top:0')}
    <div style="position:absolute;inset:0;background:linear-gradient(0deg,rgba(4,6,14,.92) 0%,rgba(4,6,14,.2) 55%,rgba(4,6,14,.3) 100%)"></div>
    <div style="position:absolute;left:52px;top:40px;padding:8px 16px;border-radius:6px;background:rgba(4,6,14,.75);color:#fff;font:800 26px 'Inter';letter-spacing:.08em">HEIST CITY <span style="color:#ffcf4a">· LIVE ON SEPOLIA</span></div>
    <div class="big" style="left:52px;bottom:118px;font-size:116px">Outrun <span class="g">Paris</span> police</div>
    <div class="tagline" style="left:56px;bottom:66px">They see every move. Not your route. · Play free in your browser</div>
    ${img('play-0.6.png', [1180, 118, 740, 842], 210, 'right:48px;top:34px;transform:rotate(3deg)').replace('position:absolute;', 'position:absolute;border-radius:12px;border:4px solid #fff;box-shadow:0 12px 30px rgba(0,0,0,.6);')}
    <div class="pill" style="right:54px;top:292px;transform:rotate(3deg);font-size:22px">PARIS · 9:40 PM</div>`;
await renderStills([{ file: join(dir, 'share.png'), html: share }], { width: 1200, height: 630 });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, 'share.png'), '-q:v', '3', join(dir, 'share.jpg')]);
for (const k of Object.keys(thumbs)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, `thumb-${k}.png`), '-q:v', '2', join(dir, `thumb-${k}.jpg`)]);
console.log('thumbnails →', dir);
