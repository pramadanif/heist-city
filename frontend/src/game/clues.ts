// What the player's decrypted clues mean, in words: which targets each clue rules out and why, which cells a scan
// result covers, and how a finished round scores. Pure functions over what the browser already knows.
import { bucket, manh, type Heat, type Intel, type Outcome, type Ping } from './logic';
import { VAULTS } from './world';

export const INFORMANT_NAMES = { bartender: 'Margot', cabbie: 'Didier', kid: 'Pip' } as const;

/** Why a target is still possible, or the first clue that rules it out. */
export function vaultStatus(vi: number, pings: Ping[], intel: Intel[]): { possible: boolean; reason: string } {
  const v = VAULTS[vi];
  for (let k = 0; k < pings.length; k++) {
    const p = pings[k], d = manh(p.r, p.c, v.r, v.c);
    if (bucket(d) !== p.result) return { possible: false, reason: `Scan ${k + 1} read ${p.result.toLowerCase()}, and this is ${d} block${d === 1 ? '' : 's'} from it` };
  }
  for (const it of intel) if (it.kind === 'bartender' && (v.c >= 4) !== it.answer) {
    return { possible: false, reason: `${INFORMANT_NAMES.bartender}: the gold is on the ${it.answer ? 'east' : 'west'} side` };
  }
  return { possible: true, reason: pings.length || intel.some(i => i.kind === 'bartender') ? 'Fits every clue so far' : 'No clue about it yet' };
}

export const possibleVaults = (pings: Ping[], intel: Intel[]) => VAULTS.map((_, i) => vaultStatus(i, pings, intel).possible);

/** The cells (row-major index) a scan result says the gold could be in: the ring of blocks at that distance. */
export function scanBand(r: number, c: number, result: Heat): number[] {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) if (bucket(manh(r, c, i >> 3, i & 7)) === result) out.push(i);
  return out;
}

/** Seconds that must remain on the 5:00 clock for the speed star: the job done inside three minutes. */
export const FAST_LEFT = 120;

export interface Score { stars: number; total: number; rank: string; parts: { label: string; value: number }[] }

/**
 * Three stars: get out without being caught, take the right target, and finish fast (inside 3:00 of the 5:00).
 * The score adds the loot, a getaway bonus, the seconds left on the clock and the cash you didn't spend.
 */
export function scoreRound(outcome: Outcome, secondsLeft: number, cashLeft: number): Score {
  const escaped = outcome !== 'busted', gold = outcome === 'escape', fast = escaped && secondsLeft >= FAST_LEFT;
  const parts = [
    { label: 'Your cut of the gold', value: gold ? 1_200_000 : 0 },
    { label: 'Clean getaway', value: escaped ? 300_000 : 0 },
    { label: 'Time left', value: escaped ? Math.max(0, Math.round(secondsLeft)) * 1_000 : 0 },
    { label: 'Cash kept', value: escaped ? cashLeft * 100 : 0 },
  ];
  const stars = Number(escaped) + Number(gold) + Number(fast && gold);
  const rank = gold && fast ? 'Mastermind' : gold ? 'Professional' : escaped ? 'Wrong door' : 'Busted';
  return { stars, total: parts.reduce((s, p) => s + p.value, 0), rank, parts };
}

const BEST_KEY = 'heist.best';
export function bestScore(): number { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } }
/** Saves the score if it beats the best; returns true when it does. */
export function recordScore(total: number): boolean {
  const best = bestScore();
  if (total <= best) return false;
  try { localStorage.setItem(BEST_KEY, String(total)); } catch { /* storage unavailable */ }
  return true;
}
