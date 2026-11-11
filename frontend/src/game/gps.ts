// Road-following route like a satnav: the streets run along every multiple of CELL, and the
// intersection under the Arc de Triomphe is left out so the line goes around the Étoile.
import { CELL, N, W } from './world';
import type { Point } from './objective';

const K = N + 1; // intersections per row
const id = (i: number, j: number) => i * K + j;
const pos = (n: number): Point => ({ x: Math.floor(n / K) * CELL, z: (n % K) * CELL });
const BLOCKED = new Set([id(4, 4)]);
/** The Arc and the four junctions on the roundabout itself: a getaway enters the Étoile only by its avenues. */
export const ETOILE_NODES = new Set([id(4, 4), id(3, 4), id(5, 4), id(4, 3), id(4, 5)]);

/** The closest point on the street grid and the two intersections at the ends of that street segment. */
function snap(p: Point) {
  const cx = Math.min(W, Math.max(0, p.x)), cz = Math.min(W, Math.max(0, p.z));
  const vi = Math.min(N, Math.max(0, Math.round(cx / CELL))), hj = Math.min(N, Math.max(0, Math.round(cz / CELL)));
  const vertical = Math.abs(cx - vi * CELL) <= Math.abs(cz - hj * CELL);
  if (vertical) {
    const j0 = Math.min(N - 1, Math.floor(cz / CELL));
    return { at: { x: vi * CELL, z: cz }, ends: [id(vi, j0), id(vi, j0 + 1)] };
  }
  const i0 = Math.min(N - 1, Math.floor(cx / CELL));
  return { at: { x: cx, z: hj * CELL }, ends: [id(i0, hj), id(i0 + 1, hj)] };
}

const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/** Polyline from `from` to `to` along the streets. */
export function route(from: Point, to: Point, blocked: Set<number> = BLOCKED): Point[] {
  const a = snap(from), b = snap(to);
  const sameSegment = a.ends[0] === b.ends[0] && a.ends[1] === b.ends[1];
  if (sameSegment || dist(from, to) < 8) return [from, a.at, b.at, to];
  // Dijkstra over the 81 intersections, seeded from both ends of the start segment
  const cost = new Array(K * K).fill(Infinity), prev = new Array<number>(K * K).fill(-1), done = new Set<number>();
  for (const e of a.ends) if (!blocked.has(e)) cost[e] = dist(a.at, pos(e));
  for (;;) {
    let u = -1;
    for (let n = 0; n < K * K; n++) if (!done.has(n) && cost[n] < Infinity && (u < 0 || cost[n] < cost[u])) u = n;
    if (u < 0) break;
    done.add(u);
    const i = Math.floor(u / K), j = u % K;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni > N || nj > N) continue;
      const v = id(ni, nj);
      if (blocked.has(v) || cost[u] + CELL >= cost[v]) continue;
      cost[v] = cost[u] + CELL; prev[v] = u;
    }
  }
  const end = b.ends.filter(e => cost[e] < Infinity).sort((p, q) => cost[p] + dist(pos(p), b.at) - (cost[q] + dist(pos(q), b.at)))[0];
  if (end === undefined) return [from, to];
  const nodes: Point[] = [];
  for (let n = end; n >= 0; n = prev[n]) nodes.unshift(pos(n));
  return [from, a.at, ...nodes, b.at, to];
}

/** Total length of a polyline. */
export const length = (pts: Point[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);

/** The current route, shared with the minimap and the HUD without re-rendering React every frame. */
export const gps = { path: [] as Point[], meters: 0, place: '' };
