// The getaway chase as a drivable track: from the target's door through the streets to the Étoile, a drifting
// lap around the Arc, then along the committed route to the exit (or into the roadblock). A speed profile with
// braking for corners gives every point a time, a speed and a drift angle, so the cinematic just samples it.
import type { Revealed } from '../web3/heistClient';
import { ETOILE_NODES, route as streetRoute } from './gps';
import { vaultDoor, type Point } from './objective';
import { ARC, CELL, EXITS, VAULTS, W, cellCenter, cellOf, exitAt, exitAvenue, exitGate } from './world';
import { REVEAL } from './reveal';

const RING = 28.4;      // the roundabout lane around the Arc
const AVENUE = 60;      // the junction on each avenue just outside the Étoile: a straight run-up into the lap
const STEP = 0.5;       // track sampling, metres
const VMAX = 34, ALAT = 14, ACC = 10, DEC = 15;
/** the film only shows the escape, the run-up to the Arc, the lap and the last stretch; jump cuts hide the rest */
const SHOW = { start: 30, approach: 26, after: 14, last: 70, lastBust: 40 };
/** the slow-motion stretch of the lap (fractions of it) and how much slower it plays */
const SLOW = { from: 0.34, to: 0.62, factor: 2.3 };

export interface Sample { x: number; z: number; h: number; v: number; t: number; drift: number }
export interface ChasePlan {
  s: Sample[]; len: number; caught: boolean;
  /** the drift lap: track distance where it starts and ends, and the Arc-side camera spot */
  arc: { s0: number; s1: number; a0: number; span: number; slow0: number; slow1: number } | null;
  /** seconds (from the start of the chase) when the car reaches the Étoile and finishes */
  arcAt: number; arcEndAt: number; endAt: number;
  /** a clean getaway: where along the track it passes the exit gate, and the boulevard's direction beyond it */
  gate: { s: number; x: number; z: number; dx: number; dz: number } | null;
}

/**
 * Keeps a point on the carriageway inside the quarter. The streets run along every multiple of CELL and their
 * kerbs stand 4 m either side; a point further than `lim` from any street's centre line (cutting a corner onto the
 * pavement) is pulled back onto the road. The Étoile, wider than a street, is left alone.
 */
export function onRoad(x: number, z: number, lim: number) {
  if (x < -4 || x > W + 4 || z < -4 || z > W + 4 || Math.hypot(x - ARC.x, z - ARC.z) < 40) return { x, z };
  if (x < 4 && Math.abs(z - cellCenter(4, 0).z) < 5) return { x, z }; // the turn onto the bridge
  const X = Math.min(W, Math.max(0, Math.round(x / CELL) * CELL)), Z = Math.min(W, Math.max(0, Math.round(z / CELL) * CELL));
  const dv = Math.abs(x - X), dh = Math.abs(z - Z);
  if (Math.min(dv, dh) <= lim) return { x, z };
  return dv < dh ? { x: X + Math.sign(x - X) * lim, z } : { x, z: Z + Math.sign(z - Z) * lim };
}

const ringPt = (a: number, r = RING): Point => ({ x: ARC.x + Math.cos(a) * r, z: ARC.z + Math.sin(a) * r });
const CARDINAL = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
const wrap = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

/**
 * Removes switch-backs: where stitched street legs meet, the line can run a few metres past a junction and come
 * straight back. A car would spin on the spot there, so any point the line doubles back at is dropped.
 */
function despike(pts: Point[]): Point[] {
  const out = [...pts];
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1], b = out[i], c = out[i + 1];
      const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z;
      const cos = (ux * vx + uz * vz) / ((Math.hypot(ux, uz) * Math.hypot(vx, vz)) || 1);
      if (cos < -0.5 || Math.hypot(ux, uz) < 0.5) { out.splice(i, 1); changed = true; i--; }
    }
  }
  return out;
}

/** Rounds every corner of a polyline with a short curve, so cars turn instead of pivoting. */
function rounded(pts: Point[]): Point[] {
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const la = Math.hypot(b.x - a.x, b.z - a.z), lc = Math.hypot(c.x - b.x, c.z - b.z);
    const r = Math.min(7, la * 0.45, lc * 0.45); // stays inside the 8 m street, clear of the kerbs
    if (r < 0.6) { out.push(b); continue; }
    const p0 = { x: b.x + (a.x - b.x) / la * r, z: b.z + (a.z - b.z) / la * r }, p2 = { x: b.x + (c.x - b.x) / lc * r, z: b.z + (c.z - b.z) / lc * r };
    for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; out.push({ x: u * u * p0.x + 2 * u * t * b.x + t * t * p2.x, z: u * u * p0.z + 2 * u * t * b.z + t * t * p2.z }); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const cache = new WeakMap<Revealed, ChasePlan>();
export function chasePlan(rev: Revealed): ChasePlan {
  const hit = cache.get(rev); if (hit) return hit;
  const caught = rev.caughtAt >= 0;
  const start = vaultDoor(VAULTS[rev.target]);
  const cells = (caught ? rev.route.slice(0, rev.caughtAt + 1) : rev.route).map(i => { const { r, c } = cellOf(i); return cellCenter(r, c); });
  const last = rev.route[rev.route.length - 1];
  const exit = EXITS[exitAt(cellOf(last).r, cellOf(last).c)], av = exitAvenue(exit), gateAt = exitGate(exit);
  // a clean getaway keeps going down the boulevard past the gate, out of the quarter
  const end: Point = caught ? cells[cells.length - 1] : { x: gateAt.x + av.dx * av.run, z: gateAt.z + av.dz * av.run };
  const next = cells[0] ?? end;

  // the lap: enter and leave by the avenues (the ring traffic runs clockwise from above, so angles decrease),
  // picking the nearest entry that still gives at least half a lap of sliding
  const aOut = CARDINAL.reduce((b, a) => (Math.hypot(ringPt(a, AVENUE).x - next.x, ringPt(a, AVENUE).z - next.z) < Math.hypot(ringPt(b, AVENUE).x - next.x, ringPt(b, AVENUE).z - next.z) ? a : b));
  const entries = CARDINAL.map(a => ({ a, span: wrap(a - aOut) })).filter(e => e.span > 3).sort((p, q) => {
    const d = (e: { a: number }) => Math.abs(ringPt(e.a, AVENUE).x - start.x) + Math.abs(ringPt(e.a, AVENUE).z - start.z);
    return d(p) - d(q);
  });
  const { a: aIn, span } = entries[0];
  // the lap, entered and left on sweeping curves that run tangent into the ring (no square corner at either end)
  const EASE = 0.4; // radians of ring the entry and exit curves blend over
  const bez = (p0: Point, c: Point, p2: Point) => Array.from({ length: 13 }, (_, k) => { const t = k / 12, u = 1 - t; return { x: u * u * p0.x + 2 * u * t * c.x + t * t * p2.x, z: u * u * p0.z + 2 * u * t * c.z + t * t * p2.z }; });
  const knee = RING / Math.cos(EASE); // control point where the avenue's line meets the ring's tangent: the curve leaves both smoothly
  const lap: Point[] = [...bez(ringPt(aIn, AVENUE), ringPt(aIn, knee), ringPt(aIn - EASE, RING)).slice(0, -1)];
  const n = Math.ceil((span - 2 * EASE) / 0.02);
  for (let k = 0; k <= n; k++) lap.push(ringPt(aIn - EASE - ((span - 2 * EASE) * k) / n));
  lap.push(...bez(ringPt(aIn - span + EASE, RING), ringPt(aIn - span, knee), ringPt(aIn - span, AVENUE)).slice(1));

  // stitch street legs between the waypoints, dropping each leg's off-street end points
  const legs = (way: Point[]) => { const p: Point[] = []; for (let i = 1; i < way.length; i++) p.push(...streetRoute(way[i - 1], way[i], ETOILE_NODES).slice(1, -1)); return p; };
  const raw: Point[] = [
    ...legs([start, ringPt(aIn, AVENUE)]), ...lap,
    ...legs([ringPt(aIn - span, AVENUE), ...cells, end]),
  ];
  if (!caught) raw.push(end);
  const clean = raw.filter((p, i) => i === 0 || Math.hypot(p.x - raw[i - 1].x, p.z - raw[i - 1].z) > 0.5);
  const pts = rounded(despike(clean));

  // resample evenly, with heading and curvature
  const s: Sample[] = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = carry; d < l; d += STEP) s.push({ x: a.x + (b.x - a.x) * d / l, z: a.z + (b.z - a.z) * d / l, h: Math.atan2(b.x - a.x, b.z - a.z), v: 0, t: 0, drift: 0 });
    carry = (carry - l) % STEP; if (carry < 0) carry += STEP;
  }
  const len = (s.length - 1) * STEP;
  // a polyline turns in steps at every vertex; smooth the line, then take heading and curvature from the smooth
  // line, so the yaw, the speed and the slide all change continuously (no judder through the lap)
  const avg = (v: number[], w: number) => v.map((_, i) => { let a = 0, n = 0; for (let k = -w; k <= w; k++) { const j = i + k; if (j >= 0 && j < v.length) { a += v[j]; n++; } } return a / n; });
  const xs = avg(avg(s.map(p => p.x), 6), 6), zs = avg(avg(s.map(p => p.z), 6), 6); // twice: a softer, bell-shaped smoothing
  s.forEach((p, i) => { p.x = xs[i]; p.z = zs[i]; });
  // smoothing cuts corners onto the pavement. Push the line back onto the road with a correction that is itself
  // smoothed (a hard clamp would leave kinks the car would jerk on), a few times until it settles.
  for (let it = 0; it < 10; it++) {
    const cx = avg(avg(s.map(p => onRoad(p.x, p.z, 1.8).x - p.x), 8), 8), cz = avg(avg(s.map(p => onRoad(p.x, p.z, 1.8).z - p.z), 8), 8);
    s.forEach((p, i) => { p.x += cx[i] * 1.8; p.z += cz[i] * 1.8; });
  }
  const at = (i: number) => s[Math.max(0, Math.min(s.length - 1, i))];
  s.forEach((p, i) => { const a = at(i - 2), b = at(i + 2); p.h = Math.atan2(b.x - a.x, b.z - a.z) || (i ? s[i - 1].h : 0); });
  const unwrapped: number[] = []; s.forEach((p, i) => unwrapped.push(i ? unwrapped[i - 1] + Math.atan2(Math.sin(p.h - s[i - 1].h), Math.cos(p.h - s[i - 1].h)) : p.h));
  const curv = avg(unwrapped.map((_, i) => {
    const i0 = Math.max(0, i - 8), i1 = Math.min(s.length - 1, i + 8);
    return (unwrapped[i1] - unwrapped[i0]) / Math.max(STEP, (i1 - i0) * STEP);
  }), 12);
  // speed: limited by grip in curves, by acceleration out of them and braking into them
  s.forEach((p, i) => { p.v = Math.min(VMAX, Math.sqrt(ALAT / Math.max(1e-4, Math.abs(curv[i])))); });
  s[0].v = Math.min(s[0].v, 6);
  for (let i = 1; i < s.length; i++) s[i].v = Math.min(s[i].v, Math.sqrt(s[i - 1].v ** 2 + 2 * ACC * STEP));
  if (caught) s[s.length - 1].v = 0;
  for (let i = s.length - 2; i >= 0; i--) s[i].v = Math.min(s[i].v, Math.sqrt(s[i + 1].v ** 2 + 2 * DEC * STEP));
  // the lap's span along the track
  const nearRing = (p: Sample) => Math.abs(Math.hypot(p.x - ARC.x, p.z - ARC.z) - RING) < 0.6;
  const i0 = s.findIndex(nearRing);
  let i1 = i0; for (let i = i0; i >= 0 && i < s.length && (nearRing(s[i]) || i - i1 < 8); i++) if (nearRing(s[i])) i1 = i;
  const s0 = i0 * STEP, s1 = i1 * STEP;
  // the gate on a clean getaway: the last stretch shown runs from just before it to the end of the boulevard
  let gi = -1;
  if (!caught) { let best = Infinity; s.forEach((p, i) => { const dd = Math.hypot(p.x - gateAt.x, p.z - gateAt.z); if (dd < best) { best = dd; gi = i; } }); }
  const lastFrom = caught ? len - SHOW.lastBust : Math.min(len - SHOW.last, gi * STEP - 34);
  const shown = (d: number) => d <= SHOW.start || (i0 >= 0 && d >= s0 - SHOW.approach && d <= s1 + SHOW.after) || d >= lastFrom;
  const slow0 = s0 + (s1 - s0) * SLOW.from, slow1 = s0 + (s1 - s0) * SLOW.to;
  // eases into and out of slow motion over a few metres instead of snapping
  const ramp = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const pace = (d: number) => (i0 < 0 ? 1 : 1 + (SLOW.factor - 1) * Math.min(ramp((d - slow0) / 8), ramp((slow1 - d) / 8)));
  // skipped stretches take no time: the car jumps ahead across a cut; the slow-motion stretch takes longer
  for (let i = 1; i < s.length; i++) s[i].t = s[i - 1].t + (shown(i * STEP) ? pace(i * STEP) * STEP / Math.max(0.5, (s[i].v + s[i - 1].v) / 2) : 0);
  // fit the run into the chase: faster or slower as a whole, the shape of the drive stays
  const avail = REVEAL.chase - (caught ? 2.6 : 0.4);
  const k = s[s.length - 1].t / avail;
  for (const p of s) { p.t /= k; p.v *= k; } // v stays the real road speed (wheels, drift); slow motion only stretches t
  // drift: the tail slides out in proportion to the sideways load, the nose points into the turn
  // (the slide lingers a little past the load that caused it: averaged, then shifted a few metres down the road)
  // on the Étoile the car is thrown fully sideways whatever the pace: at least 0.5 rad of slide on the ring
  const load = avg(s.map((p, i) => {
    const d = Math.max(-0.8, Math.min(0.8, curv[i] * p.v ** 2 * 0.042));
    const onRing = Math.abs(Math.hypot(p.x - ARC.x, p.z - ARC.z) - RING) < 1.5 && Math.abs(curv[i]) > 0.02;
    return onRing ? Math.sign(curv[i]) * Math.max(Math.abs(d), 0.5) : d;
  }), 18);
  for (let i = 0; i < s.length; i++) s[i].drift = load[Math.max(0, i - 6)];

  const plan: ChasePlan = {
    s, len, caught,
    arc: i0 >= 0 ? { s0, s1, a0: aIn, span, slow0, slow1 } : null,
    arcAt: i0 >= 0 ? s[i0].t : 0, arcEndAt: i0 >= 0 ? s[i1].t : 0, endAt: s[s.length - 1].t,
    gate: gi >= 0 ? { s: gi * STEP, x: gateAt.x, z: gateAt.z, dx: av.dx, dz: av.dz } : null,
  };
  cache.set(rev, plan);
  return plan;
}

/** Interpolated state at track distance d (extrapolated straight back before the start). */
export function sampleAt(plan: ChasePlan, d: number): Sample {
  const s = plan.s;
  if (d <= 0) { const a = s[0]; return { ...a, x: a.x + Math.sin(a.h) * d, z: a.z + Math.cos(a.h) * d, drift: 0 }; }
  const f = Math.min(s.length - 1.001, d / STEP), i = Math.floor(f), k = f - i, a = s[i], b = s[i + 1];
  const dh = Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h));
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, h: a.h + dh * k, v: a.v + (b.v - a.v) * k, t: a.t + (b.t - a.t) * k, drift: a.drift + (b.drift - a.drift) * k };
}

/** Track distance reached at time T (seconds into the chase). */
export function distAt(plan: ChasePlan, T: number): number {
  const s = plan.s;
  if (T <= 0) return 0;
  if (T >= s[s.length - 1].t) return plan.len;
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m].t <= T) lo = m; else hi = m; }
  return (lo + (T - s[lo].t) / Math.max(1e-6, s[hi].t - s[lo].t)) * STEP;
}
