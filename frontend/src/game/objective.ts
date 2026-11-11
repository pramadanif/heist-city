// What the player should do next, and where. Drives the objective banner, the GPS line and the marker.
import { focus } from './runtime';
import { TUTORIAL } from './tutorial';
import { BLOCK, INFORMANTS, VAULTS, cellCenter, type Vault } from './world';
import { vaultFeasible } from './logic';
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

export function objective(s: State): Objective | null {
  if (s.tutorial) {
    const st = TUTORIAL[s.tutStep];
    return st && s.phase === 'explore' ? { title: st.title, hint: st.text, keys: st.keys, target: st.mark } : null;
  }
  if (s.phase !== 'explore' || !s.sealed) return null;
  // the moment only one target still fits the tips, stop searching and plan
  const left = VAULTS.filter((_, i) => vaultFeasible(i, s.pings, s.intel));
  if (left.length === 1 && (s.pings.length || s.intel.length)) return { title: 'Plan the getaway', hint: `Only ${left[0].name} still fits your tips. The gold is there. Open the map and plan your escape.`, keys: 'M' };
  const pinged = new Set(s.pings.map(p => `${p.r}-${p.c}`));
  const hot = s.pings.some(p => p.result === 'HOT');
  if (s.pings.length === 0 || (!hot && s.pings.length < 3)) {
    const v = nearest(VAULTS.filter(v => !pinged.has(`${v.r}-${v.c}`)).map(v => ({ ...vaultDoor(v), name: v.name })));
    return s.pings.length === 0
      ? { title: 'Find the gold', hint: 'Follow the gold line to a target and scan it. Only you can read what the scanner says.', keys: 'Q', target: v, place: v?.name }
      : { title: 'Keep scanning', hint: 'Not hot yet. Hot means the gold is within two blocks. Scan another target.', keys: 'Q', target: v, place: v?.name };
  }
  if (s.intel.length === 0) {
    const i = nearest(INFORMANTS.filter(i => !s.askedInformants.includes(i.id)).map(i => ({ x: i.x, z: i.z, name: i.name })));
    if (i) return { title: 'Buy a tip', hint: 'Talk to an informant. They check the encrypted roadblocks and the gold for you.', keys: 'E', target: i, place: i.name };
  }
  return { title: 'Plan the getaway', hint: 'Open the map, press Plan the heist, pick the target you trust and draw a route to an exit.', keys: 'M' };
}
