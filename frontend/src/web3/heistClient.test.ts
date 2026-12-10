import { describe, expect, it } from 'vitest';
import { MockHeistClient, Phase, heistStepsLeft } from './heistClient';
import { idx } from '../game/world';
import { LOCK } from '../game/lock';

const run = async () => {};

describe('police reinforcements', () => {
  it('every scan, tip and patrol sighting seals one more roadblock', async () => {
    const c = new MockHeistClient();
    await c.startSolo(run);
    expect(c.handles.roadblocks).toHaveLength(MockHeistClient.START_ROADBLOCKS);
    await c.ping(0, 0, run);
    await c.askInformant('bartender', 0, run);
    await c.spotted(run);
    expect(c.handles.roadblocks).toHaveLength(MockHeistClient.START_ROADBLOCKS + 3);
    const r = await c.commitAndResolve(0, [idx(4, 0)], run);
    for (const b of r.roadblocks) expect(b).toBeGreaterThanOrEqual(0), expect(b).toBeLessThan(64);
  });
  it('stops at the contract caps: 5 sightings, 16 roadblocks', async () => {
    const c = new MockHeistClient();
    await c.startSolo(run);
    for (let i = 0; i < 8; i++) await c.spotted(run);
    expect(c.handles.roadblocks).toHaveLength(MockHeistClient.START_ROADBLOCKS + MockHeistClient.MAX_SIGHTINGS);
    for (let v = 0; v < 8; v++) for (let i = 0; i < LOCK.tries; i++) await c.tryLock(v, [1, 2, 3], run);
    expect(c.handles.roadblocks).toHaveLength(MockHeistClient.MAX_ROADBLOCKS);
  });
  it('the tutorial keeps its fixed, beatable layout', async () => {
    const c = new MockHeistClient({ gold: 0, code: [2, 6, 4], roadblocks: [idx(1, 6), idx(6, 6), idx(0, 3)] });
    await c.startSolo(run);
    await c.ping(5, 0, run); await c.askInformant('kid', 3, run); await c.spotted(run);
    expect((await c.tryLock(0, [2, 6, 4], run)).exact).toBe(3);
    expect(c.handles.roadblocks).toHaveLength(3);
    expect((await c.commitAndResolve(0, [idx(4, 0)], run)).outcome).toBe('escape');
  });
  it('a safe answers like Mastermind and its last try seals two more roadblocks', async () => {
    const c = new MockHeistClient();
    await c.startSolo(run);
    const before = c.handles.roadblocks.length;
    for (let i = 0; i < LOCK.tries; i++) await c.tryLock(3, [1, 2, 3], run);
    expect(c.handles.roadblocks.length).toBe(before + LOCK.alarmRoadblocks);
    const r = await c.commitAndResolve(0, [idx(4, 0)], run);
    const alarm = r.roadblocks.slice(-LOCK.alarmRoadblocks);
    // live roadblocks unless 1 2 3 happened to be the code, then slots that block nothing
    expect(alarm.every(b => b < 64) || alarm.every(b => b === MockHeistClient.NO_ROADBLOCK)).toBe(true);
  });
});

describe('a heist that failed halfway', () => {
  it('picks up where the round stands onchain instead of committing again', () => {
    expect(heistStepsLeft(Phase.Active)).toEqual({ commit: true, resolve: true, finalize: true });
    expect(heistStepsLeft(Phase.Committed)).toEqual({ commit: false, resolve: true, finalize: true });
    expect(heistStepsLeft(Phase.Resolved)).toEqual({ commit: false, resolve: false, finalize: true });
    expect(heistStepsLeft(Phase.Finalized)).toEqual({ commit: false, resolve: false, finalize: false });
  });
});
