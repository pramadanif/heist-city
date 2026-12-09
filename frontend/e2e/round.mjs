// A whole onchain round in a fresh browser, as a stranger plays it: Play onchain, a scan, a tip and a safe guess in
// flight together, a plan, the getaway, then the result and its verification. Stamps every step.
//   node e2e/round.mjs [url]      (Chrome path from CHROME, default: the macOS install)
import puppeteer from 'puppeteer-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now(), log = m => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s  ${m}`);

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], defaultViewport: { width: 1280, height: 800 } });
const page = await browser.newPage();
page.on('pageerror', e => log('PAGE ERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') log('console.error ' + m.text().slice(0, 200)); });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__game && [...document.querySelectorAll('button')].some(b => b.textContent.toLowerCase().includes('play onchain')), { timeout: 180000 });
await sleep(8000); // a stranger reads the title screen; the keys load meanwhile
const state = fn => page.evaluate(fn);
const until = async (fn, label, max = 600000) => {
  const s = Date.now();
  while (!(await state(fn))) { if (Date.now() - s > max) throw new Error('timeout: ' + label); await sleep(500); }
  log(label);
};

await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.toLowerCase().includes('play onchain')).click());
await until(() => window.__game.getState().phase === 'explore', 'in the city');
await page.evaluate(() => { const g = window.__game.getState(); if (g.camMode === 'prologue') g.endPrologue(); });
await until(() => window.__game.getState().sealed || !!window.__game.getState().chainError, 'city sealed onchain (startSolo)');
await page.evaluate(() => { const g = window.__game.getState(); g.set({ phoneOpen: false, camMode: 'follow', mapOpen: false, mapIntro: false }); });

await page.evaluate(() => { const g = window.__game.getState(); g.ping(5, 0); g.ask('bartender', 0); g.set({ lockOpen: 0 }); g.tryLock([1, 2, 3]); });
log('scan, tip and safe guess sent together');
await until(() => { const g = window.__game.getState(); return (g.pings.length === 1 && g.intel.length === 1 && (g.lockTries[0] ?? []).length === 1 && !g.jobs.length) || (!!g.chainError && !g.jobs.length); }, 'three answers decrypted for this player');

await page.evaluate(() => { const g = window.__game.getState(); g.set({ lockOpen: null }); g.setPlan(0, [32]); g.commit(); });
await until(() => !!window.__game.getState().revealed || (window.__game.getState().phase === 'explore' && !!window.__game.getState().chainError), 'plan committed, resolved and finalized');
await page.evaluate(() => window.__game.getState().skipReveal());
await sleep(1500);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /verify this round/i.test(b.textContent))?.click());
await sleep(800);
const out = await state(() => {
  const g = window.__game.getState(), r = g.revealed;
  return {
    error: g.chainError, scan: g.pings[0]?.result, tip: g.intel[0]?.answer, safe: g.lockTries[0]?.[0],
    outcome: r?.outcome, gold: r?.gold, haul: r?.haul, bars: r?.bars,
    verify: document.querySelector('.verify')?.textContent.includes('Your browser got the same result'),
    txs: g.client.txs.map(t => `${t.fn} ${t.hash}`),
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
process.exitCode = out.error || !out.verify ? 1 : 0;
