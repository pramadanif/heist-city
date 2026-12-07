import { describe, expect, it } from 'vitest';
import { chasePlan, distAt, onRoad, sampleAt } from './chase';
import { suggestRoute } from './logic';
import { ARC, VAULTS } from './world';
import { REVEAL } from './reveal';
import type { Revealed } from '../web3/heistClient';

const rev = (target: number, caught: boolean): Revealed => {
  const route = suggestRoute(target, [])!;
  return { gold: 0, roadblocks: [], target, route, caughtAt: caught ? Math.min(1, route.length - 1) : -1, outcome: caught ? 'busted' : 'escape', handles: { gold: '', roadblocks: [] }, haul: 0, bars: null, opened: true };
};

describe('chase plan', () => {
  for (let t = 0; t < VAULTS.length; t++) for (const caught of [false, true]) it(`${VAULTS[t].short} ${caught ? 'busted' : 'clean'}`, () => {
    const p = chasePlan(rev(t, caught));
    expect(p.arc).not.toBeNull();
    expect(p.arc!.s1 - p.arc!.s0).toBeGreaterThan(55); // at least half a lap of drifting (less the curves in and out)
    expect(p.endAt).toBeLessThanOrEqual(REVEAL.chase);
    for (const s of p.s) { expect(Number.isFinite(s.x + s.z + s.h + s.v + s.t)).toBe(true); expect(s.v).toBeLessThan(45); }
    const mid = sampleAt(p, (p.arc!.s0 + p.arc!.s1) / 2);
    expect(Math.abs(Math.hypot(mid.x - ARC.x, mid.z - ARC.z) - 28.4)).toBeLessThan(1);
    expect(Math.abs(mid.drift)).toBeGreaterThan(0.25);
    expect(distAt(p, REVEAL.chase)).toBeCloseTo(p.len);
    // smooth: the body's rate of turn and the speed never jerk between neighbouring samples (0.5 m apart)
    const yaw = (q: typeof p.s[number]) => q.h + q.drift;
    const turn = (i: number) => Math.atan2(Math.sin(yaw(p.s[i]) - yaw(p.s[i - 1])), Math.cos(yaw(p.s[i]) - yaw(p.s[i - 1])));
    let worst = 0;
    for (let i = 2; i < p.s.length; i++) {
      worst = Math.max(worst, Math.abs(turn(i) - turn(i - 1)));
      expect(Math.abs(p.s[i].v ** 2 - p.s[i - 1].v ** 2)).toBeLessThan(2 * 15 * 0.5 * 1.3); // within the braking limit (and the whole-run time scale)
    }
    expect(worst).toBeLessThan(0.025);
    // on the road: the centre line never strays more than 2.6 m from a street's centre (the kerbs are at 4 m)
    for (const q of p.s) { const r = onRoad(q.x, q.z, 2.6); expect(Math.hypot(r.x - q.x, r.z - q.z)).toBeLessThan(0.05); }
  });
});
