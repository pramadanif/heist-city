// Screenshots of the title screen and the briefing, for checking what a judge sees first.
//   node e2e/look.mjs [url] [out-dir]
import puppeteer from 'puppeteer-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? '.';
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], defaultViewport: { width: 1280, height: 720 } });
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__game && [...document.querySelectorAll('button')].some(b => b.textContent.toLowerCase().includes('play onchain')), { timeout: 180000 });
await sleep(3000);
await page.screenshot({ path: `${out}/look-title.jpg`, type: 'jpeg', quality: 80 });
// Practice opens on the briefing (the plane over the Seine) the first time
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().toLowerCase().startsWith('practice')).click());
for (const [i, ms] of [[1, 2500], [2, 4000], [3, 5000]]) { await sleep(ms); await page.screenshot({ path: `${out}/look-brief-${i}.jpg`, type: 'jpeg', quality: 80 }); }
await browser.close();
