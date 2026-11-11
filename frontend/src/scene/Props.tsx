// Autumn street trees (Poly Haven jacaranda, decimated, CC0), café terraces
// and Parisian cast-iron lamp posts.
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ARC, CELL, INFORMANTS, N, PARKS, PROMENADE_X, VAULTS, W, cellCenter, EXITS, exitAvenue, RING_ROAD_X, TUNNEL_Z } from '../game/world';
import { vaultDoor } from '../game/objective';
import { useAsset } from './assets';
import { chunkedInstances } from './chunk';

const TREE_URL = '/models/paris/trees/plane_tree_jacaranda/plane_tree_lod2.gltf';
const TABLE_URL = '/models/paris/props/outdoor_table_chair_set_01/outdoor_table_chair_set_01.gltf';
const wind = { value: 0 };

interface Spot { x: number; z: number; s: number; r: number }

function treeSpots(): Spot[] {
  let seed = 75; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Spot[] = [];
  const add = (x: number, z: number) => out.push({ x, z, s: 0.5 + rand() * 0.1, r: rand() * Math.PI * 2 });
  // the avenue's riverside alley of plane trees
  for (let z = -60; z < W + 60; z += 13) add(PROMENADE_X - 1.5 + (rand() - 0.5) * 0.6, z);
  // and the narrower east pavement
  // (only where that pavement exists, inside the quarter; beyond it the avenue is bare asphalt)
  for (let z = 0; z < W; z += 15) if (Math.abs(((z % CELL) + CELL) % CELL - CELL / 2) < 9) out.push({ x: 4.6, z, s: 0.42, r: rand() * 6 });
  // small squares
  for (const key of PARKS) {
    const [r, c] = key.split('-').map(Number); const p = cellCenter(r, c);
    add(p.x - 5, p.z - 5); add(p.x + 5, p.z + 4); add(p.x - 4, p.z + 6);
  }
  // a few trees along the cross streets
  // on the pavement beside the carriageway (the street centre line is at c * CELL, its kerb 4 m out)
  for (let c = 2; c < N; c += 2) for (let r = 1; r < N; r += 3) add(c * CELL + 5.1, r * CELL + 15);
  // plane trees along the boulevards leaving the quarter (not under the sign gantry, the ring road or into the tunnel)
  for (const e of EXITS) {
    const av = exitAvenue(e), nx = av.dz, nz = -av.dx;
    for (const side of e.side === 'N' ? [-1] : [-1, 1]) for (let s = 14; s < av.length; s += 12) {
      const x = av.x + av.dx * s + nx * side * 9.2, z = av.z + av.dz * s + nz * side * 9.2;
      if (Math.abs(s - av.sign) < 4 || Math.abs(x - RING_ROAD_X) < 14 || (e.side === 'S' && (z > TUNNEL_Z - 4 || (side > 0 && z > TUNNEL_Z - 18)))) continue;
      add(x, z);
    }
  }
  // nothing grows on the Étoile roundabout, or in front of a vault door
  const doors = VAULTS.map(vaultDoor);
  return out.filter(t => Math.hypot(t.x - ARC.x, t.z - ARC.z) > 38 && doors.every(d => Math.hypot(t.x - d.x, t.z - d.z) > 6));
}

/** Turns every mesh of a loaded model into instanced meshes (one per area) placed at many spots. */
function useInstanced(url: string, spots: Spot[], patch?: (m: THREE.Material, name: string) => void, yOffset = 0.28) {
  const { scene } = useAsset(url);
  return useMemo(() => {
    scene.updateMatrixWorld(true);
    const out: THREE.Group[] = [];
    const place = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    scene.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.Material).clone();
      patch?.(mat, mat.name);
      const matrices = spots.map(s => {
        q.setFromAxisAngle(up, s.r);
        place.compose(new THREE.Vector3(s.x, yOffset, s.z), q, new THREE.Vector3(s.s, s.s * 1.05, s.s));
        return place.clone().multiply(mesh.matrixWorld);
      });
      out.push(chunkedInstances(mesh.geometry, mat, matrices));
    });
    return out;
  }, [scene, spots, patch]);
}

const leafSway = (m: THREE.Material, name: string) => {
  if (!/leaves/i.test(name)) return;
  const sm = m as THREE.MeshStandardMaterial;
  sm.side = THREE.DoubleSide; sm.alphaTest = 0.5; sm.roughness = 0.9; sm.envMapIntensity = 0.5;
  sm.color.set('#ffffff');
  sm.onBeforeCompile = shader => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hgt = clamp(position.y / 18.0, 0.0, 1.0);
      float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17 + position.x * 0.4;
      transformed.x += sin(uWind * 1.4 + ph) * 0.18 * hgt;
      transformed.z += cos(uWind * 1.1 + ph * 1.3) * 0.12 * hgt;`);
    // shift the red-brown autumn texture toward the gold and orange of Paris plane trees
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = vec3(diffuseColor.r * 1.08, diffuseColor.g + diffuseColor.r * 0.48, diffuseColor.b * 0.55);`);
  };
};

export function Trees() {
  const spots = useMemo(treeSpots, []);
  const meshes = useInstanced(TREE_URL, spots, leafSway);
  useFrame((_, dt) => { wind.value += dt; });
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

export function CafeTerrace() {
  // Café Homomorphe, where Margot works: three tables on the pavement in front of the café
  const spots = useMemo<Spot[]>(() => {
    const m = INFORMANTS.find(i => i.id === 'bartender')!;
    return [-3.2, 0.4, 4.0].map((dx, i) => ({ x: m.x + dx + 3, z: m.z + 1.8, s: 1, r: i * 0.7 }));
  }, []);
  const meshes = useInstanced(TABLE_URL, spots);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

/** Cast-iron candelabra lamp post with a four-sided lantern. */
export function Lamp({ x, z }: { x: number; z: number }) {
  const iron = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.75, roughness: 0.4 }), []);
  return (
    <group position={[x, 0.28, z]}>
      <mesh material={iron} position={[0, 0.5, 0]}><cylinderGeometry args={[0.24, 0.34, 1.0, 16]} /></mesh>
      <mesh material={iron} position={[0, 1.15, 0]}><torusGeometry args={[0.2, 0.05, 8, 20]} /></mesh>
      <mesh material={iron} position={[0, 2.8, 0]} castShadow><cylinderGeometry args={[0.07, 0.12, 4.2, 12]} /></mesh>
      <mesh material={iron} position={[0, 4.95, 0]}><sphereGeometry args={[0.13, 12, 8]} /></mesh>
      <mesh material={iron} position={[0, 5.25, 0]}><cylinderGeometry args={[0.32, 0.18, 0.12, 4]} /></mesh>
      <mesh position={[0, 5.62, 0]} rotation-y={Math.PI / 4}>
        <cylinderGeometry args={[0.38, 0.26, 0.62, 4, 1, true]} />
        <meshStandardMaterial color="#fff1cf" emissive="#ffc777" emissiveIntensity={2.2} transparent opacity={0.92} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh material={iron} position={[0, 6.05, 0]} rotation-y={Math.PI / 4}><coneGeometry args={[0.5, 0.42, 4]} /></mesh>
      <mesh material={iron} position={[0, 6.35, 0]}><sphereGeometry args={[0.06, 8, 6]} /></mesh>
    </group>
  );
}

export function StreetLamps() {
  const zs = useMemo(() => { const out: number[] = []; for (let z = -80; z < W + 80; z += 26) out.push(z + 6); return out; }, []);
  return <>{zs.map(z => <Lamp key={z} x={PROMENADE_X + 1.7} z={z} />)}</>;
}
