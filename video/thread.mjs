// Stills for the X thread, cut from one take's real frames (work/<take>/thread/src, pulled
// with ffmpeg) and titled in the pitch's own look. 1600×900 for X, 1280×720 for the thumbnail.
//   node thread.mjs <take>   → work/<take>/thread/*.jpg
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderStills } from './cards.mjs';
import { scanCalldata, heistGold } from './scenes.mjs';

const take = process.argv[2] ?? 'take7.noindex', dir = resolve('work', take, 'thread');
const facts = JSON.parse(readFileSync(resolve('work', take, 'facts.json'), 'utf8'));
const round = JSON.parse(readFileSync(resolve('work', take, 'round.json'), 'utf8'));
const tx = fn => round.txs.filter(t => t.startsWith(fn)).map(t => t.split(' ').at(-1)).map(h => `${h.slice(0, 6)}…${h.slice(-4)}`);
const src = f => pathToFileURL(join(dir, 'src', f)).href;

/** a 1920×1080 frame, cropped to [x, y, w, h] and filling a W×H still */
const frame = (f, [x, y, w, h], W = 1600) => {
  const k = W / w;
  return `<div style="position:absolute;inset:0;overflow:hidden;background:#000"><img src="${src(f)}" style="position:absolute;left:${-x * k}px;top:${-y * k}px;width:${1920 * k}px"></div>`;
};
const title = (kicker, head, sub = '') => `<div style="position:absolute;left:0;right:0;bottom:0;padding:120px 64px 44px;background:linear-gradient(0deg,rgba(4,5,9,.94) 0%,rgba(4,5,9,.78) 55%,rgba(4,5,9,0) 100%)">
  <div style="font:700 26px 'JetBrains Mono';color:#ff4d4d;letter-spacing:.08em">${kicker}</div>
  <div style="font:400 96px/0.95 'Bebas Neue';color:#fff;letter-spacing:.015em;margin-top:6px">${head}</div>
  ${sub ? `<div style="font:500 32px/1.35 'Inter';color:rgba(255,255,255,.85);margin-top:12px;max-width:1380px">${sub}</div>` : ''}</div>`;

const stills = [
  { name: '2-scan-calldata', html: `<div style="position:absolute;inset:0;transform:scale(0.8333);transform-origin:0 0;width:1920px;height:1080px">${scanCalldata(facts)}</div>` },
  { name: '3-safe', html: `${frame('safe-5-answer-1.5.png', [480, 300, 960, 540])}${title('STEP 5 · OPEN THE SAFE', 'Mastermind on a code that is never decrypted', `Each guess is scored on ciphertext. Seven misses trip the alarm. This one opened on guess ${facts.tries}.`)}` },
  { name: '4-verify', html: `${frame('verify-5.png', [560, 785, 800, 450])}${title('STEP 8 · VERIFY', 'Verify this round', 'Every secret that decided the night, decrypted under Zama’s KMS signatures and recomputed in your browser.')}` },
  { name: '5-heistgold', html: `<div style="position:absolute;inset:0;transform:scale(0.8333);transform-origin:0 0;width:1920px;height:1080px">${heistGold(facts, { seen: 'The police see' })}</div>` },
  { name: '1-getaway', html: `${frame('heist-14.0.png', [0, 118, 1497, 842])}${title('HEIST CITY · LIVE ON SEPOLIA', 'The police see every move. Not one answer.')}` },
];
await renderStills(stills.map(s => ({ file: join(dir, `${s.name}.png`), html: s.html })), { width: 1600, height: 900 });
for (const s of stills) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, `${s.name}.png`), '-q:v', '3', join(dir, `${s.name}.jpg`)]);
console.log('thread stills →', dir);
