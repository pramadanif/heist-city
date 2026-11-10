// Vehicles built from extruded side profiles, so they read as real car silhouettes.
import { useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { decalTexture } from './textures';
import { preloadAsset, useAsset } from './assets';

export interface CarMotion { speed: number; steer: number }

function profile(points: [number, number][], width: number, bevel = 0.07) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 12 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // shape +x (car front) -> world +z
  g.computeVertexNormals();
  return g;
}

const tireMat = new THREE.MeshStandardMaterial({ color: '#1c1b20', roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: '#d9dde2', metalness: 0.9, roughness: 0.25 });
const blackTrim = new THREE.MeshStandardMaterial({ color: '#17151b', roughness: 0.6 });
const glassMat = new THREE.MeshStandardMaterial({ color: '#1e2633', metalness: 0.7, roughness: 0.08, envMapIntensity: 2.2 });
const chrome = new THREE.MeshStandardMaterial({ color: '#e8e8ea', metalness: 1, roughness: 0.18 });

function Wheel({ r = 0.34, w = 0.27, spokes = 5 }: { r?: number; w?: number; spokes?: number }) {
  return (
    <group rotation-z={Math.PI / 2}>
      <mesh material={tireMat} castShadow><cylinderGeometry args={[r, r, w, 28]} /></mesh>
      <mesh material={tireMat}><torusGeometry args={[r - 0.02, 0.05, 8, 28]} /></mesh>
      <mesh material={rimMat} position={[0, 0.005, 0]}><cylinderGeometry args={[r * 0.66, r * 0.66, w + 0.01, 24]} /></mesh>
      {Array.from({ length: spokes }, (_, i) => (
        <mesh key={i} material={blackTrim} position={[0, w / 2 + 0.006, 0]} rotation-y={(i / spokes) * Math.PI * 2}>
          <boxGeometry args={[0.05, 0.01, r * 1.1]} />
        </mesh>
      ))}
    </group>
  );
}

function useWheels(motion: MutableRefObject<CarMotion> | undefined, radius: number) {
  const fl = useRef<THREE.Group>(null), fr = useRef<THREE.Group>(null), rl = useRef<THREE.Group>(null), rr = useRef<THREE.Group>(null);
  const spin = useRef(0);
  useFrame((_, dt) => {
    if (!motion) return;
    spin.current += (motion.current.speed / radius) * dt;
    for (const w of [fl, fr, rl, rr]) if (w.current) w.current.children[0].rotation.x = spin.current;
    const steer = motion.current.steer * 0.45;
    if (fl.current) fl.current.rotation.y = steer;
    if (fr.current) fr.current.rotation.y = steer;
  });
  return { fl, fr, rl, rr };
}

/** Low 80s wedge coupe. Original design: pop-up headlights, full-width tail bar, no wing. */
export function SportsCar({ paint = '#f3f0ea', motion }: { paint?: string; motion?: MutableRefObject<CarMotion> }) {
  const geo = useMemo(() => ({
    body: profile([[-2.2, 0.26], [1.95, 0.26], [2.24, 0.36], [2.26, 0.5], [1.45, 0.7], [0.55, 0.8], [-1.55, 0.86], [-2.18, 0.9], [-2.28, 0.62], [-2.26, 0.34]], 1.9, 0.08),
    cabin: profile([[0.62, 0.78], [-0.12, 1.14], [-1.12, 1.16], [-1.72, 0.88], [-1.5, 0.8]], 1.58, 0.05),
    roof: profile([[-0.1, 1.13], [-1.12, 1.15], [-1.12, 1.2], [-0.08, 1.18]], 1.5, 0.03),
  }), []);
  const paintMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.15, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }), [paint]);
  const { fl, fr, rl, rr } = useWheels(motion, 0.34);
  const wheelPos: [THREE.Vector3Tuple, React.RefObject<THREE.Group>][] = [[[0.86, 0.34, 1.38], fl], [[-0.86, 0.34, 1.38], fr], [[0.86, 0.34, -1.38], rl], [[-0.86, 0.34, -1.38], rr]];
  return (
    <group>
      <mesh geometry={geo.body} material={paintMat} castShadow receiveShadow />
      <mesh geometry={geo.cabin} material={glassMat} castShadow />
      <mesh geometry={geo.roof} material={paintMat} castShadow />
      {/* black lower sills and bumpers */}
      <mesh material={blackTrim} position={[0, 0.3, 0]}><boxGeometry args={[1.94, 0.12, 4.3]} /></mesh>
      <mesh material={blackTrim} position={[0, 0.42, 2.27]}><boxGeometry args={[1.8, 0.1, 0.06]} /></mesh>
      {/* closed pop-up lamps and running lights */}
      {[-0.62, 0.62].map(x => <mesh key={x} material={blackTrim} position={[x, 0.66, 1.62]} rotation-x={-0.18}><boxGeometry args={[0.5, 0.02, 0.36]} /></mesh>)}
      {[-0.7, 0.7].map(x => <mesh key={x} position={[x, 0.42, 2.26]}><boxGeometry args={[0.36, 0.06, 0.03]} /><meshStandardMaterial color="#fff6dc" emissive="#ffe7b0" emissiveIntensity={2} toneMapped={false} /></mesh>)}
      <mesh position={[0, 0.72, -2.29]}><boxGeometry args={[1.7, 0.13, 0.04]} /><meshStandardMaterial color="#ff2448" emissive="#ff1838" emissiveIntensity={2.4} toneMapped={false} /></mesh>
      <mesh material={blackTrim} position={[0, 0.62, -2.29]}><boxGeometry args={[1.72, 0.06, 0.035]} /></mesh>
      {/* side intake line and mirrors */}
      {[-0.96, 0.96].map(x => <mesh key={x} material={blackTrim} position={[x, 0.6, -0.55]}><boxGeometry args={[0.02, 0.05, 1.5]} /></mesh>)}
      {[-0.93, 0.93].map(x => <mesh key={x} material={paintMat} position={[x, 0.92, 0.4]}><boxGeometry args={[0.16, 0.1, 0.2]} /></mesh>)}
      {[-0.35, -0.6].map(x => <mesh key={x} material={chrome} position={[x, 0.33, -2.28]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.05, 0.05, 0.18, 12]} /></mesh>)}
      {wheelPos.map(([p, ref], i) => <group key={i} ref={ref} position={p}><group><Wheel /></group></group>)}
    </group>
  );
}

/** Mid-size 80s sedan used for the police cruiser, the cab and parked cars. */
export function Sedan({ paint = '#f4f4f2', kind = 'civilian', flashing = false, motion }: {
  paint?: string; kind?: 'civilian' | 'police' | 'taxi'; flashing?: boolean; motion?: MutableRefObject<CarMotion>;
}) {
  const geo = useMemo(() => ({
    body: profile([[-2.42, 0.3], [2.32, 0.3], [2.48, 0.42], [2.46, 0.82], [1.25, 0.92], [-2.32, 0.98], [-2.48, 0.88], [-2.48, 0.38]], 1.86, 0.09),
    cabin: profile([[1.15, 0.92], [0.45, 1.42], [-1.1, 1.44], [-1.75, 0.98]], 1.62, 0.06),
    roof: profile([[0.42, 1.41], [-1.08, 1.43], [-1.08, 1.48], [0.4, 1.46]], 1.58, 0.03),
  }), []);
  const paintMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.1, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 }), [paint]);
  const red = useRef<THREE.MeshStandardMaterial>(null), blue = useRef<THREE.MeshStandardMaterial>(null);
  const police = useMemo(() => decalTexture('POLICE', '#1a1a2e'), []);
  const taxi = useMemo(() => decalTexture('TAXI', '#1a1a2e', '#ffd84a'), []);
  const { fl, fr, rl, rr } = useWheels(motion, 0.36);
  useFrame(({ clock }) => {
    if (!red.current || !blue.current) return;
    const on = flashing ? Math.sin(clock.elapsedTime * 16) > 0 : false;
    red.current.emissiveIntensity = flashing ? (on ? 5 : 0.3) : 0.6;
    blue.current.emissiveIntensity = flashing ? (on ? 0.3 : 5) : 0.6;
  });
  const wheelPos: [THREE.Vector3Tuple, React.RefObject<THREE.Group>][] = [[[0.86, 0.36, 1.5], fl], [[-0.86, 0.36, 1.5], fr], [[0.86, 0.36, -1.55], rl], [[-0.86, 0.36, -1.55], rr]];
  return (
    <group>
      <mesh geometry={geo.body} material={paintMat} castShadow receiveShadow />
      <mesh geometry={geo.cabin} material={glassMat} castShadow />
      <mesh geometry={geo.roof} material={paintMat} castShadow />
      <mesh material={chrome} position={[0, 0.45, 2.47]}><boxGeometry args={[1.84, 0.16, 0.08]} /></mesh>
      <mesh material={chrome} position={[0, 0.45, -2.47]}><boxGeometry args={[1.84, 0.16, 0.08]} /></mesh>
      <mesh material={blackTrim} position={[0, 0.66, 2.47]}><boxGeometry args={[0.9, 0.18, 0.03]} /></mesh>
      {[-0.68, 0.68].map(x => <mesh key={x} position={[x, 0.66, 2.48]}><boxGeometry args={[0.36, 0.17, 0.03]} /><meshStandardMaterial color="#fff6dc" emissive="#fff0c0" emissiveIntensity={1.4} toneMapped={false} /></mesh>)}
      {[-0.68, 0.68].map(x => <mesh key={x} position={[x, 0.72, -2.49]}><boxGeometry args={[0.42, 0.18, 0.03]} /><meshStandardMaterial color="#ff2a48" emissive="#ff1838" emissiveIntensity={1.8} toneMapped={false} /></mesh>)}
      {kind === 'police' && (
        <>
          {[-0.94, 0.94].map(x => (
            <group key={x}>
              <mesh material={blackTrim} position={[x, 0.62, 0.05]}><boxGeometry args={[0.02, 0.52, 2.4]} /></mesh>
              <mesh position={[x * 1.015, 0.62, 0.05]} rotation-y={x > 0 ? Math.PI / 2 : -Math.PI / 2}><planeGeometry args={[2.0, 0.5]} /><meshBasicMaterial map={police} transparent /></mesh>
            </group>
          ))}
          <mesh material={blackTrim} position={[0, 1.52, -0.3]}><boxGeometry args={[1.3, 0.1, 0.34]} /></mesh>
          <mesh position={[-0.34, 1.64, -0.3]}><boxGeometry args={[0.6, 0.16, 0.3]} /><meshStandardMaterial ref={red} color="#ff2a48" emissive="#ff1838" toneMapped={false} /></mesh>
          <mesh position={[0.34, 1.64, -0.3]}><boxGeometry args={[0.6, 0.16, 0.3]} /><meshStandardMaterial ref={blue} color="#2a6bff" emissive="#2050ff" toneMapped={false} /></mesh>
        </>
      )}
      {kind === 'taxi' && (
        <group position={[0, 1.62, -0.3]}>
          <mesh><boxGeometry args={[0.95, 0.3, 0.3]} /><meshStandardMaterial color="#ffd84a" emissive="#ffbe2a" emissiveIntensity={0.6} /></mesh>
          {[0.152, -0.152].map(z => <mesh key={z} position={[0, 0, z]} rotation-y={z < 0 ? Math.PI : 0}><planeGeometry args={[0.9, 0.24]} /><meshBasicMaterial map={taxi} /></mesh>)}
        </group>
      )}
      {wheelPos.map(([p, ref], i) => <group key={i} ref={ref} position={p}><group><Wheel r={0.36} spokes={6} /></group></group>)}
    </group>
  );
}

// ---------- real car models (CC-BY 4.0, see public/models/LICENSES-cars.md) ----------

export const CARS = {
  coupe: { url: '/models/cars/coupe_hatch/coupe_hatch.glb', body: /^body$/, wheels: ['wheel_1', 'wheel_4', 'wheel_2', 'wheel_3'], height: 1.36, length: 4.36 },
  hatch: { url: '/models/cars/hatchback_modern/hatchback_modern.glb', body: /MODERNHATCH_body/, wheels: ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'], height: 1.52, length: 4.04 },
  sedan: { url: '/models/cars/sedan_generic/sedan_generic.glb', body: /solar_body/, wheels: [], height: 1.5, length: 4.55 },
  suv: { url: '/models/cars/suv_compact/suv_compact.glb', body: /dust_body/, wheels: [], height: 1.53, length: 4.32 },
  van: { url: '/models/cars/van_delivery_fr/van_delivery_fr.glb', body: /^body$/, wheels: ['wheel_01', 'wheel_003', 'wheel_02', 'wheel_004'], height: 2.25, length: 4.26 },
  scooter: { url: '/models/cars/scooter_vintage/scooter_vintage.glb', body: /BODY_MAIN/, wheels: [], height: 1.13, length: 1.8 },
} as const;
export type CarKind = keyof typeof CARS;

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** A loaded car with optional repaint, spinning and steering wheels, and a police or taxi kit. */
export function CarModel({ kind, paint, livery, flashing = false, motion }: {
  kind: CarKind; paint?: string; livery?: 'police' | 'taxi'; flashing?: boolean; motion?: MutableRefObject<CarMotion>;
}) {
  const spec = CARS[kind];
  const { scene } = useAsset(spec.url);
  const { model, wheels } = useMemo(() => {
    const model = scene.clone(true);
    model.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (paint && spec.body.test(mat.name)) {
        const m = mat.clone(); m.color.set(paint); m.metalness = 0.35; m.roughness = 0.32; mesh.material = m;
      }
    });
    model.updateMatrixWorld(true);
    // spin/steer axes expressed in each wheel's parent space, so rotations stay correct whatever the FBX hierarchy did
    const wheels = spec.wheels.map((name, i) => {
      const node = model.getObjectByName(name);
      if (!node || !node.parent) return null;
      const inv = node.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      return { node, q0: node.quaternion.clone(), spin: X.clone().applyQuaternion(inv), up: Y.clone().applyQuaternion(inv), front: i < 2 };
    }).filter(Boolean) as { node: THREE.Object3D; q0: THREE.Quaternion; spin: THREE.Vector3; up: THREE.Vector3; front: boolean }[];
    return { model, wheels };
  }, [scene, paint, spec]);
  const angle = useRef(0);
  const red = useRef<THREE.MeshStandardMaterial>(null), blue = useRef<THREE.MeshStandardMaterial>(null);
  const qa = useMemo(() => new THREE.Quaternion(), []), qb = useMemo(() => new THREE.Quaternion(), []);
  useFrame(({ clock }, dt) => {
    if (motion && wheels.length) {
      angle.current += (motion.current.speed / 0.33) * dt;
      for (const w of wheels) {
        qa.setFromAxisAngle(w.spin, angle.current);
        if (w.front) { qb.setFromAxisAngle(w.up, motion.current.steer * 0.45); w.node.quaternion.copy(qb).multiply(qa).multiply(w.q0); }
        else w.node.quaternion.copy(qa).multiply(w.q0);
      }
    }
    if (red.current && blue.current) {
      const on = Math.sin(clock.elapsedTime * 14) > 0;
      red.current.emissiveIntensity = flashing ? (on ? 6 : 0.2) : 0.8;
      blue.current.emissiveIntensity = flashing ? (on ? 0.2 : 6) : 0.8;
    }
  });
  const policeText = useMemo(() => decalTexture('POLICE', '#1f3a8a'), []);
  const taxiText = useMemo(() => decalTexture('TAXI PARISIEN', '#ffffff', '#1d2a44'), []);
  const h = spec.height, L = spec.length;
  return (
    <group>
      <primitive object={model} />
      {livery === 'police' && (
        <>
          {[-1, 1].map(s => (
            <group key={s}>
              <mesh position={[s * 0.915, 0.62, 0]} rotation-y={s * Math.PI / 2}><planeGeometry args={[L * 0.82, 0.16]} /><meshStandardMaterial color="#1f3a8a" /></mesh>
              <mesh position={[s * 0.917, 0.84, -0.1]} rotation-y={s * Math.PI / 2}><planeGeometry args={[1.5, 0.36]} /><meshBasicMaterial map={policeText} transparent /></mesh>
            </group>
          ))}
          <mesh position={[0, h + 0.04, -0.15]}><boxGeometry args={[1.1, 0.08, 0.3]} /><meshStandardMaterial color="#20232a" /></mesh>
          <mesh position={[-0.3, h + 0.13, -0.15]}><boxGeometry args={[0.5, 0.12, 0.26]} /><meshStandardMaterial ref={blue} color="#3d6bff" emissive="#2050ff" toneMapped={false} /></mesh>
          <mesh position={[0.3, h + 0.13, -0.15]}><boxGeometry args={[0.5, 0.12, 0.26]} /><meshStandardMaterial ref={red} color="#ff2a48" emissive="#ff1838" toneMapped={false} /></mesh>
        </>
      )}
      {livery === 'taxi' && (
        <group position={[0, h + 0.14, -0.2]}>
          <mesh><boxGeometry args={[0.95, 0.24, 0.26]} /><meshStandardMaterial color="#1d2a44" /></mesh>
          {[0.132, -0.132].map(z => <mesh key={z} position={[0, 0, z]} rotation-y={z < 0 ? Math.PI : 0}><planeGeometry args={[0.9, 0.2]} /><meshStandardMaterial map={taxiText} emissive="#ffffff" emissiveMap={taxiText} emissiveIntensity={0.8} /></mesh>)}
        </group>
      )}
    </group>
  );
}

Object.values(CARS).forEach(c => preloadAsset(c.url));
