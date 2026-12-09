// What the player should do next, and where. Drives the objective banner, the GPS line and the marker.
import { focus } from './runtime';
import { TUTORIAL } from './tutorial';
import { BLOCK, INFORMANTS, VAULTS, cellCenter, type Vault } from './world';
import { vaultFeasible } from './logic';
import { LOCK } from './lock';
import type { useGame } from './store';

type State = ReturnType<typeof useGame.getState>;
export interface Point { x: number; z: number }
export interface Objective { title: string; hint: string; keys?: string; target?: Point; place?: string }

/** The pavement in front of a vault's door, still inside its cell so a ping there scans the vault. */
export function vaultDoor(v: Vault): Point {
  const c = cellCenter(v.r, v.c), o = BLOCK / 2 + 1.5;
  return v.front === 'W' ? { x: c.x - o, z: c.z } : v.front === 'E' ? { x: c.x + o, z: c.z } : v.front === 'N' ? { x: c.x, z: c.z - o } : { x: c.x, z: c.z + o };
}

function nearest<T extends Point>(list: T[]): T | undefined {
  const f = focus();
  return list.reduce<T | undefined>((best, p) => (!best || Math.hypot(p.x - f.x, p.z - f.z) < Math.hypot(best.x - f.x, best.z - f.z) ? p : best), undefined);
}

/** The guide keeps pointing at the place it chose while that place still makes sense, instead of switching to
 *  whatever is nearest as the player walks past other buildings. */
let held: string | null = null;
function steady<T extends Point & { name: string }>(list: T[]): T | undefined {
  const kept = list.find(p => p.name === held);
  const pick = kept ?? nearest(list);
  held = pick?.name ?? null;
  return pick;
}

export function objective(s: State): Objective | null {
  if (s.tutorial) {
    const st = TUTORIAL[s.tutStep];
    return st && s.phase === 'explore' ? { title: st.title, hint: st.text, keys: st.keys, target: st.mark } : null;
  }
  if (s.phase !== 'explore' || !s.sealed) return null;
  // the moment only one target still fits the tips, stop searching and plan
  const left = VAULTS.filter((_, i) => vaultFeasible(i, s.pings, s.intel));
  const crack = (v: Vault, why: string): Objective => { const d = vaultDoor(v); return { title: 'Open the safe', hint: `${why} Walk to its door and press E, then guess the ${LOCK.digits}-digit code in ${LOCK.tries} tries. The clock keeps running.`, keys: 'E', target: d, place: v.name }; };
  if (left.length === 1 && (s.pings.length || s.intel.length)) {
    const vi = VAULTS.indexOf(left[0]);
    if (!s.cracked.includes(vi) && !s.lockedOut.includes(vi)) return crack(left[0], `Only ${left[0].name} still fits your tips. The gold is there.`);
    return { title: 'Plan the getaway', hint: s.lockedOut.includes(vi) ? `The safe at ${left[0].name} is locked for good. The gold is out of reach: get out clean, or gamble on another open safe.` : `The safe at ${left[0].name} is open. Open the map and plan your escape.`, keys: 'M' };
  }
  const pinged = new Set(s.pings.map(p => `${p.r}-${p.c}`));
  const near = s.pings.some(p => p.result === 'NEAR');
  if (s.pings.length === 0 || (!near && s.pings.length < 3)) {
    // only targets the clues still allow: a ruled-out building is never worth the walk
    const v = steady(left.filter(v => !pinged.has(`${v.r}-${v.c}`)).map(v => ({ ...vaultDoor(v), name: v.name })));
    return s.pings.length === 0
      ? { title: 'Find the gold', hint: 'Follow the gold line to a target and scan it. Only you can read what the scanner says.', keys: 'Q', target: v, place: v?.name }
      : { title: 'Keep scanning', hint: 'Far so far. Near means the gold is within three blocks. Scan somewhere else, but every scan brings another roadblock.', keys: 'Q', target: v, place: v?.name };
  }
  if (s.intel.length === 0) {
    const i = steady(INFORMANTS.filter(i => !s.askedInformants.includes(i.id)).map(i => ({ x: i.x, z: i.z, name: i.name })));
    if (i) return { title: 'Buy a tip', hint: 'Talk to an informant. They check the encrypted roadblocks and the gold for you.', keys: 'E', target: i, place: i.name };
  }
  // no lock open yet: the best suspect's door is the next stop
  if (!s.cracked.length) {
    const v = steady(left.filter(x => !s.lockedOut.includes(VAULTS.indexOf(x))).map(x => ({ ...vaultDoor(x), name: x.name, v: x })));
    if (v) return crack(v.v, `${left.length} targets still fit. Pick the one you trust.`);
  }
  return { title: 'Plan the getaway', hint: 'Open the map, press Plan the heist, pick a target whose safe you opened and draw a route to an exit.', keys: 'M' };
}
