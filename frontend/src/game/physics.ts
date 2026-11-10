// Circle-vs-AABB collision for the arcade controller.
import { BUILDING_SOLIDS, type AABB } from './cityGen';
import { ARC, PARKED, PARKED_CIVILIAN, QUAY_X, RIVER_W, W, cellCenter } from './world';

const carBox = (x: number, z: number, h: number): AABB => {
  const along = Math.abs(Math.cos(h)) > 0.5;
  return along ? [x - 1, x + 1, z - 2.5, z + 2.5] : [x - 2.5, x + 2.5, z - 1, z + 1];
};

const BRIDGE_Z = cellCenter(4, 0).z;
// the Arc's four piers (passage left open along the avenue)
const s = ARC.scale;
const ARC_PIERS: AABB[] = [-1, 1].flatMap(sx => [-1, 1].map(sz => [ARC.x + (sx * 15 - 7.5) * s, ARC.x + (sx * 15 + 7.5) * s, ARC.z + (sz * 7.5 - 3.6) * s, ARC.z + (sz * 7.5 + 3.6) * s] as AABB));

export const SOLIDS: AABB[] = [
  ...ARC_PIERS,
  ...BUILDING_SOLIDS,
  carBox(PARKED.police.x, PARKED.police.z, PARKED.police.heading),
  carBox(PARKED.taxi.x, PARKED.taxi.z, PARKED.taxi.heading),
  ...PARKED_CIVILIAN.map(c => carBox(c.x, c.z, c.heading)),
];

export function collide(x: number, z: number, r: number, extra: AABB[] = []): { x: number; z: number; hit: boolean } {
  let hit = false;
  for (const [x0, x1, z0, z1] of extra.length ? [...SOLIDS, ...extra] : SOLIDS) {
    if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) {
      const pl = x - (x0 - r), pr = x1 + r - x, pu = z - (z0 - r), pd = z1 + r - z;
      const m = Math.min(pl, pr, pu, pd);
      if (m === pl) x = x0 - r; else if (m === pr) x = x1 + r; else if (m === pu) z = z0 - r; else z = z1 + r;
      hit = true;
    }
  }
  // the quay parapet stops you at the river, except on the bridge
  const onBridge = Math.abs(z - BRIDGE_Z) < 5.6;
  const minX = onBridge ? QUAY_X - RIVER_W - 6 : QUAY_X + 0.9;
  if (x < minX) { x = minX; hit = true; }
  if (x > W + 50) { x = W + 50; hit = true; }
  if (z < -120) { z = -120; hit = true; }
  if (z > W + 120) { z = W + 120; hit = true; }
  return { x, z, hit };
}

export function playerCarBox(x: number, z: number, h: number): AABB { return carBox(x, z, h); }
