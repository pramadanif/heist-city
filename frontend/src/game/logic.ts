// Pure game rules. These mirror what HeistCity.sol computes homomorphically, so the
// browser can re-verify a finalized round and the planner can reason over decrypted tips.
import { EXITS, N, VAULTS, exitAt, cellOf, idx } from './world';

/** What a scan says: the gold is near (within 3 blocks) or far. One comparison on ciphertext, about one bit. */
export type Heat = 'NEAR' | 'FAR';
export interface Ping { r: number; c: number; result: Heat }
export type Intel =
  | { kind: 'bartender'; answer: boolean }
  | { kind: 'cabbie'; answer: boolean }
  | { kind: 'kid'; answer: boolean; exit: number };
export type Outcome = 'escape' | 'busted' | 'empty';

export const manh = (r1: number, c1: number, r2: number, c2: number) => Math.abs(r1 - r2) + Math.abs(c1 - c2);
export const NEAR_BLOCKS = 3;
export const bucket = (d: number): Heat => (d <= NEAR_BLOCKS ? 'NEAR' : 'FAR');

export function pingResult(r: number, c: number, gold: number): Heat {
  const v = VAULTS[gold];
  return bucket(manh(r, c, v.r, v.c));
}

export function informantAnswer(kind: Intel['kind'], gold: number, roadblocks: number[], exit = 0): boolean {
  if (kind === 'bartender') return VAULTS[gold].c >= 4;
  if (kind === 'cabbie') return roadblocks.some(i => cellOf(i).r < 4);
  const e = EXITS[exit];
  return roadblocks.some(i => manh(cellOf(i).r, cellOf(i).c, e.r, e.c) <= 1);
}

export function vaultFeasible(vi: number, pings: Ping[], intel: Intel[]): boolean {
  const v = VAULTS[vi];
  for (const p of pings) if (bucket(manh(p.r, p.c, v.r, v.c)) !== p.result) return false;
  for (const it of intel) if (it.kind === 'bartender' && (v.c >= 4) !== it.answer) return false;
  return true;
}

export type Risk = 'risky' | 'safe' | '';
export function cellRisk(r: number, c: number, intel: Intel[]): Risk {
  let risky = false, safe = false;
  for (const it of intel) {
    if (it.kind === 'cabbie') {
      if (r < 4) { if (it.answer) risky = true; else safe = true; }
      else if (!it.answer) risky = true;
    }
    if (it.kind === 'kid') {
      const e = EXITS[it.exit];
      if (manh(r, c, e.r, e.c) <= 1) { if (it.answer) risky = true; else safe = true; }
    }
  }
  return risky ? 'risky' : safe ? 'safe' : '';
}

export const MAX_ROUTE = 8;
const adjacent = (a: number, b: number) => manh(a >> 3, a & 7, b >> 3, b & 7) === 1;
const isExitCell = (i: number) => exitAt(i >> 3, i & 7) >= 0;

export function nextCells(target: number | null, route: number[]): number[] {
  if (target === null || route.length >= MAX_ROUTE) return [];
  const t = idx(VAULTS[target].r, VAULTS[target].c);
  const last = route.length ? route[route.length - 1] : t;
  if (route.length && isExitCell(last)) return [];
  const out: number[] = [];
  for (let i = 0; i < 64; i++) if (i !== t && !route.includes(i) && adjacent(i, last)) out.push(i);
  return out;
}

export function routeValid(target: number | null, route: number[]): boolean {
  if (target === null || route.length === 0 || route.length > MAX_ROUTE) return false;
  let prev = idx(VAULTS[target].r, VAULTS[target].c);
  // every cell on the board (HeistCity.sol: a cell past 63 would read as a row under the map), each touching the last
  for (const cell of route) { if (cell < 0 || cell >= N * N || !adjacent(prev, cell)) return false; prev = cell; }
  // no rule against revisiting a cell, same as HeistCity.sol; the planner (nextCells) never offers one anyway
  return isExitCell(route[route.length - 1]);
}

/** The outcome by HeistCity.sol's rules: `opened` is whether the target's safe was open (only an open safe pays). */
export function resolveOutcome(target: number, route: number[], gold: number, roadblocks: number[], opened = true) {
  // The contract treats an invalid route as caught, so a malformed plan can never win.
  const valid = routeValid(target, route);
  const caughtAt = valid ? route.findIndex(c => roadblocks.includes(c)) : 0;
  const caught = caughtAt >= 0;
  const success = target === gold && opened && !caught;
  const outcome: Outcome = caught ? 'busted' : success ? 'escape' : 'empty';
  return { caught, caughtAt, success, outcome };
}

/**
 * The cheapest legal getaway from the target to any exit (at most MAX_ROUTE cells), steering around cells the
 * player's own decrypted tips mark as risky. Runs in the browser on what the player already knows.
 */
export function suggestRoute(target: number, intel: Intel[]): number[] {
  const start = idx(VAULTS[target].r, VAULTS[target].c);
  const weight = (i: number) => { const r = cellRisk(i >> 3, i & 7, intel); return r === 'risky' ? 12 : r === 'safe' ? 0.6 : 1; };
  type Node = { cell: number; cost: number; path: number[] };
  const open: Node[] = [{ cell: start, cost: 0, path: [] }];
  const best = new Map<string, number>();
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const n = open.shift()!;
    if (n.path.length && isExitCell(n.cell)) return n.path;
    if (n.path.length >= MAX_ROUTE) continue;
    for (let i = 0; i < 64; i++) {
      if (i === start || n.path.includes(i) || !adjacent(i, n.cell)) continue;
      const cost = n.cost + weight(i), key = `${i}:${n.path.length + 1}`;
      if ((best.get(key) ?? Infinity) <= cost) continue;
      best.set(key, cost);
      open.push({ cell: i, cost, path: [...n.path, i] });
    }
  }
  return [];
}
