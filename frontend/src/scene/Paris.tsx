// The parts of Paris around the playable quarter: Place de l'Étoile with its ring road and
// radiating avenues, the Champ de Mars under the Eiffel Tower, an instanced skyline of
// Haussmann blocks, and street furniture (Morris columns, Wallace fountains, a Métro entrance, flags).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ARC, CELL, EIFFEL, EXITS, MONUMENTS, N, PLAZA, PROMENADE_X, QUAY_X, RIVER_W, VAULTS, W, cellCenter, RING_ROAD_X } from '../game/world';
import { CITY, GROUND_H, SLAB } from '../game/cityGen';
import { usePbr } from './Landscape';
import { chunkedInstances } from './chunk';
import { facade } from './Buildings';
import { Lamp } from './Props';
import { ambience } from '../game/ambience';

export const ETOILE = { inner: 17, outer: 31, walk: 36 };

export function Etoile() {
  const asphalt = usePbr('asphalt_02', [14, 14], { normalScale: 0.8 });
  const cobble = usePbr('cobblestone_pavement', [10, 10]);
  const pave = usePbr('patterned_paving', [24, 24], { normalScale: 0.8 });
  const spokes = useMemo(() => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2), []);
  const marks = useMemo(() => {
    // dashed lane rings on the roundabout
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 2.4), new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }), 400);
    const o = new THREE.Object3D(); let i = 0;
    for (const r of [ETOILE.inner + 4.7, ETOILE.inner + 9.4]) for (let a = 0; a < Math.PI * 2; a += 4.5 / r) {
      o.position.set(ARC.x + Math.cos(a) * r, 0.055, ARC.z + Math.sin(a) * r);
      o.rotation.set(-Math.PI / 2, 0, -a); o.updateMatrix(); m.setMatrixAt(i++, o.matrix);
    }
    m.count = i; return m;
  }, []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[ARC.x, 0.03, ARC.z]} receiveShadow>
        <ringGeometry args={[ETOILE.outer, ETOILE.walk, 96]} />
        <meshStandardMaterial {...pave} color="#e8ddd2" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[ARC.x, 0.04, ARC.z]} receiveShadow>
        <ringGeometry args={[ETOILE.inner, ETOILE.outer, 96]} />
        <meshStandardMaterial {...asphalt} color="#dedae2" />
      </mesh>
      {/* raised cobbled island under the Arc */}
      <mesh position={[ARC.x, 0.12, ARC.z]} receiveShadow castShadow>
        <cylinderGeometry args={[ETOILE.inner, ETOILE.inner + 0.3, 0.24, 96]} />
        <meshStandardMaterial {...cobble} color="#cfc2b1" />
      </mesh>
      {/* diagonal avenues radiating from the roundabout into the surrounding blocks' corners */}
      {spokes.filter((_, i) => i % 3 !== 0).map(a => (
        <mesh key={a} rotation-x={-Math.PI / 2} rotation-z={-a} position={[ARC.x + Math.cos(a) * (ETOILE.outer + 4), 0.015, ARC.z + Math.sin(a) * (ETOILE.outer + 4)]} receiveShadow>
          <planeGeometry args={[10, 8]} />
          <meshStandardMaterial {...asphalt} color="#dedae2" />
        </mesh>
      ))}
      <primitive object={marks} />
    </group>
  );
}

/**
 * The Champ de Mars and the tower's surroundings, laid out like the real thing: a pale gravel esplanade under
 * the tower, an alley of lawns and trees down to the river, and the long parterres running away from it with
 * rows of trimmed trees and lamp posts. Haussmann blocks (the skyline) line both sides.
 */
export function ChampDeMars() {
  const lawn = usePbr('leafy_grass', [24, 12], { normalScale: 0.8 });
  const gravel = usePbr('coast_sand_01', [60, 12], { normalScale: 0.5 });
  const paving = usePbr('precast_stone_paving', [56, 56], { normalScale: 0.8 });
  const lawnSmall = usePbr('leafy_grass', [8, 8], { normalScale: 0.8 });
  const pool = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }, []);
  const E = EIFFEL;
  // [x0, x1, z0, z1] rectangles in world space
  const lawns = useMemo(() => {
    const out: number[][] = [];
    // between the tower and the river, either side of the Bridge axis
    out.push([E.x + 66, QUAY_X - RIVER_W - 14, E.z - 58, E.z - 22], [E.x + 66, QUAY_X - RIVER_W - 14, E.z + 22, E.z + 58]);
    // the long parterres, cut by cross paths every 90 m
    for (let x = E.x - 70; x > E.x - 560; x -= 90) out.push([x - 82, x, E.z - 60, E.z - 18], [x - 82, x, E.z + 18, E.z + 60]);
    return out;
  }, [E.x, E.z]);
  const { trunks, crowns, posts, lanterns } = useMemo(() => {
    const t: THREE.Matrix4[] = [], c: THREE.Matrix4[] = [], p: THREE.Matrix4[] = [], l: THREE.Matrix4[] = [];
    const o = new THREE.Object3D();
    const tree = (x: number, z: number) => {
      o.position.set(x, 1.6, z); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); t.push(o.matrix.clone());
      // trimmed into a box, as the Champ de Mars plane trees are
      o.position.set(x, 5.6, z); o.rotation.set(0, (x * 0.13) % 0.3, 0); o.scale.set(5.6, 4.6, 5.6); o.updateMatrix(); c.push(o.matrix.clone());
    };
    const lamp = (x: number, z: number) => {
      o.position.set(x, 2.3, z); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); p.push(o.matrix.clone());
      o.position.set(x, 4.75, z); o.updateMatrix(); l.push(o.matrix.clone());
    };
    for (let x = E.x - 72; x > E.x - 640; x -= 12) { tree(x, E.z - 66); tree(x, E.z + 66); }
    for (let x = E.x + 70; x < QUAY_X - RIVER_W - 16; x += 12) { tree(x, E.z - 63); tree(x, E.z + 63); }
    for (let x = E.x - 80; x > E.x - 640; x -= 30) { lamp(x, E.z - 15); lamp(x, E.z + 15); }
    for (let x = E.x + 72; x < QUAY_X - RIVER_W - 16; x += 24) { lamp(x, E.z - 19); lamp(x, E.z + 19); }
    for (const [dx, dz] of [[-62, -62], [62, -62], [-62, 62], [62, 62]]) lamp(E.x + dx, E.z + dz);
    return { trunks: t, crowns: c, posts: p, lanterns: l };
  }, [E.x, E.z]);
  const meshes = useMemo(() => [
    chunkedInstances(new THREE.CylinderGeometry(0.22, 0.32, 3.2, 8), new THREE.MeshStandardMaterial({ color: '#4a3b2c', roughness: 0.9 }), trunks, { shadows: false, size: 120 }),
    chunkedInstances(new RoundedBoxGeometry(1, 1, 1, 2, 0.18), new THREE.MeshStandardMaterial({ color: '#7a5f28', roughness: 0.95 }), crowns, { shadows: false, size: 120 }),
    chunkedInstances(new THREE.CylinderGeometry(0.07, 0.12, 4.6, 8), IRON, posts, { shadows: false, size: 120 }),
    chunkedInstances(new THREE.BoxGeometry(0.45, 0.6, 0.45), new THREE.MeshStandardMaterial({ color: '#fff1cf', emissive: '#ffc777', emissiveIntensity: 2.2, toneMapped: false }), lanterns, { shadows: false, size: 120 }),
  ], [trunks, crowns, posts, lanterns]);
  return (
    <group>
      {/* pale gravel over the whole park, a stone esplanade under the tower */}
      <mesh rotation-x={-Math.PI / 2} position={[(E.x - 650 + QUAY_X - RIVER_W - 12) / 2, 0.07, E.z]} receiveShadow>
        <planeGeometry args={[QUAY_X - RIVER_W - 12 - (E.x - 650), 150]} />
        <meshStandardMaterial {...gravel} color="#d8cdb6" roughness={1} />
      </mesh>
      {/* stone-paved esplanade under the tower, with a lawn bed in each quarter between the legs */}
      <mesh rotation-x={-Math.PI / 2} position={[E.x, 0.16, E.z]} receiveShadow>
        <planeGeometry args={[124, 124]} />
        <meshStandardMaterial {...paving} color="#cfc8ba" />
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[E.x + sx * 46, 0.27, E.z + sz * 46]} receiveShadow>
          <boxGeometry args={[26, 0.2, 26]} />
          <meshStandardMaterial {...lawnSmall} color="#c9c2a8" />
        </mesh>
      ))}
      {/* warm floodlight pools at the four feet */}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => (
        <mesh key={`g${sx}${sz}`} rotation-x={-Math.PI / 2} position={[E.x + sx * 22, 0.22, E.z + sz * 22]}>
          <circleGeometry args={[14, 32]} />
          <meshBasicMaterial map={pool} color={new THREE.Color(1.4, 0.9, 0.45)} transparent opacity={0.55} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {lawns.map(([x0, x1, z0, z1], i) => (
        <group key={i}>
          <mesh position={[(x0 + x1) / 2, 0.12, (z0 + z1) / 2]} receiveShadow>
            <boxGeometry args={[Math.abs(x1 - x0), 0.2, z1 - z0]} />
            <meshStandardMaterial {...lawn} color="#c9c2a8" />
          </mesh>
        </group>
      ))}
      {meshes.map((m, i) => <primitive key={i} object={m} />)}
    </group>
  );
}

/** Facade texture for distant blocks: limestone with rows of tall windows and a darker shop floor. */
function skylineFacade() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ece0cb'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) {
    g.fillStyle = Math.random() < 0.08 ? '#f3d9a4' : '#3a4656';
    g.fillRect(x * 32 + 10, 20 + y * 38, 12, 24);
    g.fillStyle = '#2a2f36'; g.fillRect(x * 32 + 8, 20 + y * 38 + 24, 16, 2);
  }
  g.fillStyle = '#6f5a4b'; g.fillRect(0, 216, 256, 40);
  g.fillStyle = '#f6efe3'; g.fillRect(0, 208, 256, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Hundreds of Haussmann blocks beyond the playable quarter, two draw calls in total. */
export function Skyline() {
  const { bodies, roofs } = useMemo(() => {
    let seed = 9; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spots: { x: number; z: number; w: number; d: number; h: number }[] = [];
    // keep-clear zones as [minX, maxX, minZ, maxZ]: the quarter with its outer streets and pavements, the avenue,
    // the Ring Road exit, the Champ de Mars and the Seine. A block may not overlap any of them.
    const clear: [number, number, number, number][] = [
      [-36, W + 14, -44, W + 14],
      [-12, 12, -2000, 2000],
      [W, 2000, CELL * 3 - 12, CELL * 3 + 12],
      [CELL * 2 - 12, CELL * 2 + 12, W, 2000],                    // the street out to the Metro exit
      [RING_ROAD_X - 16, RING_ROAD_X + 16, -2000, 2000],         // the elevated ring road
      [EIFFEL.x - 660, EIFFEL.x + 130, EIFFEL.z - 92, EIFFEL.z + 92],
      [QUAY_X - RIVER_W - 36, QUAY_X + 4, -2000, 2000],
      ...MONUMENTS.map(m => [m.x - 116, m.x + 116, m.z - 126, m.z + 126] as [number, number, number, number]),
    ];
    const busy = (x: number, z: number, w: number, d: number) =>
      clear.some(([x0, x1, z0, z1]) => x + w / 2 > x0 && x - w / 2 < x1 && z + d / 2 > z0 && z - d / 2 < z1);
    for (let x = -700; x < 760; x += 34) for (let z = -1100; z < 700; z += 34) {
      const w = 22 + rand() * 8, d = 22 + rand() * 8, h = 17 + rand() * 6;
      const px = x + (rand() - 0.5) * 6, pz = z + (rand() - 0.5) * 6;
      if (busy(px, pz, w, d)) continue;
      // spokes out of the Étoile stay open as avenues
      spots.push({ x: px, z: pz, w, d, h });
    }
    const facadeTex = skylineFacade(); facadeTex.wrapS = THREE.RepeatWrapping;
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.9 }), spots.length);
    const roofGeo = new THREE.CylinderGeometry(0.5 * 0.72, 0.5 * 1.02, 1, 4, 1).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, Math.SQRT2);
    const roof = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ color: '#4c4f55', roughness: 0.8, metalness: 0.15 }), spots.length);
    const o = new THREE.Object3D(); const col = new THREE.Color();
    spots.forEach((s, i) => {
      o.position.set(s.x, s.h / 2, s.z); o.rotation.set(0, 0, 0); o.scale.set(s.w, s.h, s.d); o.updateMatrix(); body.setMatrixAt(i, o.matrix);
      body.setColorAt(i, col.setHSL(0.09, 0.25, 0.86 + rand() * 0.08));
      o.position.set(s.x, s.h + 2.2, s.z); o.scale.set(s.w, 4.4, s.d); o.updateMatrix(); roof.setMatrixAt(i, o.matrix);
    });
    body.castShadow = roof.castShadow = false; body.receiveShadow = roof.receiveShadow = true;
    return { bodies: body, roofs: roof };
  }, []);
  return <><primitive object={bodies} /><primitive object={roofs} /></>;
}

// ---------- street furniture ----------

const IRON = new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.6, roughness: 0.45 }); // cast iron, painted near-black

function posterTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  const cols = ['#c8322b', '#f2c14e', '#1d3557', '#e9e3d5', '#2a9d8f', '#e76f51', '#264653', '#f4a261'];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = cols[i]; g.fillRect(i * 64, 0, 62, 128);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'italic 700 18px "Playfair Display", Georgia, serif';
    g.fillText(['Opera', 'Cinema', 'Expo', 'Theatre', 'Jazz', 'Ballet', 'Museum', 'Concert'][i], i * 64 + 4, 30);
    g.fillRect(i * 64 + 6, 50, 50, 3); g.fillRect(i * 64 + 6, 60, 36, 3);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

function MorrisColumn({ x, z }: { x: number; z: number }) {
  const posters = useMemo(posterTexture, []);
  return (
    <group position={[x, 0.28, z]}>
      <mesh material={IRON} position={[0, 0.25, 0]} castShadow><cylinderGeometry args={[0.72, 0.8, 0.5, 24]} /></mesh>
      <mesh position={[0, 1.75, 0]} castShadow><cylinderGeometry args={[0.6, 0.6, 2.5, 32, 1, true]} /><meshStandardMaterial map={posters} roughness={0.8} /></mesh>
      <mesh material={IRON} position={[0, 3.1, 0]} castShadow><cylinderGeometry args={[0.7, 0.62, 0.22, 24]} /></mesh>
      <mesh material={IRON} position={[0, 3.45, 0]} castShadow><sphereGeometry args={[0.66, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh material={IRON} position={[0, 4.2, 0]}><coneGeometry args={[0.12, 0.6, 12]} /></mesh>
    </group>
  );
}

function WallaceFountain({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0.28, z]}>
      <mesh material={IRON} position={[0, 0.35, 0]} castShadow><cylinderGeometry args={[0.55, 0.65, 0.7, 8]} /></mesh>
      {[0, 1, 2, 3].map(i => (
        <mesh key={i} material={IRON} position={[Math.cos(i * Math.PI / 2 + Math.PI / 4) * 0.32, 1.25, Math.sin(i * Math.PI / 2 + Math.PI / 4) * 0.32]} castShadow>
          <cylinderGeometry args={[0.07, 0.09, 1.1, 8]} />
        </mesh>
      ))}
      <mesh material={IRON} position={[0, 1.9, 0]} castShadow><cylinderGeometry args={[0.5, 0.45, 0.18, 8]} /></mesh>
      <mesh material={IRON} position={[0, 2.2, 0]} castShadow><sphereGeometry args={[0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh material={IRON} position={[0, 2.75, 0]}><coneGeometry args={[0.07, 0.35, 8]} /></mesh>
    </group>
  );
}

function metroSign() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3e3b0'; g.fillRect(0, 0, 1024, 160);
  g.strokeStyle = '#1d1f23'; g.lineWidth = 10; g.strokeRect(5, 5, 1014, 150);
  g.fillStyle = '#1d1f23'; g.font = 'italic 700 96px "Playfair Display", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('Metro', 512, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Art Nouveau Métro entrance: two curling green stems with amber lamps and the enamel sign. */
export function MetroEntrance({ x, z }: { x: number; z: number }) {
  const sign = useMemo(metroSign, []);
  const stem = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.2, 0), new THREE.Vector3(0.15, 3.2, 0), new THREE.Vector3(0.6, 3.7, 0), new THREE.Vector3(1.05, 3.55, 0),
  ]), 32, 0.06, 8), []);
  return (
    <group position={[x, 0.28, z]}>
      {[-1, 1].map(s => (
        <group key={s} position={[s * 2.1, 0, 0]} scale={[-s, 1, 1]}>
          <mesh material={IRON} geometry={stem} castShadow />
          <mesh position={[1.1, 3.4, 0]} rotation-z={0.4}><sphereGeometry args={[0.2, 16, 10]} /><meshStandardMaterial color="#ff8a3d" emissive="#ff6a1a" emissiveIntensity={2.5} toneMapped={false} /></mesh>
        </group>
      ))}
      <mesh position={[0, 2.85, 0]}><planeGeometry args={[3.2, 0.5]} /><meshStandardMaterial map={sign} side={THREE.DoubleSide} roughness={0.5} /></mesh>
      {/* railing around the stairwell */}
      {[-1.9, 1.9].map(s => <mesh key={s} material={IRON} position={[s, 0.55, -1.8]} castShadow><boxGeometry args={[0.06, 1.1, 3.6]} /></mesh>)}
      <mesh material={IRON} position={[0, 0.55, -3.6]} castShadow><boxGeometry args={[3.8, 1.1, 0.06]} /></mesh>
      <mesh position={[0, 0.01, -1.8]} rotation-x={-Math.PI / 2}><planeGeometry args={[3.7, 3.5]} /><meshStandardMaterial color="#2a2622" /></mesh>
    </group>
  );
}

/** A waving French tricolour on a short pole jutting from a facade. */
function Flag({ position, rotationY }: { position: THREE.Vector3; rotationY: number }) {
  const mat = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 96; c.height = 64;
    const g = c.getContext('2d')!;
    ['#1f3a8a', '#f6f3ee', '#c8322b'].forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 32, 0, 32, 64); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.85 });
    const time = { value: 0 };
    m.userData.time = time;
    m.onBeforeCompile = s => {
      s.uniforms.uTime = time;
      s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float k = (position.x + 0.75) / 1.5;
        transformed.z += sin(position.x * 4.0 - uTime * 6.0) * 0.12 * k;`);
    };
    return m;
  }, []);
  useFrame((_, dt) => { (mat.userData.time as { value: number }).value += dt; });
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh position={[0, 0, 0.9]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.03, 0.03, 1.8, 6]} /><meshStandardMaterial color="#d9b45a" metalness={0.8} roughness={0.3} /></mesh>
      <mesh material={mat} position={[0, -0.55, 1.7]} rotation-y={-Math.PI / 2}><planeGeometry args={[1.5, 1.0, 12, 1]} /></mesh>
    </group>
  );
}

export function StreetFurniture() {
  const flags = useMemo(() => VAULTS.map((v, i) => {
    const b = CITY.find(x => x.vault === i)!;
    const f = facade(b, v.front);
    const p = f.o.clone().addScaledVector(f.t, 4.5).addScaledVector(f.n, 0.1); p.y = SLAB + GROUND_H + 2.6;
    return { p, rot: f.rot };
  }), []);
  const metro = EXITS.find(e => e.name === 'Metro')!;
  const m = cellCenter(metro.r, metro.c);
  return (
    <group>
      <MorrisColumn x={PROMENADE_X + 0.6} z={cellCenter(5, 0).z - 22} />
      <MorrisColumn x={CELL * 3 - 5} z={CELL * 4 - 5} />
      <MorrisColumn x={CELL * 6 + 5} z={CELL * 2 - 5} />
      <WallaceFountain x={PROMENADE_X + 0.7} z={cellCenter(2, 0).z + 14} />
      <WallaceFountain x={CELL * 4 + 5} z={CELL * 6 - 5} />
      <MetroEntrance x={m.x} z={m.z + 13.5} />
      {flags.map((f, i) => <Flag key={i} position={f.p} rotationY={f.rot} />)}
      {/* the Étoile flies a giant tricolour under the Arc's vault on public days; a single flag pole stands on the island */}
      <group position={[ARC.x + 12, 0.24, ARC.z + 10]}>
        <mesh position={[0, 6, 0]} castShadow><cylinderGeometry args={[0.08, 0.12, 12, 8]} /><meshStandardMaterial color="#d9d4cc" metalness={0.7} roughness={0.3} /></mesh>
      </group>
      <Flag position={new THREE.Vector3(ARC.x + 12, 12, ARC.z + 10)} rotationY={0} />
    </group>
  );
}

/** Granite kerbs around every block, zebra crossings at every corner, bollards, manholes and tree grates. */
export function Streets() {
  const granite = usePbr('granite_tile_04', [6, 0.3], { normalScale: 0.6 });
  const meshes = useMemo(() => {
    const o = new THREE.Object3D();
    const kerbs: THREE.Matrix4[] = [], stripes: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [], holes: THREE.Matrix4[] = [];
    const push = (arr: THREE.Matrix4[], x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number) => {
      o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); arr.push(o.matrix.clone());
    };
    const B = 22 / 2;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (PLAZA.has(`${r}-${c}`)) continue;
      const p = cellCenter(r, c);
      push(kerbs, p.x, 0.15, p.z - B, 0, 22.3, 0.3, 0.32); push(kerbs, p.x, 0.15, p.z + B, 0, 22.3, 0.3, 0.32);
      push(kerbs, p.x - B, 0.15, p.z, Math.PI / 2, 22.3, 0.3, 0.32); push(kerbs, p.x + B, 0.15, p.z, Math.PI / 2, 22.3, 0.3, 0.32);
      // bollards guarding each corner
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (const k of [1.6, 3.2]) {
        push(posts, p.x + sx * (B - 0.5), 0.75, p.z + sz * (B - k), 0, 1, 1, 1);
        push(posts, p.x + sx * (B - k), 0.75, p.z + sz * (B - 0.5), 0, 1, 1, 1);
      }
    }
    // zebra crossings on every approach to every intersection
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = i * CELL, z = j * CELL;
      if (Math.hypot(x - ARC.x, z - ARC.z) < ETOILE.walk + 12) continue; // the roundabout has its own crossings
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cx = x + dx * 6.4, cz = z + dz * 6.4;
        for (let s = -3; s <= 3; s++) {
          if (dx) push(stripes, cx, 0.022, cz + s * 1.05, 0, 2.6, 1, 0.55);
          else push(stripes, cx + s * 1.05, 0.022, cz, 0, 0.55, 1, 2.6);
        }
      }
      push(holes, x + 2.5, 0.021, z + 13, 0, 1, 1, 1);
    }
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, arr: THREE.Matrix4[], shadow = true) => chunkedInstances(geo, mat, arr, { shadows: shadow });
    const stripeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const holeGeo = new THREE.CircleGeometry(0.45, 20).rotateX(-Math.PI / 2);
    const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.0, 10);
    return [
      make(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ ...granite, color: '#c9c6c1' }), kerbs),
      make(stripeGeo, new THREE.MeshStandardMaterial({ color: '#f1efe9', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 }), stripes, false),
      make(postGeo, new THREE.MeshStandardMaterial({ color: '#2a2621', metalness: 0.6, roughness: 0.45 }), posts),
      make(holeGeo, new THREE.MeshStandardMaterial({ color: '#3a3936', metalness: 0.7, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3 }), holes, false),
    ];
  }, [granite]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

/** Lamp posts that actually light the Étoile at dusk, and the island's ring of bollards and chains. */
export function EtoileDressing() {
  const lights = useRef<THREE.PointLight[]>([]);
  const lamps = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + 0.3, r = ETOILE.inner - 1.2;
    return { x: ARC.x + Math.cos(a) * r, z: ARC.z + Math.sin(a) * r };
  }), []);
  useFrame(() => { for (const l of lights.current) if (l) l.intensity = 60 * ambience.dusk; });
  const lit = new Set([2, 3]); // the two lamps framed by the title camera; the rest glow through bloom only
  const chain = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []; const R = ETOILE.inner - 0.5, n = 40;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const p0 = new THREE.Vector3(ARC.x + Math.cos(a0) * R, 0.95, ARC.z + Math.sin(a0) * R);
      const p1 = new THREE.Vector3(ARC.x + Math.cos(a1) * R, 0.95, ARC.z + Math.sin(a1) * R);
      const mid = p0.clone().lerp(p1, 0.5); mid.y -= 0.28;
      parts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, mid, p1), 8, 0.025, 5));
    }
    return parts;
  }, []);
  const posts = useMemo(() => Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2, R = ETOILE.inner - 0.5;
    return [ARC.x + Math.cos(a) * R, ARC.z + Math.sin(a) * R] as const;
  }), []);
  return (
    <group>
      {lamps.map((p, i) => (
        <group key={i}>
          <Lamp x={p.x} z={p.z} />
          {lit.has(i) && <pointLight ref={el => { if (el) lights.current[i] = el; }} position={[p.x, 6, p.z]} color="#ffc27a" intensity={0} distance={26} decay={1.6} />}
        </group>
      ))}
      {posts.map(([x, z], i) => (
        <group key={i} position={[x, 0.24, z]}>
          <mesh material={IRON} position={[0, 0.5, 0]}><cylinderGeometry args={[0.09, 0.12, 1.0, 10]} /></mesh>
          <mesh material={IRON} position={[0, 1.05, 0]}><sphereGeometry args={[0.11, 10, 8]} /></mesh>
        </group>
      ))}
      {chain.map((g, i) => <mesh key={i} geometry={g} material={IRON} />)}
    </group>
  );
}
