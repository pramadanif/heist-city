// Each target's safe: a 3-digit code (digits 1 to 8) drawn at random and kept encrypted. A guess is answered
// the way Mastermind answers it: how many digits are right and in the right place, and how many are right but in
// the wrong place. The contract computes both counts on ciphertext and only the player can decrypt them.
export const LOCK = {
  /** digits in a code */
  digits: 3,
  /** digits run 1..8, so each is one FHE.randEuint8(8): unbiased, because 8 is a power of 2 */
  symbols: 8,
  /** guesses before the alarm goes off and the lock seals for good */
  tries: 7,
  /** extra roadblocks the police seal when a lock's alarm goes off */
  alarmRoadblocks: 2,
} as const;

export type Code = number[];
export interface Feedback { exact: number; near: number }
export interface Attempt { guess: Code; exact: number; near: number }

/** Right digit in the right place (exact), and right digit in the wrong place (near), counting repeats once each. */
export function lockFeedback(guess: Code, code: Code): Feedback {
  let exact = 0;
  const g = new Array<number>(LOCK.symbols + 1).fill(0), c = new Array<number>(LOCK.symbols + 1).fill(0);
  for (let i = 0; i < code.length; i++) {
    if (guess[i] === code[i]) exact++;
    else { g[guess[i]]++; c[code[i]]++; }
  }
  let near = 0;
  for (let s = 1; s <= LOCK.symbols; s++) near += Math.min(g[s], c[s]);
  return { exact, near };
}

export const solved = (f: Feedback) => f.exact === LOCK.digits;

/** Every possible code (8³ = 512). */
export const ALL_CODES: Code[] = (() => {
  const out: Code[] = [];
  for (let a = 1; a <= LOCK.symbols; a++) for (let b = 1; b <= LOCK.symbols; b++) for (let c = 1; c <= LOCK.symbols; c++) out.push([a, b, c]);
  return out;
})();

/** The codes that still fit every answer so far: the deduction the player has done. */
export function codesFitting(history: Attempt[]): Code[] {
  return ALL_CODES.filter(code => history.every(h => { const f = lockFeedback(h.guess, code); return f.exact === h.exact && f.near === h.near; }));
}
export const codesLeft = (history: Attempt[]) => codesFitting(history).length;

/**
 * What the answers so far prove, read off the codes that still fit: the digits each wheel can still show, and the
 * digits that must be in the code or can't be. Only the player's own decrypted answers go in, so nothing leaks.
 */
export function lockClues(fits: Code[]) {
  const slots = Array.from({ length: LOCK.digits }, (_, i) => [...new Set(fits.map(c => c[i]))].sort((a, b) => a - b));
  const digit = (d: number) => (!fits.length ? 'maybe' : fits.every(c => c.includes(d)) ? 'in' : fits.some(c => c.includes(d)) ? 'maybe' : 'out');
  return { slots, digit };
}
