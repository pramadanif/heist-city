// Informants, pedestrians and parked cars that make the street feel alive.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CELL, INFORMANTS, PARKED, PARKED_CIVILIAN, PROMENADE_X, cellCenter } from '../game/world';
import { useGame } from '../game/store';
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
export const trafficBoxes: [number, number, number, number][] = [];
const LOOPS = [
  { x0: CELL * 1, x1: CELL * 3, z0: CELL * 1, z1: CELL * 3, kind: 'sedan' as const, paint: '#5c6670', speed: 9, phase: 0 },
  { x0: CELL * 1, x1: CELL * 3, z0: CELL * 1, z1: CELL * 3, kind: 'van' as const, paint: '#e8e2d6', speed: 9, phase: 0.5 },
  { x0: CELL * 5, x1: CELL * 7, z0: CELL * 5, z1: CELL * 7, kind: 'suv' as const, paint: '#7a1f1f', speed: 10, phase: 0.2 },
  { x0: CELL * 5, x1: CELL * 7, z0: CELL * 1, z1: CELL * 3, kind: 'coupe' as const, paint: '#d8d4cc', speed: 10, phase: 0.7 },
];

function TrafficCar({ loop, index }: { loop: typeof LOOPS[number]; index: number }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<CarMotion>({ speed: loop.speed, steer: 0 });
  const lane = 2;
  useFrame(({ clock }) => {
    const g = ref.current; if (!g) return;
    const w = loop.x1 - loop.x0, h = loop.z1 - loop.z0, per = 2 * (w + h);
    let d = ((clock.elapsedTime * loop.speed) / per + loop.phase) % 1 * per;
    let x: number, z: number, heading: number;
    // clockwise seen from above, keeping to the right-hand lane as in France
    if (d < w) { x = loop.x0 + d; z = loop.z0 + lane; heading = Math.PI / 2; }
    else if ((d -= w) < h) { x = loop.x1 - lane; z = loop.z0 + d; heading = 0; }
    else if ((d -= h) < w) { x = loop.x1 - d; z = loop.z1 - lane; heading = -Math.PI / 2; }
    else { d -= w; x = loop.x0 + lane; z = loop.z1 - d; heading = Math.PI; }
    g.position.set(x, 0, z);
    g.rotation.y = heading;
    trafficBoxes[index] = Math.abs(Math.sin(heading)) > 0.5 ? [x - 2.3, x + 2.3, z - 1, z + 1] : [x - 1, x + 1, z - 2.3, z + 2.3];
  });
  return <group ref={ref}><CarModel kind={loop.kind} paint={loop.paint} motion={motion} /></group>;
}

function Pedestrian({ w }: { w: Walker }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useRef<Motion>({ speed: w.speed });
  const a = new THREE.Vector3(...w.a), b = new THREE.Vector3(...w.b);
  const len = a.distanceTo(b);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const d = (clock.elapsedTime * w.speed + w.offset * len * 2) % (len * 2);
    const forward = d < len;
    const t = forward ? d / len : 2 - d / len;
    ref.current.position.lerpVectors(a, b, t);
    const dir = forward ? b.clone().sub(a) : a.clone().sub(b);
    ref.current.rotation.y = Math.atan2(dir.x, dir.z);
  });
  return <group ref={ref}><Person kind={w.kind} motion={motion} /></group>;
}

export function Npcs() {
  const phase = useGame(s => s.phase);
  return (
    <group>
      {INFORMANTS.map(i => <Informant key={i.id} id={i.id} />)}
      {WALKERS.map((w, i) => <Pedestrian key={i} w={w} />)}
      {MORE_WALKERS.map((w, i) => <Pedestrian key={'m' + i} w={w} />)}
      {LOOPS.map((l, i) => <TrafficCar key={i} loop={l} index={i} />)}
      <group position={[PARKED.police.x, 0, PARKED.police.z]} rotation-y={PARKED.police.heading}>
        <CarModel kind="hatch" livery="police" flashing={phase === 'reveal' || phase === 'done'} />
        <group position={[-1.9, 0.28, 1.2]} rotation-y={-Math.PI / 2}><Person kind="police" idle="LookAround" /></group>
      </group>
      <group position={[PARKED.taxi.x, 0, PARKED.taxi.z]} rotation-y={PARKED.taxi.heading}>
        <CarModel kind="sedan" paint="#f1eee8" livery="taxi" />
      </group>
      {PARKED_CIVILIAN.map((c, i) => (
        <group key={i} position={[c.x, 0, c.z]} rotation-y={c.heading}><CarModel kind={c.kind} paint={c.kind === 'hatch' ? undefined : c.paint} /></group>
      ))}
    </group>
  );
}
