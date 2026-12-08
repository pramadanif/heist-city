// Time "Play onchain" → playing from a fresh browser profile, step by step, as a stranger would see it.
//   node e2e/connect.mjs [url] [seconds on the title screen before clicking]   (Chrome from CHROME, default macOS)
// The timeline is recorded inside the page (every game-state change, stamped), so a slow test harness can't skew it.
import puppeteer from 'puppeteer-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const linger = Number(process.argv[3] ?? 0);
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], defaultViewport: { width: 1200, height: 800 } });
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__game && [...document.querySelectorAll('button')].some(b => b.textContent.toLowerCase().includes('play onchain')), { timeout: 180000 });
if (linger) { console.log(`        reading the title screen for ${linger} s`); await sleep(linger * 1000); }

await page.evaluate(() => {
  const t0 = performance.now(), log = (window.__timeline = []);
  let last = '';
  const note = () => {
    const g = window.__game.getState();
    const wallet = document.querySelector('.title-wallet')?.textContent ?? '';
    const step = g.jobs.flatMap(j => j.steps.filter(s => s.state === 'active' || s.state === 'error').map(s => `${j.title}: ${s.l}`)).join(' / ');
    const line = [g.phase === 'start' ? wallet : g.phase, step, g.chainError].filter(Boolean).join(' | ');
    if (line !== last) { log.push([Math.round(performance.now() - t0), line]); last = line; }
    if (g.phase === 'explore' && g.camMode === 'prologue') g.endPrologue(); // skip the briefing like an impatient judge
  };
  window.__game.subscribe(note);
  new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true });
  [...document.querySelectorAll('button')].find(b => b.textContent.toLowerCase().includes('play onchain')).click();
});

const end = Date.now() + 400000;
while (Date.now() < end && !(await page.evaluate(() => window.__game.getState().sealed || !!window.__game.getState().chainError))) await sleep(500);
for (const [t, line] of await page.evaluate(() => window.__timeline)) console.log(`${(t / 1000).toFixed(1).padStart(6)}s  ${line}`);
const info = await page.evaluate(() => { const g = window.__game.getState(); return { sealed: g.sealed, client: g.client.constructor.name, txs: g.client.txs.map(t => t.fn) }; });
console.log(info.sealed ? '        PLAYING: the city is sealed onchain' : '        NOT PLAYING', JSON.stringify(info));
await browser.close();
