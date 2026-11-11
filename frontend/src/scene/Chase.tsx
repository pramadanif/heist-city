// Street-level police chase: the getaway car tears through the streets to the Étoile, drifts a lap around the
// Arc with smoke pouring off the tyres, then runs the player's committed route with cruisers on its tail, filmed
// with cutting chase cameras. A clean route ends at the exit; a route through a roadblock ends with the car boxed
// in by police across the street. Then the bird's-eye reveal takes over.
// Always mounted (hidden) so its shaders compile during the loading screen.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { REVEAL, cine, heistCam } from '../game/reveal';
import { sfx } from '../game/sfx';
import { chasePlan, distAt, onRoad, sampleAt, type Sample } from '../game/chase';
import { ARC, roadHeight } from '../game/world';
import { CarModel, type CarMotion } from './Vehicles';
import { rearWheels, tyres } from './Tyres';

const COPS = [9, 16, 24]; // metres behind the getaway car once they have caught up
const SIDE = [0.7, -0.7, 0];

/** One chase car's live state: smoothed drift, last speed, and its motion for the model. */
interface Rig { drift: number; v: number; d: number; motion: { current: CarMotion } }
const rig = (): Rig => ({ drift: 0, v: 0, d: 0, motion: { current: { speed: 0, steer: 0 } } });

export function ChaseCinematic() {
  const root = useRef<THREE.Group>(null);
  const car = useRef<THREE.Group>(null);
  const cops = useRef<(THREE.Group | null)[]>([]);
  const block = useRef<THREE.Group>(null);
  const rigs = useMemo(() => [rig(), ...COPS.map(rig)], []);
  const rev = useGame(s => s.revealed);
  const plan = useMemo(() => (rev ? chasePlan(rev) : null), [rev]);
  const fired = useRef(false);
  const v3 = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3() }), []);

  useFrame((state, dt) => {
    const g = useGame.getState();
    const on = g.camMode === 'chase' && !!plan;
    if (root.current) root.current.visible = on;
    if (!on || !plan) { if (cine.slow !== 1 || cine.lines) { cine.slow = 1; cine.lines = 0; } fired.current = false; return; }
    const T = rt.revealT - REVEAL.heist, D = REVEAL.chase;
    if (T >= D) { g.set({ camMode: 'top' }); return; }
    const { caught, arc } = plan;

    /** Places one car on the track at distance d: drifting yaw, counter-steer, body roll, lamps, tyre smoke. */
    const drive = (grp: THREE.Group | null, r: Rig, d: number, side: number, key: string) => {
      const p: Sample = sampleAt(plan, d);
      // across a jump cut the car is somewhere else: take that spot's slide at once instead of swinging into it
      if (Math.abs(d - r.d) > 6) { r.drift = p.drift; r.v = p.v; }
      r.d = d;
      r.drift += (p.drift - r.drift) * Math.min(1, dt * 4);
      const yaw = p.h + r.drift, rx = Math.cos(p.h), rz = -Math.sin(p.h);
      const q = onRoad(p.x + rx * side, p.z + rz * side, 2.6); // the cruisers ride a little off the line: still between the kerbs
      const x = q.x, z = q.z, y = roadHeight(x, z);
      const m = r.motion.current, dv = (p.v - r.v) / Math.max(dt, 1e-3);
      m.speed = (d > 0 ? p.v : r.v) * cine.slow; m.steer = THREE.MathUtils.clamp(-r.drift / 0.45, -1, 1);
      m.roll = -r.drift * 0.09; m.pitch = THREE.MathUtils.clamp(-dv * 0.004, -0.04, 0.04);
      m.brake = dv < -5 || (caught && T > D - 3.2 && key === 'car');
      r.v = p.v;
      if (grp) { grp.position.set(x, y, z); grp.rotation.y = yaw; }
      // the sliding rear tyres smoke and leave streaks
      const slide = Math.abs(r.drift) > 0.16 && p.v > 4 ? Math.min(1, (Math.abs(r.drift) - 0.1) * 2.4) : 0;
      rearWheels(x, z, yaw).forEach((w, i) => (slide ? tyres.slide(`${key}${i}`, w.x, y, w.z, slide, key === 'car' || slide > 0.6) : tyres.lift(`${key}${i}`)));
      return { x, y, z, yaw, h: p.h, v: p.v };
    };

    const d = distAt(plan, T);
    const c = drive(car.current, rigs[0], d, 0, 'car');
    // the police close in over the first seconds; on a bust they pile up behind the stopped car
    const gate = plan.gate;
    // a soft stop: past `at - 8` the cruiser eases in to rest at `at`, braking smoothly
    const stopBy = (dc: number, at: number) => (dc < at - 8 ? dc : at - 8 * Math.exp(-(dc - (at - 8)) / 8));
    const cs = COPS.map((gap, i) => {
      let dc = d - gap * (caught && T > D - 3 ? 0.55 : 1) - 10 * (1 - Math.min(1, T / 2.5));
      if (gate) dc = stopBy(dc, gate.s - 5 - i * 6.5); // on a clean getaway the police give up at the city limit
      return drive(cops.current[i], rigs[i + 1], dc, SIDE[i], `cop${i}`);
    });
    if (block.current) {
      block.current.visible = caught;
      if (caught) { // a few metres ahead of where the getaway car stops, never on top of it
        const bp = sampleAt(plan, plan.len), h = sampleAt(plan, plan.len - 5).h;
        block.current.position.set(bp.x + Math.sin(h) * 4.5, 0, bp.z + Math.cos(h) * 4.5); block.current.rotation.y = h;
      }
    }

    // cutting chase cameras; around the Arc, a drift sequence in the style of street-racing anime and films
    const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = fz, rz = -fx;
    const bx = Math.sin(c.yaw), bz = Math.cos(c.yaw); // the body's own axes, which slide off the direction of travel
    const ox = c.x - ARC.x, oz = c.z - ARC.z, ol = Math.hypot(ox, oz) || 1, outx = ox / ol, outz = oz / ol; // outside of the turn
    let shake = 0.04 + c.v / 36 * 0.06, lines = 0, slow = 1;
    if (gate && d > gate.s + 34) {
      // out of the city: following the car down the boulevard toward what it escapes into (the ring road
      // overpass, the tunnel, the opera house), the lamps and plane trees streaming past
      const nx = gate.dz, nz = -gate.dx;
      heistCam.pos.set(c.x - gate.dx * 13 + nx * 1.8, 2.6, c.z - gate.dz * 13 + nz * 1.8);
      heistCam.look.set(c.x + gate.dx * 40, 2.4, c.z + gate.dz * 40);
      shake = 0.02;
    } else if (gate && d > gate.s - 3) {
      // the escape: a low camera just inside the gate, the cruisers braking to a stop beside it, the getaway car
      // shrinking away down the boulevard out of the city
      const nx = gate.dz, nz = -gate.dx;
      // (behind and above the stopped cruisers, their lights in the foreground, the gate framing the road out)
      heistCam.pos.set(gate.x - gate.dx * 30 + nx * 2.2, 3.4, gate.z - gate.dz * 30 + nz * 2.2);
      heistCam.look.lerp(v3.b.set(c.x * 0.6 + (gate.x + gate.dx * 110) * 0.4, 2.2, c.z * 0.6 + (gate.z + gate.dz * 110) * 0.4), Math.min(1, dt * 6));
      shake = 0.006;
    } else if (T > D - 2.4) { // ending: a high three-quarter view of the bust
      const end = sampleAt(plan, plan.len);
      heistCam.pos.lerp(v3.a.set(end.x - fx * 11 + rx * 7, 14, end.z - fz * 11 + rz * 7), Math.min(1, dt * 2)); // above the gate piers and lamps
      heistCam.look.lerp(v3.b.set(end.x, 0.8, end.z), Math.min(1, dt * 3));
      shake = 0.01;
    } else if (T < 2.2) { // low, behind the last cruiser, the getaway car ahead
      const k = cs[COPS.length - 1];
      heistCam.pos.set(k.x - Math.sin(k.h) * 7 + Math.cos(k.h) * 1.2, 2.0, k.z - Math.cos(k.h) * 7 - Math.sin(k.h) * 1.2); heistCam.look.set(c.x, 1.1, c.z);
    } else if (arc && d > arc.s0 - 26 && d < arc.s0 + 5) {
      // 1. turn-in: a camera on the tarmac, the car charging at it and flicking sideways into the lap
      const a = sampleAt(plan, arc.s0 + 10), ax = a.x - ARC.x, az = a.z - ARC.z, al = Math.hypot(ax, az) || 1;
      heistCam.pos.set(a.x + ax / al * 2.6, 0.42, a.z + az / al * 2.6); // on the outer lane, just off the racing line
      heistCam.look.set(c.x, 0.8, c.z);
      shake = 0.008;
    } else if (arc && d >= arc.s0 + 5 && d < arc.slow0) {
      // 2. rigged to the car: low on the outside flank by the rear wheel, locked to the body, so the city swings past
      heistCam.pos.set(c.x + outx * 2.1 - bx * 2.9, c.y + 0.62, c.z + outz * 2.1 - bz * 2.9);
      heistCam.look.set(c.x + bx * 9 - outx * 0.4, c.y + 0.5, c.z + bz * 9 - outz * 0.4);
      shake = 0.012; lines = 1;
    } else if (arc && d >= arc.slow0 && d < arc.slow1) {
      // 3. slow motion: the camera swings low around the sliding car, from its nose round to the smoking tail
      const k = (d - arc.slow0) / (arc.slow1 - arc.slow0), e = k * k * (3 - 2 * k);
      const phi = 0.35 + e * 2.3, R = 5.6;
      heistCam.pos.set(c.x + (fx * Math.cos(phi) + outx * Math.sin(phi)) * R, c.y + 0.5 + e * 0.6, c.z + (fz * Math.cos(phi) + outz * Math.sin(phi)) * R);
      heistCam.look.set(c.x, c.y + 0.6, c.z);
      shake = 0; slow = 0.38;
      if (!fired.current) { fired.current = true; sfx.whoosh(); }
    } else if (arc && d >= arc.slow1 && d < arc.s1) {
      // 4. overhead: straight down on the drift, the black arcs of rubber behind it
      heistCam.pos.set(c.x - fx * 3.5, c.y + 17, c.z - fz * 3.5);
      heistCam.look.set(c.x + fx * 4, c.y, c.z + fz * 4);
      shake = 0.01;
    } else if (arc && d >= arc.s1 && d < arc.s1 + 14) {
      // 5. exit: low and ahead, the car straightening out of the slide straight at the lens
      heistCam.pos.set(c.x + fx * 7 + rx * 1.3, c.y + 0.5, c.z + fz * 7 + rz * 1.3);
      heistCam.look.set(c.x, c.y + 0.6, c.z);
      lines = 0.7;
    } else if (arc && d < arc.s0) { // tracking beside the getaway car at bumper height
      heistCam.pos.set(c.x + rx * 4.2 - fx * 1.2, 0.9, c.z + rz * 4.2 - fz * 1.2); heistCam.look.set(c.x + fx * 2, 0.9, c.z + fz * 2);
      lines = 0.5;
    } else { // ahead of the car, looking back at it and the lights behind
      heistCam.pos.set(c.x + fx * 9 - rx * 1.5, 1.6, c.z + fz * 9 - rz * 1.5); heistCam.look.set(c.x - fx * 6, 1, c.z - fz * 6);
    }
    cine.slow += (slow - cine.slow) * Math.min(1, dt * 8);
    cine.lines += (lines - cine.lines) * Math.min(1, dt * 6);
    // a hand-held shake that grows with speed
    const t = state.clock.elapsedTime;
    heistCam.pos.x += Math.sin(t * 23.1) * shake; heistCam.pos.y += Math.sin(t * 31.7 + 1) * shake * 0.7; heistCam.pos.z += Math.sin(t * 19.3 + 2) * shake;
  });

  return (
    <group ref={root} visible={false}>
      <group ref={car}><CarModel kind="sedan" paint="#14161b" motion={rigs[0].motion} lamps /></group>
      {COPS.map((_, i) => (
        <group key={i} ref={el => { cops.current[i] = el; }}><CarModel kind="hatch" livery="police" flashing motion={rigs[i + 1].motion} /></group>
      ))}
      {/* the roadblock: two cruisers parked across the street */}
      <group ref={block} visible={false}>
        {[-1, 1].map(s => <group key={s} position={[s * 2.4, 0, 3]} rotation-y={Math.PI / 2 + s * 0.4}><CarModel kind="hatch" livery="police" flashing /></group>)}
      </group>
    </group>
  );
}
