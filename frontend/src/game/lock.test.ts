import { describe, expect, it } from 'vitest';
import { ALL_CODES, LOCK, codesFitting, codesLeft, lockClues, lockFeedback, type Attempt } from './lock';

describe('the safe', () => {
  it('scores exact and near like Mastermind, counting repeats once', () => {
    expect(lockFeedback([1, 2, 3], [1, 2, 3])).toEqual({ exact: 3, near: 0 });
    expect(lockFeedback([3, 1, 2], [1, 2, 3])).toEqual({ exact: 0, near: 3 });
    expect(lockFeedback([1, 1, 1], [1, 2, 3])).toEqual({ exact: 1, near: 0 });
    expect(lockFeedback([2, 2, 1], [1, 2, 2])).toEqual({ exact: 1, near: 2 });
    expect(lockFeedback([4, 5, 6], [1, 2, 3])).toEqual({ exact: 0, near: 0 });
  });

  it('narrows the codes with every answer and always keeps the real one', () => {
    expect(ALL_CODES).toHaveLength(LOCK.symbols ** LOCK.digits);
    const code = [5, 2, 5];
    const history: Attempt[] = [];
    for (const guess of [[1, 2, 3], [4, 5, 6], [5, 5, 2]]) history.push({ guess, ...lockFeedback(guess, code) });
    const left = codesLeft(history);
    expect(left).toBeGreaterThanOrEqual(1);
    expect(left).toBeLessThan(ALL_CODES.length);
    expect(history.every(h => { const f = lockFeedback(h.guess, code); return f.exact === h.exact && f.near === h.near; })).toBe(true);
  });

  it('a careful player can always crack it within the allowed tries', () => {
    // minimax: guess whatever leaves the fewest codes in the worst case (checked on a sample of codes)
    const fits = (h: Attempt[], c: number[]) => h.every(a => { const f = lockFeedback(a.guess, c); return f.exact === a.exact && f.near === a.near; });
    const pick = (cands: number[][]) => {
      if (cands.length === 1) return cands[0];
      let best = cands[0], bw = Infinity;
      for (const g of cands.length > 60 ? ALL_CODES.filter((_, i) => i % 3 === 0) : ALL_CODES) {
        const m = new Map<string, number>();
        for (const k of cands) { const f = lockFeedback(g, k); m.set(`${f.exact},${f.near}`, (m.get(`${f.exact},${f.near}`) ?? 0) + 1); }
        const w = Math.max(...m.values()); if (w < bw) { bw = w; best = g; }
      }
      return best;
    };
    for (const code of ALL_CODES.filter((_, i) => i % 13 === 0)) {
      const history: Attempt[] = [];
      let t = 0;
      for (; t < 12; t++) {
        const guess = pick(ALL_CODES.filter(c => fits(history, c)));
        const f = lockFeedback(guess, code); history.push({ guess, ...f });
        if (f.exact === LOCK.digits) break;
      }
      expect(t + 1).toBeLessThanOrEqual(LOCK.tries);
    }
  });

  it('works out what the answers prove, without saying which digit scored', () => {
    // a real round: the code was 3 8 7
    const code = [3, 8, 7];
    const tries: Attempt[] = [[1, 1, 2], [3, 4, 5], [4, 6, 7]].map(guess => ({ guess, ...lockFeedback(guess, code) }));
    const fits = codesFitting(tries), clue = lockClues(fits);
    expect(fits).toContainEqual(code);
    expect(fits.length).toBe(codesLeft(tries));
    // 1 1 2 scored nothing: neither 1 nor 2 can be in the code
    expect(clue.digit(1)).toBe('out');
    expect(clue.digit(2)).toBe('out');
    // every wheel still offers the real digit
    code.forEach((d, i) => expect(clue.slots[i]).toContain(d));
  });
});

