// One take of the pitch footage: plays a whole heist like a thinking player and records each moment as its own
// clip in work/<take>/clips. Chain waits are never recorded, so they are cut, not sped up.
//   node take.mjs [onchain|practice] [take-name]      (dev server on :5180, FUEL_KEY set for onchain)
import { launch, record, film, encode, sleep } from './rec.mjs';
import { mkdirSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const mode = process.argv[2] ?? 'practice';
const take = process.argv[3] ?? `${mode}-${new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '')}`;
const url = process.env.URL ?? 'http://localhost:5180/';
const dir = join('work', take);
mkdirSync(join(dir, 'clips'), { recursive: true });
const markers = join(dir, 'markers.jsonl');
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`, ...a);

const { browser, page } = await launch({ profile: join(dir, 'profile') });
page.on('pageerror', e => log('PAGE ERROR', e.message));
page.on('console', m => { if (m.type() === 'error') log('console.error', m.text().slice(0, 200)); });

let clipNo = 0;
/** Record `ms` of footage (or until `until()` is true) as one clip, after running `action`. */
/** Shots recorded in real time run at Medium (about 40 fps here); filmed shots at High (frame rate doesn't matter). */
let quality = '';
async function useQuality(q) {
  if (q === quality) return;
  quality = q;
  await page.evaluate(q => window.__game.getState().setQuality(q), q);
  await sleep(1200); // let the shaders settle before filming
}

async function shot(name, { ms = 4000, action, until, max = 90000, note = '' } = {}) {
  await useQuality('medium');
  const id = `${String(++clipNo).padStart(2, '0')}-${name}`;
  const frames = join(dir, 'clips', id);
  const f0 = await page.evaluate(() => window.__rt.frames);
  const stop = await record(page, frames);
  const start = Date.now();
  if (action) await action();
  if (until) { while (Date.now() - start < max && !(await page.evaluate(until))) await sleep(200); await sleep(ms); }
  else await sleep(ms);
  const f = await stop();
  const secs = (Date.now() - start) / 1000, rendered = (await page.evaluate(() => window.__rt.frames)) - f0;
  appendFileSync(markers, JSON.stringify({ clip: id, note, seconds: +secs.toFixed(1), frames: f.length, at: new Date().toISOString() }) + '\n');
  log('clip', id, `${(f.length / secs).toFixed(0)} fps captured, ${(rendered / secs).toFixed(0)} fps rendered`, note);
  return id;
}
/** A 3D shot filmed frame by frame (a perfect 60 fps at High quality, however slowly this machine renders). */
async function filmShot(name, { frames = 240, until, maxFrames, note = '', hold } = {}) {
  await useQuality('high');
  const id = `${String(++clipNo).padStart(2, '0')}-${name}`;
  if (hold) await page.keyboard.down(hold);
  const f = await film(page, join(dir, 'clips', id), { frames, until, maxFrames });
  if (hold) await page.keyboard.up(hold);
  appendFileSync(markers, JSON.stringify({ clip: id, note, seconds: +(f.length / 60).toFixed(1), frames: f.length, filmed: true, at: new Date().toISOString() }) + '\n');
  log('film', id, `${(f.length / 60).toFixed(1)} s at 60 fps`, note);
  return id;
}
const state = (fn, arg) => page.evaluate(fn, arg);
const waitFor = async (fn, max = 600000, label = '', arg) => {
  const s = Date.now();
  while (!(await page.evaluate(fn, arg))) { if (Date.now() - s > max) throw new Error(`timeout: ${label}`); await sleep(400); }
  log('ready:', label, `(${((Date.now() - s) / 1000).toFixed(0)} s, cut)`);
};
const click = text => page.evaluate(t => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.toLowerCase().includes(t) && !x.disabled);
  b?.click(); return !!b;
}, text);

// ------------------------------------------------------------ page-side helpers (the dev server's own modules)

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__game && window.__game.getState().ready, { timeout: 240000 });
await page.evaluate(async () => {
  const [world, clues, logic, lock, obj] = await Promise.all([
    import('/src/game/world.ts'), import('/src/game/clues.ts'), import('/src/game/logic.ts'), import('/src/game/lock.ts'), import('/src/game/objective.ts'),
  ]);
  const g = () => window.__game.getState(), rt = window.__rt;
  const put = (x, z, heading) => { rt.mode = 'walk'; rt.px = x; rt.pz = z; rt.ph = heading; rt.pSpeed = 0; rt.camYaw = heading; rt.camPitch = 0.2; };
  window.__dir = {
    candidates: () => clues.possibleVaults(g().pings, g().intel).flatMap((ok, i) => (ok ? [i] : [])),
    /** the street cell whose near/far answer splits the remaining targets most evenly */
    bestScan() {
      const cand = window.__dir.candidates();
      let best = null;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (g().pings.some(p => p.r === r && p.c === c)) continue;
        const near = cand.filter(i => logic.manh(r, c, world.VAULTS[i].r, world.VAULTS[i].c) <= logic.NEAR_BLOCKS).length;
        const worst = Math.max(near, cand.length - near);
        if (!best || worst < best.worst) best = { r, c, worst };
      }
      return best;
    },
    /** stand on the street at a cell's north-west corner, facing south along the street */
    goCell(r, c) { put(c * world.CELL + 2, r * world.CELL + 2, 0); },
    goInformant(id) { const i = world.INFORMANTS.find(x => x.id === id); put(i.x + Math.sin(i.heading) * 2.2, i.z + Math.cos(i.heading) * 2.2, i.heading + Math.PI); },
    goSafe(vi) {
      const v = world.VAULTS[vi], d = obj.vaultDoor(v), c = world.cellCenter(v.r, v.c);
      put(d.x, d.z, Math.atan2(c.x - d.x, c.z - d.z));
    },
    /** Knuth-style minimax over the codes that still fit the answers so far */
    nextGuess(vi) {
      const tries = g().lockTries[vi] ?? [];
      const fits = lock.ALL_CODES.filter(code => tries.every(a => { const f = lock.lockFeedback(a.guess, code); return f.exact === a.exact && f.near === a.near; }));
      if (fits.length === 1) return fits[0];
      if (!tries.length) return [1, 1, 2];
      let best = null;
      for (const guess of lock.ALL_CODES) {
        const parts = new Map();
        for (const code of fits) { const f = lock.lockFeedback(guess, code); const k = f.exact * 10 + f.near; parts.set(k, (parts.get(k) ?? 0) + 1); }
        const worst = Math.max(...parts.values()), inFits = fits.some(c => c.join() === guess.join());
        if (!best || worst < best.worst || (worst === best.worst && inFits && !best.inFits)) best = { guess, worst, inFits };
      }
      return best.guess;
    },
    route: (vi, intel) => logic.suggestRoute(vi, intel ?? g().intel),
    exitOfRoute: route => world.EXITS.findIndex(e => e.r * 8 + e.c === route[route.length - 1]),
    vaultName: vi => world.VAULTS[vi].name,
  };
});
log('helpers ready');

// ------------------------------------------------------------ the take

await sleep(2500);
await shot('title', { ms: 6000, note: 'title screen, night-time Paris, the Zama screen at the Arc' });
await shot('howto', {
  ms: 12000, note: 'How to play: the scan scene (the police see a scan, never its answer)',
  action: async () => { await click('how to play'); await sleep(300); await page.keyboard.press('Digit2'); },
});
await page.keyboard.press('Escape');
await sleep(600);

await shot('play', {
  ms: 7000, note: mode === 'onchain' ? 'Play onchain: node, burner wallet, getaway fuel' : 'Practice',
  action: () => click(mode === 'onchain' ? 'play onchain' : 'practice'),
});
await waitFor(() => window.__game.getState().phase === 'explore', 120000, 'into the briefing');
await filmShot('briefing', { until: () => window.__game.getState().camMode !== 'prologue', maxFrames: process.env.QUICK ? 180 : 5400, note: 'the briefing: Paris, the cargo plane, the Boss' });
if (await state(() => window.__game.getState().camMode === 'prologue')) await page.evaluate(() => window.__game.getState().endPrologue());

await waitFor(() => window.__game.getState().phoneOpen, 30000, 'phone brief');
await shot('phone', { ms: 7000, note: 'the Boss texts the job' });
await page.keyboard.press('Enter');
await sleep(600);
await shot('map', { ms: 5000, note: 'this is your city: 8 targets, 4 exits, 3 informants' });
await page.keyboard.press('KeyM');
await sleep(400);
await shot('sealing', { ms: 3500, note: 'startSolo on Sepolia: gold and roadblocks drawn encrypted' });
await waitFor(() => window.__game.getState().sealed, 600000, 'city sealed onchain');
await sleep(500);

// three scans, each where it splits the remaining targets best
for (let k = 1; k <= 3; k++) {
  const cand = await state(() => window.__dir.candidates());
  if (cand.length <= 1) break;
  const cell = await state(() => window.__dir.bestScan());
  await page.evaluate(({ r, c }) => window.__dir.goCell(r, c), cell);
  await sleep(700);
  await filmShot(`walk-${k}`, { frames: 150, hold: 'KeyW', note: `walking to the scan spot (${cand.length} targets left)` });
  await shot(`scan-${k}`, { ms: 4500, note: 'scan: cell encrypted in the browser, distance computed on ciphertext', action: () => page.keyboard.press('KeyQ') });
  await waitFor(k => window.__game.getState().pings.length >= k && !window.__game.getState().scanning, 600000, `scan ${k} answer`, k);
  await shot(`scan-${k}-answer`, { ms: 4000, note: 'the answer, decrypted for the player alone' });
}

// Margot: east or west
if ((await state(() => window.__dir.candidates().length)) > 1) {
  await page.evaluate(() => window.__dir.goInformant('bartender'));
  await sleep(900);
  await page.keyboard.press('KeyE');
  await sleep(500);
  await shot('tip-ask', { ms: 4500, note: 'Margot: is the gold on the east side? (pay 500)', action: async () => { await sleep(1800); await click('pay €500'); } });
  await waitFor(() => window.__game.getState().intel.length >= 1 && !window.__game.getState().jobs.length, 600000, 'tip answer');
  await shot('tip-answer', { ms: 5000, note: 'her answer, typed out' });
  await page.keyboard.press('Escape');
}

const cand = await state(() => window.__dir.candidates());
const target = cand[0];
log('candidates', cand, '→ target', target, await state(vi => window.__dir.vaultName(vi), target));

// Pip: is the getaway exit clear?
let route = await state(vi => window.__dir.route(vi), target);
const exitIdx = await state(r => window.__dir.exitOfRoute(r), route);
const tipsBefore = await state(() => window.__game.getState().intel.length);
await page.evaluate(() => window.__dir.goInformant('kid'));
await sleep(900);
await page.keyboard.press('KeyE');
await sleep(500);
await shot('kid-ask', {
  ms: 4500, note: 'Pip: is there a roadblock by our exit?', action: async () => {
    await sleep(1200);
    await page.evaluate(i => [...document.querySelectorAll('.row button')][i]?.click(), exitIdx);
    await sleep(600); await click('pay €500');
  },
});
await waitFor(n => window.__game.getState().intel.length > n && !window.__game.getState().jobs.length, 600000, 'kid answer', tipsBefore);
await shot('kid-answer', { ms: 4500, note: 'his answer' });
await page.keyboard.press('Escape');
route = await state(vi => window.__dir.route(vi), target); // re-plan around a hot exit

await shot('casebook', { ms: 5500, note: 'casebook: targets ruled out, and what the police see', action: () => page.keyboard.press('KeyC') });
await page.keyboard.press('KeyC');

// the safe: Mastermind against a code that is never decrypted
await page.evaluate(vi => window.__dir.goSafe(vi), target);
await sleep(900);
await page.keyboard.press('KeyE');
await sleep(600);
for (let k = 1; k <= 7; k++) {
  const done = await state(vi => window.__game.getState().cracked.includes(vi) || window.__game.getState().lockedOut.includes(vi), target);
  if (done) break;
  const guess = await state(vi => window.__dir.nextGuess(vi), target);
  await shot(`safe-${k}`, {
    ms: 2500, note: `guess ${guess.join(' ')}`, action: async () => {
      for (const d of guess) { await page.keyboard.press(`Digit${d}`); await sleep(260); }
      await sleep(300); await page.keyboard.press('Enter');
    },
  });
  await waitFor(([k, vi]) => (window.__game.getState().lockTries[vi] ?? []).length >= k && !window.__game.getState().busy, 600000, `safe guess ${k}`, [k, target]);
  await shot(`safe-${k}-answer`, { ms: 3200, note: 'pegs: right place / wrong place, decrypted for the player' });
}
const opened = await state(vi => window.__game.getState().cracked.includes(vi), target);
log('safe', opened ? 'OPEN' : 'still shut');
await page.keyboard.press('Escape');

// the plan and the heist
await page.evaluate(({ vi, route }) => { const g = window.__game.getState(); g.setPlan(vi, route); g.openPlan(); }, { vi: target, route });
await sleep(800);
await shot('plan', { ms: 3500, note: `the plan: ${route.length} cells to the exit, encrypted before it leaves the browser`, action: async () => { await sleep(2500); await click('encrypt'); } });
await waitFor(() => window.__game.getState().phase === 'reveal', 900000, 'resolved and finalized onchain');
await filmShot('heist', { until: () => window.__game.getState().resultOpen, maxFrames: 9000, note: 'the getaway, decided on ciphertext' });
await shot('result', { ms: 6000, note: 'result, stars, the haul in HeistGold' });
await shot('verify', { ms: 6500, note: 'Verify this round: every secret revealed, recomputed in the browser', action: () => click('verify this round') });

const out = await state(() => { const g = window.__game.getState(), r = g.revealed; return { outcome: r?.outcome, gold: r?.gold, target: r?.target, haul: r?.haul, bars: r?.bars, txs: g.client.txs.map(t => `${t.fn} ${t.hash}`) }; });
writeFileSync(join(dir, 'round.json'), JSON.stringify(out, null, 1));
log('round', JSON.stringify(out));
await browser.close();

// encode every clip
for (const id of (await import('node:fs')).readdirSync(join(dir, 'clips')).filter(f => !f.endsWith('.mp4')).sort()) {
  const mp4 = join(dir, 'clips', `${id}.mp4`);
  if (!existsSync(mp4)) encode(join(dir, 'clips', id), mp4);
}
log('encoded', take);
