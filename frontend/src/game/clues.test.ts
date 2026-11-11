import { describe, expect, it } from 'vitest';
import { possibleVaults, scanBand, scoreRound, vaultStatus } from './clues';
import { pingResult, vaultFeasible, type Intel, type Ping } from './logic';
import { VAULTS } from './world';

describe('clues', () => {
  it('agrees with vaultFeasible and names the clue that rules a target out', () => {
    const gold = 2, pings: Ping[] = [{ r: 0, c: 0, result: pingResult(0, 0, gold) }, { r: 7, c: 7, result: pingResult(7, 7, gold) }];
    const intel: Intel[] = [{ kind: 'bartender', answer: VAULTS[gold].c >= 4 }];
    VAULTS.forEach((_, i) => expect(vaultStatus(i, pings, intel).possible).toBe(vaultFeasible(i, pings, intel)));
    expect(vaultStatus(gold, pings, intel).possible).toBe(true);
    const out = VAULTS.findIndex((_, i) => !vaultStatus(i, pings, intel).possible);
    expect(vaultStatus(out, pings, intel).reason).toMatch(/Scan|Margot/);
  });

  it('a scan band always contains the gold', () => {
    for (let gold = 0; gold < 8; gold++) for (let i = 0; i < 64; i++) {
      const r = i >> 3, c = i & 7, band = scanBand(r, c, pingResult(r, c, gold));
      expect(band).toContain(VAULTS[gold].r * 8 + VAULTS[gold].c);
    }
    expect(possibleVaults([], []).every(Boolean)).toBe(true);
  });

  it('scores stars and rank', () => {
    expect(scoreRound('escape', 150, 1000)).toMatchObject({ stars: 3, rank: 'Mastermind' });
    expect(scoreRound('escape', 20, 0)).toMatchObject({ stars: 2, rank: 'Professional' });
    expect(scoreRound('empty', 120, 1500)).toMatchObject({ stars: 1, rank: 'Wrong door' });
    expect(scoreRound('busted', 200, 1500)).toMatchObject({ stars: 0, rank: 'Busted', total: 0 });
    expect(scoreRound('escape', 90, 1000)).toMatchObject({ stars: 2 });
    expect(scoreRound('escape', 90, 1000).total).toBe(1_200_000 + 300_000 + 90_000 + 100_000);
  });
});
