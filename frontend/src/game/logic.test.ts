import { describe, expect, it } from 'vitest';
import { bucket, cellRisk, informantAnswer, nextCells, pingResult, resolveOutcome, routeValid, suggestRoute, vaultFeasible } from './logic';
import { VAULTS, EXITS, idx } from './world';

const BANK = 0; // A6
const bankRoute = [idx(4, 0)]; // A5 is the Bridge exit, right next to the bank

describe('ping buckets', () => {
  it('maps distances to near (within 3 blocks) and far', () => {
    expect(bucket(0)).toBe('NEAR');
    expect(bucket(3)).toBe('NEAR');
    expect(bucket(4)).toBe('FAR');
    expect(bucket(9)).toBe('FAR');
  });
  it('measures from the gold vault', () => {
    const v = VAULTS[BANK];
    expect(pingResult(v.r, v.c, BANK)).toBe('NEAR');
    expect(pingResult(0, 7, BANK)).toBe('FAR');
  });
});

describe('route rules', () => {
  it('accepts a contiguous route that ends on an exit', () => {
    expect(routeValid(BANK, bankRoute)).toBe(true);
  });
  it('rejects routes that skip cells or stop short of an exit', () => {
    expect(routeValid(BANK, [idx(3, 0)])).toBe(false);
    expect(routeValid(BANK, [idx(6, 0)])).toBe(false);
    expect(routeValid(null, bankRoute)).toBe(false);
  });
  it('rejects a route that dips under the map, as the contract does', () => {
    // rows 8 and up don't exist; without this check such a route would dodge every roadblock
    expect(routeValid(BANK, [idx(6, 0), idx(7, 0), 64, 65, 66, idx(7, 2)])).toBe(false);
  });
  it('offers only neighbours of the route end as next steps', () => {
    const next = nextCells(BANK, []);
    expect(next.sort()).toEqual([idx(4, 0), idx(5, 1), idx(6, 0)].sort());
    expect(nextCells(BANK, bankRoute)).toEqual([]);
  });
});

describe('resolve', () => {
  it('escapes when the vault is right and the route is clear', () => {
    expect(resolveOutcome(BANK, bankRoute, BANK, [idx(0, 0), idx(1, 2), idx(7, 7)]).outcome).toBe('escape');
  });
  it('busts when any route cell is a roadblock', () => {
    const r = resolveOutcome(BANK, bankRoute, BANK, [idx(4, 0), idx(1, 2), idx(7, 7)]);
    expect(r.outcome).toBe('busted');
    expect(r.caughtAt).toBe(0);
  });
  it('returns an empty safe for the wrong vault', () => {
    expect(resolveOutcome(BANK, bankRoute, 1, [idx(0, 0), idx(1, 2), idx(7, 7)]).outcome).toBe('empty');
    // the right target with its safe still shut pays nothing, as onchain
    expect(resolveOutcome(BANK, bankRoute, BANK, [idx(0, 0), idx(1, 2), idx(7, 7)], false).outcome).toBe('empty');
  });
  it('treats an invalid route as caught', () => {
    expect(resolveOutcome(BANK, [idx(0, 0)], BANK, [idx(7, 7), idx(7, 6), idx(7, 5)]).outcome).toBe('busted');
  });
});

describe('informants and deduction', () => {
  it('answers the three questions from secret state', () => {
    expect(informantAnswer('bartender', 1, [])).toBe(true);
    expect(informantAnswer('bartender', BANK, [])).toBe(false);
    expect(informantAnswer('cabbie', 0, [idx(2, 2)])).toBe(true);
    expect(informantAnswer('cabbie', 0, [idx(6, 2)])).toBe(false);
    const pier = EXITS.findIndex(e => e.name === 'Bridge');
    expect(informantAnswer('kid', 0, [idx(4, 1)], pier)).toBe(true);
  });
  it('rules out vaults that contradict decrypted tips', () => {
    const pings = [{ r: 5, c: 0, result: 'NEAR' as const }, { r: 7, c: 0, result: 'NEAR' as const }];
    expect(vaultFeasible(BANK, pings, [])).toBe(true);
    expect(vaultFeasible(1, pings, [])).toBe(false);
    expect(vaultFeasible(BANK, [], [{ kind: 'bartender', answer: true }])).toBe(false);
  });
  it('shades cells by roadblock risk', () => {
    expect(cellRisk(0, 0, [{ kind: 'cabbie', answer: true }])).toBe('risky');
    expect(cellRisk(0, 0, [{ kind: 'cabbie', answer: false }])).toBe('safe');
    expect(cellRisk(7, 7, [])).toBe('');
  });
});

describe('suggestRoute', () => {
  it('finds a valid route from every target', () => {
    for (let v = 0; v < VAULTS.length; v++) expect(routeValid(v, suggestRoute(v, []))).toBe(true);
  });
  it('avoids cells the tips mark as risky', () => {
    const bridge = EXITS.findIndex(e => e.name === 'Bridge');
    const route = suggestRoute(0, [{ kind: 'kid', exit: bridge, answer: true }]);
    expect(routeValid(0, route)).toBe(true);
    expect(route.every(c => cellRisk(c >> 3, c & 7, [{ kind: 'kid', exit: bridge, answer: true }]) !== 'risky')).toBe(true);
  });
});
