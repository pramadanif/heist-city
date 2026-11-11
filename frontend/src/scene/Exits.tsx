// The roads out of the quarter. Past each exit gate a dressed boulevard runs on (asphalt, kerbs, pavements, lamps,
// a blue French direction sign over the road), and each ends on something to escape into: the elevated ring road
// with its streams of traffic, a tunnel portal by a Métro entrance, the avenue up to the opera house. The getaway's
// last shot looks down one of these.
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXITS, RING_ROAD_X, TUNNEL_Z, exitAvenue, type Exit } from '../game/world';
import { usePbr } from './Landscape';
import { MetroEntrance } from './Paris';

const ROAD = 9, KERB = 4.55, PAVE_IN = 4.5, PAVE_OUT = 11.5;

/** A French motorway-style direction sign: white text on blue, with a white border and an arrow. */
function signTexture(title: string, sub: string) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 288;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1c4fa6'; g.fillRect(0, 0, 1024, 288);
  g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.strokeRect(14, 14, 996, 260);
  g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
  g.font = '700 104px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.fillText(title, 150, 112);
  g.font = '600 64px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.fillText(sub, 150, 212);
  // straight-ahead arrow
  g.beginPath(); g.moveTo(78, 60); g.lineTo(118, 112); g.lineTo(92, 112); g.lineTo(92, 236); g.lineTo(64, 236); g.lineTo(64, 112); g.lineTo(38, 112); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const SIGNS: Record<Exit['side'], [string, string] | null> = {
  N: ['Gare du Nord', 'A1 · Lille'],
  E: ['Périphérique', 'Toutes directions'],
  S: ['Porte d’Orléans', 'Tunnel · A6'],
  W: null,
};

const concrete = new THREE.MeshStandardMaterial({ color: '#b8b3aa', roughness: 0.92 });
const darkConcrete = new THREE.MeshStandardMaterial({ color: '#3a3c41', roughness: 0.95 });
const steel = new THREE.MeshStandardMaterial({ color: '#7d828a', metalness: 0.7, roughness: 0.4 });
const sodium = new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffae4a', emissiveIntensity: 3, toneMapped: false });
const warmGlass = new THREE.MeshStandardMaterial({ color: '#fff1cf', emissive: '#ffc777', emissiveIntensity: 2.4, toneMapped: false });
const iron = new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.75, roughness: 0.4 });

/** Lamp posts as two instanced meshes (pole, lantern) for all the boulevards together. */
function lampInstances(spots: THREE.Vector3[]) {
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.13, 5.6, 8), iron, spots.length);
  const lantern = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.24, 0.6, 4, 1).rotateY(Math.PI / 4), warmGlass, spots.length);
  const o = new THREE.Object3D();
  spots.forEach((p, i) => {
    o.position.set(p.x, p.y + 2.8, p.z); o.updateMatrix(); pole.setMatrixAt(i, o.matrix);
    o.position.set(p.x, p.y + 5.9, p.z); o.updateMatrix(); lantern.setMatrixAt(i, o.matrix);
  });
  return [pole, lantern];
}

function Boulevard({ exit }: { exit: Exit }) {
  const av = exitAvenue(exit), L = av.length;
  const asphalt = usePbr('asphalt_02', [ROAD / 8, L / 8], { normalScale: 0.8 });
  const paving = usePbr('precast_stone_paving', [(PAVE_OUT - PAVE_IN) / 2.2, L / 2.2], { normalScale: 1 });
  const yaw = Math.atan2(av.dx, av.dz);
  // the avenue north already has the long riverside promenade on its west side (local +x after the half turn)
  const sides = exit.side === 'N' ? [-1] : [-1, 1];
  const sign = useMemo(() => { const s = SIGNS[exit.side]; return s ? signTexture(s[0], s[1]) : null; }, [exit.side]);
  const dashes = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.18, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }), Math.ceil(L / 7));
    const o = new THREE.Object3D(); let i = 0;
    for (let z = 4; z < L; z += 7) { o.position.set(0, 0.012, z); o.updateMatrix(); m.setMatrixAt(i++, o.matrix); }
    m.count = i; return m;
  }, [L]);
  const lamps = useMemo(() => {
    const spots: THREE.Vector3[] = [];
    // (on the Metro boulevard, none past the tunnel mouth)
    const stop = exit.side === 'S' ? TUNNEL_Z - av.z - 2 : L;
    for (let z = 10; z < L; z += 24) for (const s of sides) { const zz = z + (s > 0 ? 12 : 0); if (zz < stop) spots.push(new THREE.Vector3(s * 5.4, 0.28, zz)); }
    return lampInstances(spots);
  }, [L, sides, exit.side, av.z]);
  if (!L) return null;
  return (
    <group position={[av.x, 0, av.z]} rotation-y={yaw}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.008, L / 2]} receiveShadow>
        <planeGeometry args={[ROAD, L]} />
        <meshStandardMaterial {...asphalt} color="#d4d0d8" polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <primitive object={dashes} />
      {sides.map(s => (
        <group key={s}>
          <mesh position={[s * (PAVE_IN + PAVE_OUT) / 2, 0.14, L / 2]} receiveShadow>
            <boxGeometry args={[PAVE_OUT - PAVE_IN, 0.28, L]} />
            <meshStandardMaterial {...paving} color="#dcd8d2" />
          </mesh>
          <mesh position={[s * KERB, 0.15, L / 2]} material={concrete} receiveShadow><boxGeometry args={[0.3, 0.3, L]} /></mesh>
        </group>
      ))}
      {lamps.map((m, i) => <primitive key={i} object={m} />)}
      {sign && (
        // a gantry over the road, its sign facing the traffic leaving the city
        <group position={[0, 0, av.sign]}>
          {[-1, 1].map(s => <mesh key={s} material={steel} position={[s * 6.4, 3.6, 0]} castShadow><cylinderGeometry args={[0.18, 0.22, 7.2, 10]} /></mesh>)}
          <mesh material={steel} position={[0, 7.0, 0]}><boxGeometry args={[13.4, 0.35, 0.35]} /></mesh>
          <mesh position={[0, 5.75, -0.05]} rotation-y={Math.PI}><planeGeometry args={[8.6, 2.42]} /><meshStandardMaterial map={sign} roughness={0.5} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.18} /></mesh>
          <mesh material={steel} position={[0, 5.75, 0.02]}><boxGeometry args={[8.7, 2.5, 0.06]} /></mesh>
        </group>
      )}
    </group>
  );
}

/** The elevated ring road: a long concrete deck on piers, sodium lamps, and two streams of traffic. */
function RingRoad() {
  const x0 = RING_ROAD_X, Y = 7.2, Z0 = -600, Z1 = 800, LEN = Z1 - Z0;
  const cars = 56;
  const traffic = useMemo(() => {
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.3, 4.3), new THREE.MeshStandardMaterial({ color: '#1c1e22', metalness: 0.5, roughness: 0.4 }), cars);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.22, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 5.4), toneMapped: false }), cars);
    const tail = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.2, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.3, 0.2), toneMapped: false }), cars);
    for (const m of [body, head, tail]) m.frustumCulled = false;
    const lanes = Array.from({ length: cars }, (_, i) => ({ lane: [-6, -2.6, 2.6, 6][i % 4], phase: (i * 0.618) % 1, speed: 22 + (i % 5) * 3 }));
    return { body, head, tail, lanes };
  }, []);
  const pieces = useMemo(() => {
    const piers: number[] = [];
    for (let z = Z0 + 18; z < Z1; z += 36) if (Math.abs(z - 90) > 18) piers.push(z);
    piers.push(90 - 14, 90 + 14); // either side of the boulevard passing underneath
    const col = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.85, 1.0, Y - 0.6, 14), concrete, piers.length * 2);
    const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(15, 1.0, 2.2), concrete, piers.length);
    const lampPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 8, 8), steel, Math.ceil(LEN / 32) * 2);
    const lampHead = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.22, 0.5), sodium, Math.ceil(LEN / 32) * 2);
    const o = new THREE.Object3D(); let k = 0, n = 0;
    piers.forEach((z, i) => {
      for (const s of [-1, 1]) { o.position.set(x0 + s * 5, (Y - 0.6) / 2, z); o.updateMatrix(); col.setMatrixAt(k++, o.matrix); }
      o.position.set(x0, Y - 1.1, z); o.updateMatrix(); cap.setMatrixAt(i, o.matrix);
    });
    for (let z = Z0 + 16; z < Z1; z += 32) for (const s of [-1, 1]) {
      o.position.set(x0 + s * 8.2, Y + 0.65 + 4, z); o.rotation.set(0, 0, 0); o.updateMatrix(); lampPole.setMatrixAt(n, o.matrix);
      o.position.set(x0 + s * 7.6, Y + 0.65 + 8, z); o.updateMatrix(); lampHead.setMatrixAt(n++, o.matrix);
    }
    lampPole.count = lampHead.count = n;
    return [col, cap, lampPole, lampHead];
  }, []);
  const sign = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#b8b3aa'; g.fillRect(0, 0, 2048, 128);
    g.fillStyle = '#2b2d31'; g.font = '700 84px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('BOULEVARD  PÉRIPHÉRIQUE', 1024, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, { body, head, tail, lanes } = traffic;
    lanes.forEach((c, i) => {
      const dir = c.lane > 0 ? 1 : -1; // right-hand traffic: each carriageway runs one way
      const z = Z0 + (((c.phase * LEN + dir * t * c.speed) % LEN) + LEN) % LEN;
      o.position.set(x0 + c.lane, Y + 1.3, z); o.rotation.set(0, dir > 0 ? 0 : Math.PI, 0); o.updateMatrix(); body.setMatrixAt(i, o.matrix);
      o.position.set(x0 + c.lane, Y + 1.0, z + dir * 2.18); o.updateMatrix(); head.setMatrixAt(i, o.matrix);
      o.position.set(x0 + c.lane, Y + 1.15, z - dir * 2.18); o.updateMatrix(); tail.setMatrixAt(i, o.matrix);
    });
    body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = tail.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh material={concrete} position={[x0, Y, (Z0 + Z1) / 2]} receiveShadow castShadow><boxGeometry args={[18, 1.3, LEN]} /></mesh>
      <mesh material={darkConcrete} position={[x0, Y + 0.66, (Z0 + Z1) / 2]}><boxGeometry args={[16.4, 0.02, LEN]} /></mesh>
      {[-1, 1].map(s => <mesh key={s} material={concrete} position={[x0 + s * 8.75, Y + 1.1, (Z0 + Z1) / 2]}><boxGeometry args={[0.5, 0.9, LEN]} /></mesh>)}
      {/* the name along the deck's face, above the boulevard */}
      <mesh position={[x0 - 9.02, Y, 90]} rotation-y={-Math.PI / 2}><planeGeometry args={[34, 1.1]} /><meshStandardMaterial map={sign} roughness={0.9} /></mesh>
      {pieces.map((m, i) => <primitive key={i} object={m} />)}
      <primitive object={traffic.body} /><primitive object={traffic.head} /><primitive object={traffic.tail} />
    </group>
  );
}

/**
 * The road dives under a landscaped mound: a stone retaining wall with a segmental arch for the portal, grass
 * banks sloping away on both sides, and the tunnel inside lit by rows of sodium lamps.
 */
function Tunnel() {
  const x0 = 60, z0 = TUNNEL_Z, D = 32, H = 6.4, half = 6.8, TOP = 8.4, BANK = 18; // ends just short of the Panthéon
  // (the extruded faces carry UVs in metres: one slab tile about every 2.2 m, the lawn every 3 m)
  const stone = usePbr('precast_stone_paving', [0.45, 0.45], { normalScale: 0.8 });
  const lawn = usePbr('leafy_grass', [0.33, 0.33], { normalScale: 0.8 });
  const lights = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.12, 1.4), sodium, Math.ceil(D / 5) * 2);
    const o = new THREE.Object3D(); let i = 0;
    for (let z = 3; z < D; z += 5) for (const s of [-1, 1]) { o.position.set(x0 + s * (half - 1.2), H - 0.25, z0 + z); o.updateMatrix(); m.setMatrixAt(i++, o.matrix); }
    m.count = i; return m;
  }, []);
  const geo = useMemo(() => {
    // a grass bank: vertical against the tunnel, sloping down to the street outside
    const bank = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(BANK, 0), new THREE.Vector2(6, TOP), new THREE.Vector2(0, TOP)]);
    const bankGeo = new THREE.ExtrudeGeometry(bank, { depth: D, bevelEnabled: false });
    // the retaining wall: the mound's front outline with an arched opening for the road
    const wall = new THREE.Shape([
      new THREE.Vector2(-(half + BANK), 0), new THREE.Vector2(half + BANK, 0), new THREE.Vector2(half + 6, TOP + 0.6), new THREE.Vector2(-(half + 6), TOP + 0.6),
    ]);
    const arch = new THREE.Path();
    arch.moveTo(-half, 0); arch.lineTo(-half, H - 2); arch.absellipse(0, H - 2, half, 2, Math.PI, 0, true); arch.lineTo(half, 0); arch.lineTo(-half, 0);
    wall.holes.push(arch);
    const wallGeo = new THREE.ExtrudeGeometry(wall, { depth: 1.2, bevelEnabled: false, curveSegments: 24 });
    return { bankGeo, wallGeo };
  }, []);
  const label = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
    const g = c.getContext('2d')!;
    g.fillStyle = '#1c4fa6'; g.fillRect(0, 0, 1024, 160); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 140);
    g.fillStyle = '#fff'; g.font = '700 92px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('Tunnel de la Porte', 512, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  return (
    <group>
      {/* grass banks either side, and the lawn roof over the tunnel */}
      {[-1, 1].map(s => (
        <mesh key={s} geometry={geo.bankGeo} position={[x0 + s * half, 0, z0]} scale={[s, 1, 1]} receiveShadow>
          <meshStandardMaterial {...lawn} color="#b9b79a" side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh position={[x0, (H + TOP) / 2, z0 + D / 2]} receiveShadow><boxGeometry args={[half * 2, TOP - H, D]} /><meshStandardMaterial {...lawn} color="#b9b79a" /></mesh>
      {/* the stone face with its arch, a coping and a balustrade along the top */}
      {/* (floodlit, like the city's monuments at night) */}
      <mesh geometry={geo.wallGeo} position={[x0, 0, z0 - 1.2]} receiveShadow castShadow><meshStandardMaterial {...stone} color="#e8decb" emissive="#4a3a28" emissiveIntensity={0.35} /></mesh>
      <mesh position={[x0, TOP + 0.75, z0 - 0.6]}><boxGeometry args={[(half + 6) * 2 + 0.6, 0.3, 1.5]} /><meshStandardMaterial {...stone} color="#efe9dc" /></mesh>
      {Array.from({ length: 21 }, (_, k) => <mesh key={k} position={[x0 - (half + 5.5) + k * ((half + 5.5) * 2 / 20), TOP + 1.3, z0 - 0.6]}><cylinderGeometry args={[0.1, 0.13, 0.8, 8]} /><meshStandardMaterial color="#efe9dc" roughness={0.8} /></mesh>)}
      <mesh position={[x0, TOP + 1.75, z0 - 0.6]}><boxGeometry args={[(half + 5.5) * 2 + 0.4, 0.14, 0.4]} /><meshStandardMaterial color="#efe9dc" roughness={0.8} /></mesh>
      {/* inside: dark walls and ceiling, the lamps running away into the dark */}
      {[-1, 1].map(s => <mesh key={s} material={darkConcrete} position={[x0 + s * (half - 0.1), H / 2, z0 + D / 2]}><boxGeometry args={[0.2, H, D]} /></mesh>)}
      <mesh material={darkConcrete} position={[x0, H, z0 + D / 2]}><boxGeometry args={[half * 2, 0.2, D]} /></mesh>
      <mesh material={darkConcrete} position={[x0, H / 2, z0 + D]}><boxGeometry args={[half * 2, H, 0.2]} /></mesh>
      <primitive object={lights} />
      <mesh position={[x0, H + 0.95, z0 - 1.25]} rotation-y={Math.PI}><planeGeometry args={[8, 1.25]} /><meshStandardMaterial map={label} roughness={0.5} emissive="#ffffff" emissiveMap={label} emissiveIntensity={0.15} /></mesh>
    </group>
  );
}

export function ExitRoads() {
  return (
    <group>
      {EXITS.map(e => <Boulevard key={e.name} exit={e} />)}
      <RingRoad />
      <Tunnel />
      <MetroEntrance x={60 + 8} z={TUNNEL_Z - 12} />
    </group>
  );
}
