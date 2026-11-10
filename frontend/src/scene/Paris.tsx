// The parts of Paris around the playable quarter: Place de l'Étoile with its ring road and
// radiating avenues, the Champ de Mars under the Eiffel Tower, an instanced skyline of
// Haussmann blocks, and street furniture (Morris columns, Wallace fountains, a Métro entrance, flags).
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ARC, CELL, EIFFEL, EXITS, MONUMENTS, N, PLAZA, PROMENADE_X, QUAY_X, RIVER_W, VAULTS, W, cellCenter } from '../game/world';
import { CITY, GROUND_H, SLAB } from '../game/cityGen';
import { usePbr } from './Landscape';
import { facade } from './Buildings';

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
      o.position.set(ARC.x + Math.cos(a) * r, 0.04, ARC.z + Math.sin(a) * r);
      o.rotation.set(-Math.PI / 2, 0, -a); o.updateMatrix(); m.setMatrixAt(i++, o.matrix);
    }
    m.count = i; return m;
  }, []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[ARC.x, 0.02, ARC.z]} receiveShadow>
        <ringGeometry args={[ETOILE.outer, ETOILE.walk, 96]} />
        <meshStandardMaterial {...pave} color="#e8ddd2" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[ARC.x, 0.025, ARC.z]} receiveShadow>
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

export function ChampDeMars() {
  const grass = usePbr('coast_sand_01', [40, 120], { color: false });
  const gravel = usePbr('cobblestone_pavement', [30, 30], { normalScale: 0.4 });
  return (
    <group position={[EIFFEL.x, 0, EIFFEL.z]}>
      {/* gravel esplanade under the tower */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]} receiveShadow>
        <planeGeometry args={[240, 240]} />
        <meshStandardMaterial {...gravel} color="#d9c9ac" roughness={1} />
      </mesh>
      {/* the long lawns running away from the tower */}
      {[-28, 28].map(z => (
        <mesh key={z} rotation-x={-Math.PI / 2} position={[-330, 0.05, z]} receiveShadow>
          <planeGeometry args={[420, 44]} />
          <meshStandardMaterial {...grass} color="#6fa357" roughness={1} />
        </mesh>
      ))}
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
    const busy = (x: number, z: number, r: number) =>
      (x > -36 && x < W + 6 && z > -40 && z < W + 10) ||                       // the playable quarter and its west row
      (Math.abs(x) < 10 + r) ||                                                 // the main avenue runs on north and south
      (x > EIFFEL.x - 560 && x < EIFFEL.x + 130 && z > EIFFEL.z - 130 && z < EIFFEL.z + 130) || // Champ de Mars
      (x < QUAY_X + 4 && x > QUAY_X - RIVER_W - 36) ||                         // the Seine and its far quay row
      MONUMENTS.some(m => Math.abs(x - m.x) < 100 + r && Math.abs(z - m.z) < 110 + r); // room around each monument
    for (let x = -700; x < 760; x += 34) for (let z = -1100; z < 700; z += 34) {
      const w = 22 + rand() * 8, d = 22 + rand() * 8, h = 17 + rand() * 6;
      const px = x + (rand() - 0.5) * 6, pz = z + (rand() - 0.5) * 6;
      if (busy(px, pz, 16)) continue;
      // spokes out of the Étoile stay open as avenues
      spots.push({ x: px, z: pz, w, d, h });
    }
    const facadeTex = skylineFacade(); facadeTex.wrapS = THREE.RepeatWrapping;
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.9 }), spots.length);
    const roofGeo = new THREE.CylinderGeometry(0.5 * 0.72, 0.5 * 1.02, 1, 4, 1).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, Math.SQRT2);
    const roof = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ color: '#7d8794', roughness: 0.6, metalness: 0.35 }), spots.length);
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

const GREEN = new THREE.MeshStandardMaterial({ color: '#1e3a2c', metalness: 0.6, roughness: 0.45 });

function posterTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  const cols = ['#c8322b', '#f2c14e', '#1d3557', '#e9e3d5', '#2a9d8f', '#e76f51', '#264653', '#f4a261'];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = cols[i]; g.fillRect(i * 64, 0, 62, 128);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'italic 700 18px "Playfair Display", Georgia, serif';
    g.fillText(['Opéra', 'Cinéma', 'Expo', 'Théâtre', 'Jazz', 'Ballet', 'Musée', 'Concert'][i], i * 64 + 4, 30);
    g.fillRect(i * 64 + 6, 50, 50, 3); g.fillRect(i * 64 + 6, 60, 36, 3);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

function MorrisColumn({ x, z }: { x: number; z: number }) {
  const posters = useMemo(posterTexture, []);
  return (
    <group position={[x, 0.28, z]}>
      <mesh material={GREEN} position={[0, 0.25, 0]} castShadow><cylinderGeometry args={[0.72, 0.8, 0.5, 24]} /></mesh>
      <mesh position={[0, 1.75, 0]} castShadow><cylinderGeometry args={[0.6, 0.6, 2.5, 32, 1, true]} /><meshStandardMaterial map={posters} roughness={0.8} /></mesh>
      <mesh material={GREEN} position={[0, 3.1, 0]} castShadow><cylinderGeometry args={[0.7, 0.62, 0.22, 24]} /></mesh>
      <mesh material={GREEN} position={[0, 3.45, 0]} castShadow><sphereGeometry args={[0.66, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh material={GREEN} position={[0, 4.2, 0]}><coneGeometry args={[0.12, 0.6, 12]} /></mesh>
    </group>
  );
}

function WallaceFountain({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0.28, z]}>
      <mesh material={GREEN} position={[0, 0.35, 0]} castShadow><cylinderGeometry args={[0.55, 0.65, 0.7, 8]} /></mesh>
      {[0, 1, 2, 3].map(i => (
        <mesh key={i} material={GREEN} position={[Math.cos(i * Math.PI / 2 + Math.PI / 4) * 0.32, 1.25, Math.sin(i * Math.PI / 2 + Math.PI / 4) * 0.32]} castShadow>
          <cylinderGeometry args={[0.07, 0.09, 1.1, 8]} />
        </mesh>
      ))}
      <mesh material={GREEN} position={[0, 1.9, 0]} castShadow><cylinderGeometry args={[0.5, 0.45, 0.18, 8]} /></mesh>
      <mesh material={GREEN} position={[0, 2.2, 0]} castShadow><sphereGeometry args={[0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh material={GREEN} position={[0, 2.75, 0]}><coneGeometry args={[0.07, 0.35, 8]} /></mesh>
    </group>
  );
}

function metroSign() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3e3b0'; g.fillRect(0, 0, 1024, 160);
  g.strokeStyle = '#1e3a2c'; g.lineWidth = 10; g.strokeRect(5, 5, 1014, 150);
  g.fillStyle = '#1e3a2c'; g.font = 'italic 700 96px "Playfair Display", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('Métropolitain', 512, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Art Nouveau Métro entrance: two curling green stems with amber lamps and the enamel sign. */
function MetroEntrance({ x, z }: { x: number; z: number }) {
  const sign = useMemo(metroSign, []);
  const stem = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.2, 0), new THREE.Vector3(0.15, 3.2, 0), new THREE.Vector3(0.6, 3.7, 0), new THREE.Vector3(1.05, 3.55, 0),
  ]), 32, 0.06, 8), []);
  return (
    <group position={[x, 0.28, z]}>
      {[-1, 1].map(s => (
        <group key={s} position={[s * 2.1, 0, 0]} scale={[-s, 1, 1]}>
          <mesh material={GREEN} geometry={stem} castShadow />
          <mesh position={[1.1, 3.4, 0]} rotation-z={0.4}><sphereGeometry args={[0.2, 16, 10]} /><meshStandardMaterial color="#ff8a3d" emissive="#ff6a1a" emissiveIntensity={2.5} toneMapped={false} /></mesh>
        </group>
      ))}
      <mesh position={[0, 2.85, 0]}><planeGeometry args={[3.2, 0.5]} /><meshStandardMaterial map={sign} side={THREE.DoubleSide} roughness={0.5} /></mesh>
      {/* railing around the stairwell */}
      {[-1.9, 1.9].map(s => <mesh key={s} material={GREEN} position={[s, 0.55, -1.8]} castShadow><boxGeometry args={[0.06, 1.1, 3.6]} /></mesh>)}
      <mesh material={GREEN} position={[0, 0.55, -3.6]} castShadow><boxGeometry args={[3.8, 1.1, 0.06]} /></mesh>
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
  const metro = EXITS.find(e => e.name === 'Métro')!;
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
      if (Math.hypot(x - ARC.x, z - ARC.z) < ETOILE.walk + 2) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cx = x + dx * 6.4, cz = z + dz * 6.4;
        for (let s = -3; s <= 3; s++) {
          if (dx) push(stripes, cx, 0.022, cz + s * 1.05, 0, 2.6, 1, 0.55);
          else push(stripes, cx + s * 1.05, 0.022, cz, 0, 0.55, 1, 2.6);
        }
      }
      push(holes, x + 2.5, 0.021, z + 13, 0, 1, 1, 1);
    }
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, arr: THREE.Matrix4[], shadow = true) => {
      const m = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((mx, i) => m.setMatrixAt(i, mx));
      m.castShadow = shadow; m.receiveShadow = true; return m;
    };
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
