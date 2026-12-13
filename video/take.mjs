// One take of the pitch footage: plays a whole heist like a thinking player and records each moment as its own
// clip in work/<take>/clips. Chain waits are never recorded, so they are cut, not sped up.
//   node take.mjs [onchain|practice] [take-name]      (dev server on :5180, FUEL_KEY set for onchain)
import { launch, film, encode, sleep } from './rec.mjs';
import { installPilot } from './pilot.mjs';
import { mkdirSync, writeFileSync, appendFileSync, existsSync, rmSync } from 'node:fs';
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
page.on('error', e => log('PAGE CRASH', e.message));
page.on('console', m => { if (m.type() === 'error') log('console.error', m.text().slice(0, 200)); });

let clipNo = 0;
/** Shots recorded in real time run at Medium (about 40 fps here); filmed shots at High (frame rate doesn't matter). */
let quality = '';
async function useQuality(q) {
  if (q === quality) return;
  quality = q;
  await page.evaluate(q => { window.__game.getState().setQuality(q); window.__fullRes?.(); }, q);
  await sleep(1200); // let the shaders settle before filming
}

/**
 * A shot filmed frame by frame on the virtual clock: a true 60 fps of the scene and the UI alike. `events` are
 * [seconds, fn] (key presses, clicks) at their moment in the shot; `until` ends it `ms` after a condition holds.
 */
async function shot(name, { ms = 4000, events = [], until, max = 90000, note = '' } = {}) {
  await useQuality('high');
  const id = `${String(++clipNo).padStart(2, '0')}-${name}`;
  let stop;
  if (until) {
    await page.evaluate(() => { window.__lt = 0; });
    stop = new Function(`return (${until.toString()})() ? (window.__lt ||= performance.now(), performance.now() - window.__lt >= ${ms}) : (window.__lt && performance.now() - window.__lt >= ${ms})`);
  }
  const f = await film(page, join(dir, 'clips', id), { frames: Math.round((ms / 1000) * 60), until: stop, maxFrames: Math.round((max / 1000) * 60), events });
  appendFileSync(markers, JSON.stringify({ clip: id, note, seconds: +(f.length / 60).toFixed(1), frames: f.length, filmed: true, at: new Date().toISOString() }) + '\n');
  log('shot', id, `${(f.length / 60).toFixed(1)} s at 60 fps`, note);
  return id;
}
/** A 3D shot filmed frame by frame (a perfect 60 fps at High quality, however slowly this machine renders). */
async function filmShot(name, { frames = 240, until, maxFrames, note = '', hold, skim } = {}) {
  await useQuality('high');
  const id = `${String(++clipNo).padStart(2, '0')}-${name}`;
  if (hold) await page.keyboard.down(hold);
  const f = await film(page, join(dir, 'clips', id), { frames, until, maxFrames, vclock: false, skim }); // the scene alone, as in every take before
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
        if (g().pings.some(p => p.r === r && p.c === c) || world.PLAZA.has(`${r}-${c}`)) continue; // the Étoile has no street to park on
        const near = cand.filter(i => logic.manh(r, c, world.VAULTS[i].r, world.VAULTS[i].c) <= logic.NEAR_BLOCKS).length;
        const worst = Math.max(near, cand.length - near), dist = Math.hypot(c * world.CELL + 15 - rt.cx, r * world.CELL + 15 - rt.cz);
        if (!best || worst < best.worst || (worst === best.worst && dist < best.dist)) best = { r, c, worst, dist };
      }
      return best;
    },
    /** stand on the street at a cell's north-west corner, facing south along the street */
    goCell(r, c) { put(c * world.CELL + 2, r * world.CELL + 2, 0); },
    cellCenter: (r, c) => world.cellCenter(r, c),
    informantSpot(id) { const i = world.INFORMANTS.find(x => x.id === id); return { x: i.x + Math.sin(i.heading) * 2.2, z: i.z + Math.cos(i.heading) * 2.2, face: i.heading + Math.PI }; },
    safeSpot(vi) { const v = world.VAULTS[vi], d = obj.vaultDoor(v), c = world.cellCenter(v.r, v.c); return { x: d.x, z: d.z, face: Math.atan2(c.x - d.x, c.z - d.z) }; },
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
    /** Margot's east-or-west answer still splits the targets left */
    eastSplits() { const c = window.__dir.candidates().map(i => world.VAULTS[i].c >= 4); return c.includes(true) && c.includes(false); },
  };
});
await installPilot(page);
log('helpers ready');

// ------------------------------------------------------------ the take

/** Travel like a player: on foot when it's close, else to the car, drive, park just past the spot and walk back. */
async function travel(name, spot, note, nearCheck) {
  await page.evaluate(p => {
    const rt = window.__rt, P = window.__pilot, on = rt.mode === 'walk' ? { x: rt.px, z: rt.pz } : { x: rt.cx, z: rt.cz };
    if (rt.mode === 'walk' && Math.hypot(p.x - on.x, p.z - on.z) < 30) P.run({ walk: [p], round: true, face: p.face });
    else P.run(...(rt.mode === 'walk' ? [{ enterCar: true }] : []), { drive: p, before: -8 }, { exitCar: true }, { walk: [p], round: true, face: p.face });
  }, spot);
  await filmShot(name, { until: () => window.__pilot.done, maxFrames: 5000, note, skim: { head: 300, when: () => window.__pilot.left > 50 } });
  if (!(await state(nearCheck))) { log('travel fell short, placing him at', name); await page.evaluate(p => { const rt = window.__rt; rt.mode = 'walk'; rt.px = p.x; rt.pz = p.z; rt.ph = p.face; rt.camYaw = p.face; }, spot); await sleep(800); }
}

await sleep(2500);
if (process.env.REUSE_INTRO) {
  // the title, How to play, the click and the briefing don't depend on the round: copy them from an earlier take,
  // so this round's 30 minutes start with the city
  const from = join('work', process.env.REUSE_INTRO, 'clips');
  for (const f of (await import('node:fs')).readdirSync(from).filter(f => /^0[1-4]-.*\.mp4$/.test(f))) (await import('node:fs')).copyFileSync(join(from, f), join(dir, 'clips', f));
  clipNo = 4;
  await click(mode === 'onchain' ? 'play onchain' : 'practice');
  await waitFor(() => window.__game.getState().phase === 'explore', 120000, 'into the briefing');
  await sleep(1500);
  await page.evaluate(() => window.__game.getState().endPrologue());
} else {
  await shot('title', { ms: 9000, note: 'title screen, night-time Paris, the Zama screen at the Arc' });
  await shot('howto', {
    ms: 12000, note: 'How to play: the scan scene (the police see a scan, never its answer)',
    events: [[0, () => click('how to play')], [0.3, () => page.keyboard.press('Digit2')]],
  });
  await page.keyboard.press('Escape');
  await sleep(600);

  await shot('play', {
    ms: 7000, note: mode === 'onchain' ? 'Play onchain: node, burner wallet, getaway fuel' : 'Practice',
    events: [[0, () => click(mode === 'onchain' ? 'play onchain' : 'practice')]],
  });
  await waitFor(() => window.__game.getState().phase === 'explore', 120000, 'into the briefing');
  await filmShot('briefing', { until: () => window.__game.getState().camMode !== 'prologue', maxFrames: process.env.QUICK ? 180 : 6600, note: 'the briefing, whole: Paris, the cargo plane, the convoy, the Boss' });
  if (await state(() => window.__game.getState().camMode === 'prologue')) await page.evaluate(() => window.__game.getState().endPrologue());
}
await shot('arrive', { ms: 1200, until: () => window.__game.getState().phoneOpen, max: 20000, note: 'the camera drops into the city; startSolo is sent' });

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

// scans where they split the remaining targets best: two, then Margot when her answer still splits, then a third
async function scanAt(k) {
  const cand = await state(() => window.__dir.candidates());
  if (cand.length <= 1) return;
  const cell = await state(() => window.__dir.bestScan());
  await page.evaluate(({ r, c }) => { const p = window.__dir.cellCenter(r, c); window.__pilot.run(...(window.__rt.mode === 'walk' ? [{ enterCar: true }] : []), { drive: p }); }, cell);
  await filmShot(`drive-${k}`, { until: () => window.__pilot.done, maxFrames: 4000, skim: { head: 300, when: () => window.__pilot.left > 50 }, note: `${k === 1 ? 'to the car, then ' : ''}driving to the scan spot (${cand.length} targets left)` });
  await shot(`scan-${k}`, { ms: 3500, note: 'scan: cell encrypted in the browser, distance computed on ciphertext', events: [[0, () => page.keyboard.press('KeyQ')]] });
  await waitFor(k => window.__game.getState().pings.length >= k && !window.__game.getState().scanning, 600000, `scan ${k} answer`, k);
  await shot(`scan-${k}-answer`, { ms: 3600, note: 'the answer, decrypted for the player alone' });
}
await scanAt(1);
await scanAt(2);

// Margot: east or west
if (await state(() => window.__dir.eastSplits())) {
  await travel('to-margot', await state(() => window.__dir.informantSpot('bartender')), 'to Margot at the café', () => window.__near?.npc === 'bartender');
  await sleep(500);
  await page.keyboard.press('KeyE');
  await sleep(500);
  await shot('tip-ask', { ms: 4500, note: 'Margot: is the gold on the east side? (pay 500)', events: [[1.8, () => click('pay €500')]] });
  await waitFor(() => window.__game.getState().intel.length >= 1 && !window.__game.getState().jobs.length, 600000, 'tip answer');
  await shot('tip-answer', { ms: 5000, note: 'her answer, typed out' });
  await page.keyboard.press('Escape');
}
await scanAt(3);

const cand = await state(() => window.__dir.candidates());
const target = cand[0];
log('candidates', cand, '→ target', target, await state(vi => window.__dir.vaultName(vi), target));

// Pip: is the getaway exit clear?
let route = await state(vi => window.__dir.route(vi), target);
const exitIdx = await state(r => window.__dir.exitOfRoute(r), route);
const tipsBefore = await state(() => window.__game.getState().intel.length);
await travel('to-pip', await state(() => window.__dir.informantSpot('kid')), 'to Pip by the bank', () => window.__near?.npc === 'kid');
await sleep(500);
await page.keyboard.press('KeyE');
await sleep(500);
await shot('kid-ask', {
  ms: 4500, note: 'Pip: is there a roadblock by our exit?', events: [
    [1.2, () => page.evaluate(i => [...document.querySelectorAll('.row button')][i]?.click(), exitIdx)],
    [1.8, () => click('pay €500')],
  ],
});
await waitFor(n => window.__game.getState().intel.length > n && !window.__game.getState().jobs.length, 600000, 'kid answer', tipsBefore);
await shot('kid-answer', { ms: 4500, note: 'his answer' });
await page.keyboard.press('Escape');
route = await state(vi => window.__dir.route(vi), target); // re-plan around a hot exit

await shot('casebook', { ms: 4600, note: 'casebook: targets ruled out, and what the police see', events: [[0, () => page.keyboard.press('KeyC')]] });
await page.keyboard.press('KeyC');

// the safe: Mastermind against a code that is never decrypted
await travel('to-safe', await state(vi => window.__dir.safeSpot(vi), target), 'to the safe door', () => window.__near?.vault !== null && window.__near?.vault !== undefined);
await sleep(500);
await page.keyboard.press('KeyE');
await sleep(600);
for (let k = 1; k <= 7; k++) {
  const done = await state(vi => window.__game.getState().cracked.includes(vi) || window.__game.getState().lockedOut.includes(vi), target);
  if (done) break;
  const guess = await state(vi => window.__dir.nextGuess(vi), target);
  await shot(`safe-${k}`, {
    ms: 2300, note: `guess ${guess.join(' ')}`, events: [
      ...guess.map((d, i) => [i * 0.26, () => page.keyboard.press(`Digit${d}`)]),
      [1.08, () => page.keyboard.press('Enter')],
    ],
  });
  await waitFor(([k, vi]) => (window.__game.getState().lockTries[vi] ?? []).length >= k && !window.__game.getState().busy, 600000, `safe guess ${k}`, [k, target]);
  await shot(`safe-${k}-answer`, { ms: 2800, note: 'pegs: right place / wrong place, decrypted for the player' });
}
const opened = await state(vi => window.__game.getState().cracked.includes(vi), target);
log('safe', opened ? 'OPEN' : 'still shut');
await page.keyboard.press('Escape');

// the plan and the heist
await page.evaluate(({ vi, route }) => { const g = window.__game.getState(); g.setPlan(vi, route); g.openPlan(); }, { vi: target, route });
await sleep(800);
await shot('plan', { ms: 4200, note: `the plan: ${route.length} cells to the exit, encrypted before it leaves the browser`, events: [[2.5, () => click('encrypt')]] });
await waitFor(() => window.__game.getState().phase === 'reveal', 900000, 'resolved and finalized onchain');
await filmShot('heist', { until: () => window.__game.getState().resultOpen, maxFrames: 9000, note: 'the getaway, decided on ciphertext' });
await shot('result', { ms: 6000, note: 'result, stars, the haul in HeistGold' });
await shot('verify', { ms: 6500, note: 'Verify this round: every secret revealed, recomputed in the browser', events: [[0, () => click('verify this round')]] });

const out = await state(() => { const g = window.__game.getState(), r = g.revealed; return { timeAtCommit: g.timeAtCommit, outcome: r?.outcome, gold: r?.gold, target: r?.target, haul: r?.haul, bars: r?.bars, pings: g.pings, intel: g.intel, tries: g.lockTries, txs: g.client.txs.map(t => `${t.fn} ${t.hash}`) }; });
writeFileSync(join(dir, 'round.json'), JSON.stringify(out, null, 1));
log('round', JSON.stringify(out));
await browser.close();

// encode every clip
for (const id of (await import('node:fs')).readdirSync(join(dir, 'clips')).filter(f => !f.endsWith('.mp4')).sort()) {
  const mp4 = join(dir, 'clips', `${id}.mp4`);
  if (!existsSync(mp4)) encode(join(dir, 'clips', id), mp4);
  // the frames are only a step on the way: drop them once the clip exists (a take is tens of GB of JPEGs)
  if (existsSync(mp4) && !process.env.KEEP_FRAMES) rmSync(join(dir, 'clips', id), { recursive: true, force: true });
}
log('encoded', take);
