// Deterministic Haussmann-style building layout, shared by the renderer and the collision code.
import { CELL, FOOT, N, PARKS, PLAZA, QUAY_X, RIVER_W, VAULTS, WEST_ROW_X, cellCenter, type Side } from './world';

export interface BuildingSpec {
  r: number; c: number; x: number; z: number; w: number; d: number;
  floors: number; h: number; stone: string; shop: string; vault: number; front: Side;
  /** decorative buildings that only show one facade (the west row and the far bank) */
  far?: boolean;
  /** blocks the player even though it is decorative */
  collide?: boolean;
}

export const GROUND_H = 4.6;
export const FLOOR_H = 3.3;
export const MANSARD_H = 4.4;
export const SLAB = 0.28;

// limestone tints, from fresh cream to sun-warmed honey
const STONES = ['#efe2cc', '#e9dac0', '#f3e8d6', '#e4d2b4', '#ede0c8', '#f0e3cf'];
// classic Parisian shopfront paints
const SHOPS = ['#2a2d33', '#6b1f2a', '#1d2a44', '#2b2b2b', '#7a5a1e', '#4a2a22'];

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(): BuildingSpec[] {
  const rand = mulberry32(1853); // the year Haussmann took office
  const out: BuildingSpec[] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const vault = VAULTS.findIndex(v => v.r === r && v.c === c);
    if (PARKS.has(`${r}-${c}`) || PLAZA.has(`${r}-${c}`)) { rand(); rand(); rand(); continue; }
    const floors = vault >= 0 ? 6 : 5 + Math.floor(rand() * 2);
    out.push({
      r, c, x: c * CELL + CELL / 2, z: r * CELL + CELL / 2, w: FOOT, d: FOOT, floors,
      h: GROUND_H + (floors - 1) * FLOOR_H,
      stone: STONES[Math.floor(rand() * STONES.length)], shop: SHOPS[Math.floor(rand() * SHOPS.length)],
      vault, front: vault >= 0 ? VAULTS[vault].front : c === 0 ? 'W' : 'S',
    });
  }
  // the west side of the avenue: one Haussmann block per grid row, with a gap at row 4 for the bridge street
  for (let r = -1; r < N + 3; r++) {
    if (r === 4) continue;
    const floors = 5 + Math.floor(rand() * 2);
    out.push({
      r, c: -1, x: WEST_ROW_X, z: r * CELL + CELL / 2, w: 20, d: 22, floors, h: GROUND_H + (floors - 1) * FLOOR_H,
      stone: STONES[Math.floor(rand() * STONES.length)], shop: SHOPS[Math.floor(rand() * SHOPS.length)],
      vault: -1, front: 'E', far: true, collide: true,
    });
  }
  // a row north of the grid closes the street scene toward the Arc (column A stays open for the Étoile exit)
  for (let c = 1; c < N; c++) {
    const floors = 5 + Math.floor(rand() * 2);
    out.push({
      r: -1, c, x: c * CELL + CELL / 2, z: -CELL / 2, w: FOOT, d: FOOT, floors, h: GROUND_H + (floors - 1) * FLOOR_H,
      stone: STONES[Math.floor(rand() * STONES.length)], shop: SHOPS[Math.floor(rand() * SHOPS.length)],
      vault: -1, front: 'S', far: true, collide: true,
    });
  }
  // the far bank of the Seine: one continuous row of facades facing the river
  const farX = QUAY_X - RIVER_W - 14;
  for (let z = -160; z < N * CELL + 200; z += 24) {
    if (Math.abs(z + 12 - cellCenter(4, 0).z) < 22) continue; // keep the view down the bridge open
    const floors = 5 + Math.floor(rand() * 2);
    out.push({
      r: -1, c: -1, x: farX - 10, z: z + 12, w: 20, d: 22, floors, h: GROUND_H + (floors - 1) * FLOOR_H,
      stone: STONES[Math.floor(rand() * STONES.length)], shop: SHOPS[Math.floor(rand() * SHOPS.length)],
      vault: -1, front: 'E', far: true,
    });
  }
  return out;
}

export const CITY = build();

export type AABB = [number, number, number, number]; // minX, maxX, minZ, maxZ
export const BUILDING_SOLIDS: AABB[] = CITY.filter(b => !b.far || b.collide).map(b => [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2]);
