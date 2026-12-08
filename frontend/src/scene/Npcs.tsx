// Informants, pedestrians and parked cars that make the street feel alive.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { ARC, CELL, INFORMANTS, PARKED, PARKED_CIVILIAN, PROMENADE_X, TITLE_HERO, cellCenter, groundHeight } from '../game/world';
import { ambience } from '../game/ambience';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { PATROL_SIGHT, patrols } from '../game/patrols';
import { Person, type Motion, type PersonKind } from './Person';
import { CarModel, type CarMotion } from './Vehicles';
import { LockIcon } from '../ui/icons';

const informantLook: Record<string, { kind: PersonKind; idle: string }> = {
  kid: { kind: 'informant', idle: 'Idle' },
  bartender: { kind: 'waiter', idle: 'Talk' },
  cabbie: { kind: 'cabDriver', idle: 'Talk' },
};

function Informant({ id }: { id: string }) {
  const inf = INFORMANTS.find(i => i.id === id)!;
  const asked = useGame(s => s.askedInformants.includes(id));
  const phase = useGame(s => s.phase);
  return (
    <group position={[inf.x, 0.28, inf.z]} rotation-y={inf.heading}>
      <Person kind={informantLook[id].kind} idle={informantLook[id].idle} />
      {phase === 'explore' && (
        <Html position={[0, 2.35, 0]} center distanceFactor={9} zIndexRange={[5, 0]}>
          <div className={`bubble ${asked ? 'asked' : ''}`}>{asked ? '✓' : <LockIcon />}</div>
        </Html>
      )}
    </group>
  );
}

interface Walker { kind: PersonKind; a: THREE.Vector3Tuple; b: THREE.Vector3Tuple; speed: number; offset: number }
const bank = cellCenter(5, 0);
const WALKERS: Walker[] = [
  { kind: 'woman', a: [PROMENADE_X - 0.8, 0.28, bank.z - 70], b: [PROMENADE_X - 0.8, 0.28, bank.z + 40], speed: 1.3, offset: 0.2 },
  { kind: 'man', a: [5.2, 0.28, bank.z - 50], b: [5.2, 0.28, bank.z + 35], speed: 1.15, offset: 0.65 },
  { kind: 'woman', a: [PROMENADE_X + 0.6, 0.28, bank.z + 60], b: [PROMENADE_X + 0.6, 0.28, bank.z - 90], speed: 1.4, offset: 0.4 },
  { kind: 'man', a: [CELL * 2 + 5, 0.28, CELL * 3 - 5.2], b: [CELL * 5 - 5, 0.28, CELL * 3 - 5.2], speed: 1.2, offset: 0.1 },
  { kind: 'woman', a: [CELL * 4 - 5.2, 0.28, CELL * 1 + 5], b: [CELL * 4 - 5.2, 0.28, CELL * 6 - 5], speed: 1.25, offset: 0.8 },
];

// More walkers spread over every block's pavements, generated once
const KINDS: PersonKind[] = ['man', 'woman', 'woman', 'man', 'waiter', 'cabDriver'];
function sidewalkWalkers(): Walker[] {
  let seed = 33; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Walker[] = [];
  for (let i = 0; i < 26; i++) {
    const r = Math.floor(rand() * 8), c = Math.floor(rand() * 8), side = Math.floor(rand() * 4);
    const p = cellCenter(r, c), off = 10.2, half = 9.5;
    const [a, b]: [THREE.Vector3Tuple, THREE.Vector3Tuple] =
      side === 0 ? [[p.x - half, 0.28, p.z - off], [p.x + half, 0.28, p.z - off]]
      : side === 1 ? [[p.x - half, 0.28, p.z + off], [p.x + half, 0.28, p.z + off]]
      : side === 2 ? [[p.x - off, 0.28, p.z - half], [p.x - off, 0.28, p.z + half]]
      : [[p.x + off, 0.28, p.z - half], [p.x + off, 0.28, p.z + half]];
    out.push({ kind: KINDS[i % KINDS.length], a, b, speed: 1.0 + rand() * 0.45, offset: rand() });
  }
  // the west row's pavement and the riverside promenade
  for (let i = 0; i < 6; i++) {
    const z0 = -20 + rand() * 200, x = i % 2 ? -11 : PROMENADE_X - 2.5;
    out.push({ kind: KINDS[(i + 2) % KINDS.length], a: [x, 0.28, z0], b: [x, 0.28, z0 + 40 + rand() * 30], speed: 1.0 + rand() * 0.4, offset: rand() });
  }
  return out;
}
const MORE_WALKERS = sidewalkWalkers();

// Traffic: cars circling blocks clockwise; their boxes are published for collision
/** A hand-painted placard for the crowd at the Arc, drawn once as an image. */
const PLACARD = (() => {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas'); c.width = 1024; c.height = 592;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f1ead8'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1b1d22'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '400 190px "Bebas Neue", Impact, sans-serif'; g.fillText('WHERE IS', 512, 200);
  g.fillStyle = '#b8741c'; g.fillText('THE GOLD?', 512, 400);
  return c.toDataURL('image/png');
})();

export const trafficBoxes: [number, number, number, number][] = [];
const LOOPS = [
  { x0: CELL * 1, x1: CELL * 3, z0: CELL * 1, z1: CELL * 3, kind: 'sedan' as const, paint: '#5c6670', speed: 9, phase: 0 },
  { x0: CELL * 1, x1: CELL * 3, z0: CELL * 1, z1: CELL * 3, kind: 'van' as const, paint: '#e8e2d6', speed: 9, phase: 0.5 },
  { x0: CELL * 5, x1: CELL * 7, z0: CELL * 5, z1: CELL * 7, kind: 'hatch' as const, paint: '#7a1f1f', speed: 10, phase: 0.2 },
  { x0: CELL * 5, x1: CELL * 7, z0: CELL * 1, z1: CELL * 3, kind: 'coupe' as const, paint: '#d8d4cc', speed: 10, phase: 0.7 },
];

/** A point on the loop's right-hand lane: a rectangle with rounded corners, driven clockwise seen from above. */
function lanePoint(loop: typeof LOOPS[number], d: number) {
  const lane = 2, R = 6;
  const X0 = loop.x0 + lane, X1 = loop.x1 - lane, Z0 = loop.z0 + lane, Z1 = loop.z1 - lane;
  const sw = X1 - X0 - 2 * R, sh = Z1 - Z0 - 2 * R, arc = (Math.PI / 2) * R;
  const per = 2 * (sw + sh) + 4 * arc;
  d = ((d % per) + per) % per;
  const corner = (cx: number, cz: number, a0: number, t: number) => { const a = a0 + t / R; return { x: cx + Math.sin(a) * R, z: cz - Math.cos(a) * R }; };
  if (d < sw) return { x: X0 + R + d, z: Z0 };
  if ((d -= sw) < arc) return corner(X1 - R, Z0 + R, 0, d);
  if ((d -= arc) < sh) return { x: X1, z: Z0 + R + d };
  if ((d -= sh) < arc) return corner(X1 - R, Z1 - R, Math.PI / 2, d);
  if ((d -= arc) < sw) return { x: X1 - R - d, z: Z1 };
  if ((d -= sw) < arc) return corner(X0 + R, Z1 - R, Math.PI, d);
  if ((d -= arc) < sh) return { x: X0, z: Z1 - R - d };
  d -= sh; return corner(X0 + R, Z0 + R, Math.PI * 1.5, d);
}
const laneLength = (loop: typeof LOOPS[number]) => { const lane = 2, R = 6; return 2 * (loop.x1 - loop.x0 - 2 * lane - 2 * R) + 2 * (loop.z1 - loop.z0 - 2 * lane - 2 * R) + 2 * Math.PI * R; };

function TrafficCar({ loop, index }: { loop: typeof LOOPS[number]; index: number }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<CarMotion>({ speed: loop.speed, steer: 0 });
  const heading = useRef(Math.PI / 2);
  useFrame(({ clock }, dt) => {
    const g = ref.current; if (!g) return;
    // traffic clears off the streets for the getaway cinematics, so nothing drives through the shots
    const cm = useGame.getState().camMode;
    g.visible = cm !== 'heist' && cm !== 'chase';
    const d = clock.elapsedTime * loop.speed + loop.phase * laneLength(loop);
    const p = lanePoint(loop, d), q = lanePoint(loop, d + 0.6);
    const h = Math.atan2(q.x - p.x, q.z - p.z);
    // steer from how fast the heading turns; the body eases through the bend instead of snapping 90°
    let dh = h - heading.current; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    heading.current += dh * Math.min(1, dt * 12);
    motion.current.steer += (THREE.MathUtils.clamp(dh / Math.max(dt, 1e-3) * 0.25, -1, 1) - motion.current.steer) * Math.min(1, dt * 6);
    // indicate a turn ~14 m ahead, until the car is straight again (heading rising = turning left)
    const a = lanePoint(loop, d + 14), b = lanePoint(loop, d + 14.6);
    let ahead = Math.atan2(b.x - a.x, b.z - a.z) - h; ahead = Math.atan2(Math.sin(ahead), Math.cos(ahead));
    motion.current.signal = Math.abs(ahead) > 0.25 ? (ahead > 0 ? 1 : -1) : Math.abs(motion.current.steer) > 0.15 ? (motion.current.steer > 0 ? 1 : -1) : 0;
    g.position.set(p.x, 0, p.z);
    g.rotation.y = heading.current;
    trafficBoxes[index] = Math.abs(Math.sin(heading.current)) > 0.5 ? [p.x - 2.3, p.x + 2.3, p.z - 1, p.z + 1] : [p.x - 1, p.x + 1, p.z - 2.3, p.z + 2.3];
  });
  return <group ref={ref}><CarModel kind={loop.kind} paint={loop.paint} motion={motion} lamps /></group>;
}

// Police patrols: two cruisers circling their own blocks (no street shared with the traffic loops). They report
// a car speeding past them or anyone hanging around them, and every report seals one more roadblock.
const PATROLS = [
  { x0: CELL * 1, x1: CELL * 3, z0: CELL * 5, z1: CELL * 8, kind: 'hatch' as const, paint: '#ffffff', speed: 8, phase: 0.1 },
  { x0: CELL * 6, x1: CELL * 8, z0: CELL * 0, z1: CELL * 4, kind: 'hatch' as const, paint: '#ffffff', speed: 8, phase: 0.6 },
];
const SPEEDING = 12.5; // m/s, about 45 km/h

function PatrolCar({ loop, index }: { loop: typeof PATROLS[number]; index: number }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<CarMotion>({ speed: loop.speed, steer: 0 });
  const heading = useRef(0);
  const near = useRef(0);
  const [alert, setAlert] = useState(false);
  useFrame(({ clock }, dt) => {
    const g = ref.current; if (!g) return;
    const st = useGame.getState(), cm = st.camMode;
    g.visible = st.phase !== 'start' && cm !== 'heist' && cm !== 'chase' && cm !== 'prologue';
    const d = clock.elapsedTime * loop.speed + loop.phase * laneLength(loop);
    const p = lanePoint(loop, d), q = lanePoint(loop, d + 0.6);
    const h = Math.atan2(q.x - p.x, q.z - p.z);
    let dh = h - heading.current; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    heading.current += dh * Math.min(1, dt * 12);
    motion.current.steer += (THREE.MathUtils.clamp(dh / Math.max(dt, 1e-3) * 0.25, -1, 1) - motion.current.steer) * Math.min(1, dt * 6);
    g.position.set(p.x, 0, p.z); g.rotation.y = heading.current;
    trafficBoxes[LOOPS.length + RING_CARS.length + index] = Math.abs(Math.sin(heading.current)) > 0.5 ? [p.x - 2.3, p.x + 2.3, p.z - 1, p.z + 1] : [p.x - 1, p.x + 1, p.z - 2.3, p.z + 2.3];
    const pt = patrols[index]; pt.x = p.x; pt.z = p.z; pt.h = heading.current; pt.alert = Math.max(0, pt.alert - dt);
    if (alert !== pt.alert > 0) setAlert(pt.alert > 0);
    // only while the player is out in the city
    if (st.phase !== 'explore' || cm !== 'follow' || st.tutorial || !st.sealed) { near.current = 0; return; }
    const driving = rt.mode === 'drive', ux = driving ? rt.cx : rt.px, uz = driving ? rt.cz : rt.pz;
    const dist = Math.hypot(ux - p.x, uz - p.z);
    near.current = dist < 9 ? near.current + dt : 0;
    const why = driving && Math.abs(rt.cv) > SPEEDING && dist < PATROL_SIGHT ? 'speeding past a police car'
      : near.current > 2.5 ? 'hanging around a police car' : null;
    if (why && pt.alert <= 0) { pt.alert = 4; near.current = 0; void st.spotted(why); }
  });
  return <group ref={ref}><CarModel kind={loop.kind} livery="police" flashing={alert} motion={motion} lamps /></group>;
}

/**
 * A pedestrian pacing between two points like a real person: speeds up from a standstill, slows before the end,
 * stops for a moment (sometimes checking their phone or looking around), turns round on the spot and walks back.
 */
function Pedestrian({ w }: { w: Walker }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 0 });
  const st = useRef({ d: w.offset, dir: 1, v: 0, pause: 0, yaw: 0, act: undefined as Motion['action'] });
  const [a, b, len] = useMemo(() => { const a = new THREE.Vector3(...w.a), b = new THREE.Vector3(...w.b); return [a, b, a.distanceTo(b)] as const; }, [w]);
  const pace = useMemo(() => w.speed * (0.9 + ((w.offset * 97) % 1) * 0.2), [w]);
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    dt = Math.min(dt, 0.05);
    const s = st.current, pos = s.d * len;
    if (s.pause > 0) {
      s.pause -= dt; s.v = Math.max(0, s.v - dt * 2.5); // the last step settles instead of freezing mid-stride
      if (s.pause <= 0) { s.dir = -s.dir; s.act = undefined; }
    } else {
      const left = s.dir > 0 ? len - pos : pos;
      const want = left < 2.2 ? Math.max(0.55, pace * Math.sqrt(left / 2.2)) : pace;   // slow down before stopping
      s.v += (want - s.v) * Math.min(1, dt * 2.2);                           // and ease up to walking pace
      s.d = THREE.MathUtils.clamp(s.d + (s.dir * s.v * dt) / len, 0, 1);
      if ((s.dir > 0 && s.d >= 1) || (s.dir < 0 && s.d <= 0)) {
        const r = Math.random();
        s.pause = 1.2 + Math.random() * 2.4;
        s.act = r < 0.2 ? 'Phone' : r < 0.4 ? 'LookAround' : undefined;
        if (s.act) s.pause += 2;
      }
    }
    g.position.lerpVectors(a, b, s.d);
    g.position.y = groundHeight(g.position.x, g.position.z); // feet on the pavement, the road or a lawn alike
    // face the way they are going; in a pause turn round smoothly toward the way back
    const heading = Math.atan2((b.x - a.x) * (s.pause > 0 ? -s.dir : s.dir), (b.z - a.z) * (s.pause > 0 ? -s.dir : s.dir));
    const turnNow = s.pause <= 0 || s.pause < 0.9;
    if (turnNow) { let dh = heading - s.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); s.yaw += dh * Math.min(1, dt * (s.pause > 0 ? 3.5 : 8)); }
    g.rotation.y = s.yaw;
    motion.current.speed = s.v;
    motion.current.action = s.act;
  });
  useEffect(() => { st.current.yaw = Math.atan2(b.x - a.x, b.z - a.z); }, [a, b]);
  return <group ref={ref}><Person kind={w.kind} motion={motion} /></group>;
}

// ---------- the Étoile roundabout: circling traffic and people on its pavement ----------
const onRing = (a: number, r: number) => ({ x: ARC.x + Math.cos(a) * r, z: ARC.z + Math.sin(a) * r });
const tangent = (a: number) => Math.atan2(-Math.sin(a), Math.cos(a)); // heading when moving toward increasing angle
const HERO_ANGLE = Math.atan2(TITLE_HERO.z - ARC.z, TITLE_HERO.x - ARC.x);
const RING_CARS = [
  { kind: 'sedan' as const, paint: '#5c6670', phase: 0.0 },
  { kind: 'van' as const, paint: '#e8e2d6', phase: 2.1 },
  { kind: 'hatch' as const, paint: undefined, phase: 4.2 },
];
const RING_WALKERS: Walker[] = [
  [HERO_ANGLE + 0.25, HERO_ANGLE + 0.75, 'man'], [HERO_ANGLE - 0.85, HERO_ANGLE - 0.45, 'woman'],
  [HERO_ANGLE + 1.0, HERO_ANGLE + 1.6, 'woman'], [HERO_ANGLE - 1.7, HERO_ANGLE - 1.1, 'man'],
].map(([a0, a1, kind], i) => {
  const p = onRing(a0 as number, 34), q = onRing(a1 as number, 34);
  return { kind: kind as PersonKind, a: [p.x, 0.02, p.z], b: [q.x, 0.02, q.z], speed: 1.1 + i * 0.08, offset: i * 0.27 };
});

/** Cars circling the roundabout anticlockwise, as they do around the real Étoile. */
function RingCar({ car, index, show }: { car: typeof RING_CARS[number]; index: number; show: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<CarMotion>({ speed: 8, steer: 0.25 });
  const R = 24.5, w = 8 / R;
  useFrame(({ clock }) => {
    const g = ref.current; if (!g) return;
    const a = car.phase - clock.elapsedTime * w;
    const p = onRing(a, R);
    g.position.set(p.x, 0.025, p.z);
    g.rotation.y = tangent(a) + Math.PI; // moving toward decreasing angle
    // a hidden car must not leave an invisible obstacle behind, so its box moves far off the map
    trafficBoxes[LOOPS.length + index] = show ? [p.x - 1.6, p.x + 1.6, p.z - 1.6, p.z + 1.6] : [-9999, -9998, -9999, -9998];
  });
  return <group ref={ref} visible={show}><CarModel kind={car.kind} paint={car.paint} motion={motion} /></group>;
}

/** The thief posing for the title screen, with a warm key light and a cool rim light. */
function TitleHero({ show }: { show: boolean }) {
  // Always mounted: adding or removing lights forces every shader to recompile, which flashed the
  // screen black when the game started. The lights fade to zero instead and the group is hidden.
  const key = useRef<THREE.PointLight>(null), rim = useRef<THREE.PointLight>(null);
  const H = TITLE_HERO;
  useFrame(() => {
    const k = show ? 1 : 0;
    if (key.current) key.current.intensity = 14 * ambience.dusk * k;
    if (rim.current) rim.current.intensity = 22 * ambience.dusk * k;
  });
  return (
    <>
      {/* lights stay outside the hidden group: three.js stops counting invisible lights, which would recompile shaders */}
      <pointLight ref={key} position={[H.x + H.dx * 2.2 + H.dz * 1.6, 2.6, H.z + H.dz * 2.2 - H.dx * 1.6]} color="#ffbe7a" distance={9} decay={1.5} />
      <pointLight ref={rim} position={[H.x - H.dx * 1.4 - H.dz * 0.8, 2.4, H.z - H.dz * 1.4 + H.dx * 0.8]} color="#9cc0ff" distance={7} decay={1.5} />
      <group visible={show}>
      <group position={[H.x, 0.02, H.z]} rotation-y={Math.atan2(H.dx, H.dz) + 0.5}><Person kind="thief" idle="LookAround" /></group>
      {/* the getaway car, parked at the kerb right behind him */}
      {(() => { const p = onRing(HERO_ANGLE + 0.12, 28.4); return (
        <group position={[p.x, 0, p.z]} rotation-y={tangent(HERO_ANGLE + 0.12) + Math.PI}><CarModel kind="sedan" paint="#14161b" /></group>
      ); })()}
      <TitleChase />
      <TitleRoadblock />
      {/* a frightened bystander staring at the police, and a woman running from the roadblock */}
      {(() => { const p = onRing(HERO_ANGLE + 0.085, 32.4), cop = onRing(HERO_ANGLE + 0.36, 27); return (
        <group position={[p.x, 0.02, p.z]} rotation-y={Math.atan2(cop.x - p.x, cop.z - p.z)}><Person kind="waiter" clipsFrom="informant" idle="Idle" /></group>
      ); })()}
      <TitleFleer />
      {/* a bystander in the crowd holding up a hand-painted placard, facing the camera */}
      <group position={[H.x - H.dx * 2.6 + H.dz * 2.1, 0.02, H.z - H.dz * 2.6 - H.dx * 2.1]} rotation-y={Math.atan2(H.dx, H.dz) - 0.35}>
        <Person kind="man" idle="Cheer" sign={PLACARD} />
      </group>
    </group>
    </>
  );
}

function RingCarsMount() {
  const show = useGame(s => s.phase !== 'start');
  return <>{RING_CARS.map((c, i) => <RingCar key={i} car={c} index={i} show={show} />)}</>;
}

/** Title-screen drama: a car fleeing round the Étoile with three police cruisers on its tail. */
function TitleChase() {
  const cars = useRef<(THREE.Group | null)[]>([]);
  const motion = useRef<CarMotion>({ speed: 15, steer: 0.35 });
  const R = 20, w = 15 / R;
  const gaps = [0, 0.42, 0.78, 1.12];
  useFrame(({ clock }) => {
    const a0 = 1.3 - clock.elapsedTime * w;
    gaps.forEach((g, i) => {
      const c = cars.current[i]; if (!c) return;
      const a = a0 + g, p = onRing(a, R + (i % 2 ? 0.6 : 0));
      c.position.set(p.x, 0.025, p.z);
      c.rotation.y = tangent(a) + Math.PI + (i ? Math.sin(clock.elapsedTime * 3 + i) * 0.05 : 0); // pursuers weave a little
    });
  });
  return (
    <>
      {gaps.map((_, i) => (
        <group key={i} ref={el => { cars.current[i] = el; }}>
          {i === 0 ? <CarModel kind="sedan" paint="#7a1f1f" motion={motion} /> : <CarModel kind="hatch" livery="police" flashing motion={motion} />}
        </group>
      ))}
    </>
  );
}

/** A passer-by running away from the roadblock along the pavement, looping out of shot. */
function TitleFleer() {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: 3.6 });
  const a0 = HERO_ANGLE + 0.3, a1 = HERO_ANGLE - 0.25, R = 33.2;
  useFrame(({ clock }) => {
    const g = ref.current; if (!g) return;
    const t = (clock.elapsedTime * 0.11) % 1;
    const a = a0 + (a1 - a0) * t, p = onRing(a, R);
    g.position.set(p.x, 0.02, p.z);
    g.rotation.y = tangent(a) + Math.PI; // she moves toward decreasing angle, away from the police
  });
  return <group ref={ref}><Person kind="woman" motion={motion} /></group>;
}

/** A police roadblock on the roundabout: two cruisers parked across the lane and officers standing guard. */
function TitleRoadblock() {
  const a = HERO_ANGLE + 0.36;
  const c1 = onRing(a, 27.6), c2 = onRing(a + 0.11, 25.2);
  const officers = [onRing(a - 0.06, 30.2), onRing(a + 0.04, 30.6), onRing(a + 0.17, 29.8)];
  return (
    <>
      <group position={[c1.x, 0.02, c1.z]} rotation-y={tangent(a) + 0.9}><CarModel kind="hatch" livery="police" flashing /></group>
      <group position={[c2.x, 0.02, c2.z]} rotation-y={tangent(a) - 0.7}><CarModel kind="hatch" livery="police" flashing /></group>
      {officers.map((o, i) => (
        <group key={i} position={[o.x, 0.02, o.z]} rotation-y={Math.atan2(TITLE_HERO.x - o.x, TITLE_HERO.z - o.z) + (i - 1) * 0.5}>
          <Person kind="police" idle={i === 1 ? 'Idle' : 'LookAround'} />
        </group>
      ))}
    </>
  );
}

function TitleHeroMount() {
  const show = useGame(s => s.phase === 'start');
  return <TitleHero show={show} />;
}

function PoliceCar() {
  const flashing = useGame(s => s.phase === 'reveal' || s.phase === 'done');
  return <CarModel kind="hatch" livery="police" flashing={flashing} />;
}

/** Parked and circling cars stand where the getaway drives; the police clear the streets for the cinematics. */
function ClearedForCinematics({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => { const cm = useGame.getState().camMode; if (ref.current) ref.current.visible = cm !== 'heist' && cm !== 'chase'; });
  return <group ref={ref}>{children}</group>;
}

export function Npcs() {
  return (
    <group>
      <TitleHeroMount />
      {INFORMANTS.map(i => <Informant key={i.id} id={i.id} />)}
      {WALKERS.map((w, i) => <Pedestrian key={i} w={w} />)}
      {MORE_WALKERS.map((w, i) => <Pedestrian key={'m' + i} w={w} />)}
      {LOOPS.map((l, i) => <TrafficCar key={i} loop={l} index={i} />)}
      <ClearedForCinematics><RingCarsMount /></ClearedForCinematics>
      {PATROLS.map((l, i) => <PatrolCar key={'p' + i} loop={l} index={i} />)}
      {RING_WALKERS.map((w, i) => <Pedestrian key={'r' + i} w={w} />)}
      <ClearedForCinematics>
      <group position={[PARKED.police.x, 0, PARKED.police.z]} rotation-y={PARKED.police.heading}>
        <PoliceCar />
        <group position={[-1.9, 0.28, 1.2]} rotation-y={-Math.PI / 2}><Person kind="police" idle="LookAround" /></group>
      </group>
      <group position={[PARKED.taxi.x, 0, PARKED.taxi.z]} rotation-y={PARKED.taxi.heading}>
        <CarModel kind="sedan" paint="#f1eee8" livery="taxi" />
      </group>
      {PARKED_CIVILIAN.map((c, i) => (
        <group key={i} position={[c.x, 0, c.z]} rotation-y={c.heading}><CarModel kind={c.kind} paint={c.kind === 'hatch' ? undefined : c.paint} /></group>
      ))}
      </ClearedForCinematics>
    </group>
  );
}
