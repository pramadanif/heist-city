import { describe, expect, it } from 'vitest';
import { MockHeistClient } from './heistClient';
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
    expect(new Set(r.roadblocks).size).toBe(r.roadblocks.length); // never two on one cell
  });
  it('the tutorial keeps its fixed, beatable layout', async () => {
    const c = new MockHeistClient({ gold: 0, roadblocks: [idx(1, 6), idx(6, 6), idx(0, 3)] });
    await c.startSolo(run);
    await c.ping(5, 0, run); await c.askInformant('kid', 3, run); await c.spotted(run);
    expect(c.handles.roadblocks).toHaveLength(3);
    expect((await c.commitAndResolve(0, [idx(4, 0)], run)).outcome).toBe('escape');
  });
  it('a lock answers like Mastermind and its alarm seals two more roadblocks', async () => {
    const c = new MockHeistClient();
    await c.startSolo(run);
    // find the code by brute force through the answers: the right guess gives all exact
    let found = false;
    for (let a = 1; a <= 8 && !found; a++) for (let b = 1; b <= 8 && !found; b++) for (let d = 1; d <= 8 && !found; d++) {
      if ((await c.tryLock(3, [a, b, d], run)).exact === LOCK.digits) found = true;
    }
    expect(found).toBe(true);
    const before = c.handles.roadblocks.length;
    await c.lockAlarm(3, run);
    expect(c.handles.roadblocks.length).toBe(before + LOCK.alarmRoadblocks);
  });
});
