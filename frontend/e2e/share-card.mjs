// Render the 1200×630 share card from a real frame of the title scene: night-time Paris, the Arc, the crowd.
//   node e2e/share-card.mjs [url] [out]      (writes public/share.jpg by default)
import puppeteer from 'puppeteer-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? 'public/share.jpg';
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], defaultViewport: { width: 1200, height: 630, deviceScaleFactor: 1 } });
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__game && [...document.querySelectorAll('button')].some(b => b.textContent.toLowerCase().includes('play onchain')), { timeout: 180000 });
await sleep(4000);
await page.evaluate(() => {
  // only the 3D frame: hide the menu and footer, then lay the card's own words over the bottom
  const css = document.createElement('style');
  css.textContent = '.title-col, .title-foot, .title-shade { display: none !important; }';
  document.head.append(css);
  const card = document.createElement('div');
  card.innerHTML = `
    <div style="position:fixed;inset:auto 0 0 0;height:300px;background:linear-gradient(to top, rgba(6,8,14,.92) 30%, rgba(6,8,14,0));"></div>
    <div style="position:fixed;left:0;right:0;bottom:44px;text-align:center;color:#fff;font-family:'Bebas Neue',Impact,sans-serif;">
      <div style="font-size:30px;letter-spacing:.32em;color:#d9b45a;">HEIST CITY</div>
      <div style="font-size:74px;line-height:1;margin-top:6px;">The police see every move. Not one answer.</div>
      <div style="font:600 22px 'Barlow Condensed',sans-serif;letter-spacing:.08em;margin-top:12px;color:rgba(255,255,255,.82);text-transform:uppercase;">
        A night heist in Paris · encrypted onchain with Zama FHE · play in your browser, no wallet</div>
    </div>`;
  document.body.append(card);
});
await sleep(800);
await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
await browser.close();
console.log('wrote', out);
