// Vehicles built from extruded side profiles, so they read as real car silhouettes.
import { useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { decalTexture } from './textures';
import { preloadAsset, useAsset } from './assets';
import { ambience } from '../game/ambience';

export interface CarMotion {
  speed: number; steer: number;
  /** body-only suspension: roll (rad), pitch (rad) and bounce (m); the wheels stay planted */
  roll?: number; pitch?: number; bob?: number;
  /** lamps, for cars that pass `lamps` */
  brake?: boolean; reverse?: boolean; signal?: -1 | 0 | 1;
}

/** Live lamp state shared with the lens shader of one car. */
type LampUniforms = { uTail: { value: number }; uRev: { value: number }; uSigL: { value: number }; uSigR: { value: number }; uHead: { value: number } };

/**
 * Lights the model's own lamp lenses instead of pasting glows on top: the lens material gets its texture as an
 * emissive map, and a shader decides per pixel which lamp that part of the lens belongs to (rear red = tail/brake,
 * rear white = reverse, outer corners = indicators, front = headlights). Bloom then spreads the light naturally.
 */
function buildLamps(body: THREE.Object3D, lens: RegExp, atlas: boolean, zones: readonly [number, number]): LampUniforms | null {
  body.updateMatrixWorld(true);
  const toCar = body.matrixWorld.clone().invert();
  const box = new THREE.Box3().setFromObject(body);
  const midZ = (box.max.z + box.min.z) / 2, cx = (box.max.x + box.min.x) / 2;
  const u: LampUniforms = { uTail: { value: 0 }, uRev: { value: 0 }, uSigL: { value: 0 }, uSigR: { value: 0 }, uHead: { value: 0 } };
  let found = false;
  body.traverse(o => {
    const mesh = o as THREE.Mesh;
    const src = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!mesh.isMesh || !src || !lens.test(src.name)) return;
    found = true;
    const m = src.clone();
    m.onBeforeCompile = src.onBeforeCompile; // clone() drops custom shader hooks (the atlas repaint)
    m.emissive.set('#ffffff'); m.emissiveMap = m.map ?? null; m.emissiveIntensity = 1;
    const carMat = new THREE.Matrix4().multiplyMatrices(toCar, mesh.matrixWorld);
    const prev = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (sh, r) => {
      prev(sh, r);
      Object.assign(sh.uniforms, u, { uToCar: { value: carMat }, uMid: { value: midZ }, uCx: { value: cx }, uAtlas: { value: atlas ? 1 : 0 }, uZone: { value: new THREE.Vector2(zones[0], zones[1]) } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uToCar; varying vec3 vCar;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = (uToCar * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uTail, uRev, uSigL, uSigR, uHead, uMid, uCx, uAtlas; uniform vec2 uZone; varying vec3 vCar;`)
        .replace('#include <emissivemap_fragment>', `
        vec3 lens = texture2D(emissiveMap, vEmissiveMapUv).rgb;
        float rear = step(vCar.z, uMid);
        float side = sign(vCar.x - uCx);
        float outer = smoothstep(uZone.y - 0.03, uZone.y + 0.03, abs(vCar.x - uCx));                    // outermost part of each cluster
        // a lens pixel is clearly red by ratio, however dark the texture paints it; off-white paint never is
        float redness = smoothstep(1.6, 2.6, lens.r / (max(lens.g, lens.b) + 0.012)) * step(0.015, lens.r);
        float white = clamp((min(lens.r, min(lens.g, lens.b)) - 0.45) * 3.0, 0.0, 1.0) * (1.0 - redness);
        float sig = side > 0.0 ? uSigR : uSigL;
        float inner = 1.0 - smoothstep(uZone.x - 0.03, uZone.x + 0.03, abs(vCar.x - uCx));              // innermost part: reversing lamp
        float lit = mix(max(max(redness, white), 0.35), redness, uAtlas);   // on an atlas only the red lens pixels are lamps
        float lamp = mix(1.0, redness, uAtlas);
        vec3 glow = rear * (vec3(1.0, 0.05, 0.02) * lit * uTail * (1.0 - outer * sig) * (1.0 - inner * min(uRev, 1.0))
                          + vec3(1.0, 0.96, 0.9) * inner * uRev * lamp)
                  + outer * sig * vec3(1.0, 0.42, 0.02) * 5.0 * mix(1.0, rear * redness, uAtlas)
                  + (1.0 - rear) * vec3(1.0, 0.93, 0.8) * white * uHead * (1.0 - uAtlas);
        totalEmissiveRadiance = glow;`);
    };
    m.customProgramCacheKey = () => (atlas ? 'car-lamps-atlas' : 'car-lamps');
    mesh.material = m;
  });
  return found ? u : null;
}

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
  coupe: { url: '/models/cars/coupe_hatch/coupe_hatch.glb', body: /^body$/, wheels: ['wheel_1', 'wheel_4', 'wheel_2', 'wheel_3'], height: 1.36, length: 4.36, zones: [0.53, 0.71] },
  hatch: { url: '/models/cars/hatchback_modern/hatchback_modern.glb', body: /MODERNHATCH_body/, wheels: ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'], height: 1.52, length: 4.04, atlas: true, zones: [0.6, 0.72] },
  sedan: { url: '/models/cars/sedan_generic/sedan_generic.glb', body: /solar_body/, wheels: ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'], splitWheels: /^wheels_/, lens: /solar_headlights/, height: 1.5, length: 4.55, zones: [0.5, 0.64] },
  suv: { url: '/models/cars/suv_compact/suv_compact.glb', body: /dust_body/, wheels: [], height: 1.53, length: 4.32 },
  van: { url: '/models/cars/van_delivery_fr/van_delivery_fr.glb', body: /^body$/, wheels: ['wheel_01', 'wheel_003', 'wheel_02', 'wheel_004'], height: 2.25, length: 4.26 },
  scooter: { url: '/models/cars/scooter_vintage/scooter_vintage.glb', body: /BODY_MAIN/, wheels: [], height: 1.13, length: 1.8 },
} as const;
export type CarKind = keyof typeof CARS;


let RIM_BLUR: THREE.Texture | null = null;
function rimBlurTexture() {
  if (RIM_BLUR) return RIM_BLUR;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#3a3d44'); r.addColorStop(0.18, '#2a2c31'); r.addColorStop(0.24, '#8a8f99'); r.addColorStop(0.7, '#6b7079');
  r.addColorStop(0.84, '#9aa0aa'); r.addColorStop(0.93, '#4a4d54'); r.addColorStop(1, 'rgba(40,42,46,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  RIM_BLUR = new THREE.CanvasTexture(c); RIM_BLUR.colorSpace = THREE.SRGBColorSpace;
  return RIM_BLUR;
}

/** A loaded car with optional repaint, spinning and steering wheels, and a police or taxi kit. */
export function CarModel({ kind, paint, livery, flashing = false, motion, shadow = false, lamps = false }: {
  kind: CarKind; paint?: string; livery?: 'police' | 'taxi'; flashing?: boolean; motion?: MutableRefObject<CarMotion>; shadow?: boolean;
  /** working tail, brake, reverse and indicator lamps (the player's car) */
  lamps?: boolean;
}) {
  const spec = CARS[kind];
  const { scene } = useAsset(spec.url);
  const { model, wheels, body, lights } = useMemo(() => {
    const model = scene.clone(true);
    model.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      let onWheel = false; for (let p: THREE.Object3D | null = mesh; p; p = p.parent) if (/wheel/i.test(p.name)) onWheel = true;
      if (paint && spec.body.test(mat.name) && 'atlas' in spec && spec.atlas) {
        // one texture holds body, rims, lamps and trim: repaint only the pale body-paint pixels
        if (onWheel) return;
        const m = mat.clone(); m.metalness = 0.35; m.roughness = 0.32;
        const col = new THREE.Color(paint);
        m.onBeforeCompile = sh => {
          sh.uniforms.uPaint = { value: col };
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPaint;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              float pl = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), ps = pl - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
              float paintMask = smoothstep(0.35, 0.6, pl) * (1.0 - smoothstep(0.06, 0.16, ps));
              diffuseColor.rgb = mix(diffuseColor.rgb, uPaint * (0.55 + 0.45 * pl), paintMask);`);
        };
        m.customProgramCacheKey = () => 'car-paint-atlas';
        mesh.material = m;
      } else if (paint && spec.body.test(mat.name)) {
        const m = mat.clone(); m.color.set(paint); m.metalness = 0.35; m.roughness = 0.32; mesh.material = m;
      }
    });
    model.updateMatrixWorld(true);
    // Some models bake all four wheels into one mesh. Split it by quadrant into four wheel groups so they can
    // spin and steer like separate wheels (the triangles are shared, only the index buffer is divided).
    if ('splitWheels' in spec && spec.splitWheels) {
      const toCar = model.matrixWorld.clone().invert();
      const groups: Record<string, THREE.Group> = {};
      const meshes: THREE.Mesh[] = [];
      model.traverse(o => { if ((o as THREE.Mesh).isMesh && spec.splitWheels.test(o.name)) meshes.push(o as THREE.Mesh); });
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (const mesh of meshes) {
        const g = mesh.geometry, pos = g.attributes.position, m = mesh.matrixWorld.clone().premultiply(toCar);
        const idx = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
        const parts: Record<string, number[]> = { wheel_fl: [], wheel_fr: [], wheel_rl: [], wheel_rr: [] };
        for (let t = 0; t < idx.length; t += 3) {
          a.fromBufferAttribute(pos, idx[t]).applyMatrix4(m); b.fromBufferAttribute(pos, idx[t + 1]).applyMatrix4(m); c.fromBufferAttribute(pos, idx[t + 2]).applyMatrix4(m);
          const x = a.x + b.x + c.x, z = a.z + b.z + c.z;
          parts[`wheel_${z > 0 ? 'f' : 'r'}${x > 0 ? 'l' : 'r'}`].push(idx[t], idx[t + 1], idx[t + 2]);
        }
        for (const [name, tri] of Object.entries(parts)) {
          if (!tri.length) continue;
          const part = g.clone(); part.setIndex(tri);
          // bounds from this wheel's own triangles (three would measure the whole shared position buffer)
          const bb = new THREE.Box3(); for (const k of tri) bb.expandByPoint(a.fromBufferAttribute(pos, k));
          part.boundingBox = bb; part.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
          const piece = new THREE.Mesh(part, mesh.material); piece.castShadow = mesh.castShadow; piece.receiveShadow = true;
          piece.position.copy(mesh.position); piece.quaternion.copy(mesh.quaternion); piece.scale.copy(mesh.scale);
          let grp = groups[name]; if (!grp) { grp = new THREE.Group(); grp.name = name; mesh.parent!.add(grp); groups[name] = grp; }
          grp.add(piece);
        }
        mesh.removeFromParent();
      }
      model.updateMatrixWorld(true);
    }
    // The FBX exports park each wheel's pivot far from the wheel and give every wheel its own arbitrary rotation,
    // so rotating the original node spins or steers it about the wrong axis. Instead each wheel hangs from two clean
    // pivots at its centre, aligned with the car: `steer` turns about the car's up axis, `spin` about its axle.
    const wheels = spec.wheels.map((name, i) => {
      const node = model.getObjectByName(name);
      if (!node || !node.parent) return null;
      const centre = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
      const steer = new THREE.Group(), spin = new THREE.Group();
      steer.position.copy(centre);
      model.add(steer); steer.add(spin);
      steer.updateMatrixWorld(true);
      spin.attach(node); // keeps the wheel exactly where it was
      // a motion-blurred rim that fades in at speed, as games do, so the slotted rim never strobes
      const wb = new THREE.Box3().setFromObject(node), r = (wb.max.y - wb.min.y) / 2;
      const outerX = (centre.x > 0 ? wb.max.x : wb.min.x) - centre.x + Math.sign(centre.x) * 0.012;
      const blur = new THREE.Mesh(new THREE.CircleGeometry(r * 0.62, 40), new THREE.MeshStandardMaterial({ map: rimBlurTexture(), transparent: true, opacity: 0, depthWrite: false, roughness: 0.4, metalness: 0.6 }));
      blur.position.x = outerX; blur.rotation.y = Math.sign(centre.x) * Math.PI / 2;
      steer.add(blur);
      return { steer, spin, blur, front: i < 2 };
    }).filter(Boolean) as { steer: THREE.Group; spin: THREE.Group; blur: THREE.Mesh; front: boolean }[];
    // everything except the wheels hangs from `body`, so suspension roll and pitch tilt the body, never the wheels
    const body = new THREE.Group();
    for (const c of [...model.children]) if (!wheels.some(w => w.steer === c)) body.attach(c);
    model.add(body);
    const atlas = 'atlas' in spec && !!spec.atlas;
    const lensRe = 'lens' in spec ? spec.lens : atlas ? spec.body : /headlight_glass|light_glass|lamp/i;
    // a lens that shares its texture with other parts is treated like an atlas: only clearly red pixels are lamps
    const lights = lamps ? buildLamps(body, lensRe, atlas || 'lens' in spec, 'zones' in spec ? spec.zones : [0.53, 0.71]) : null;
    return { model, wheels, body, lights };
  }, [scene, paint, spec, shadow, lamps]);
  const angle = useRef(0);
  const red = useRef<THREE.MeshStandardMaterial>(null), blue = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }, dt) => {
    const mo = motion?.current;
    if (mo && wheels.length) {
      // The rim has ~20 slots (one every 0.31 rad), so more than ~0.12 rad per frame strobes backwards.
      // Cap the visible spin there and let the blurred disc take over as speed builds.
      angle.current += Math.max(-0.12, Math.min(0.12, (mo.speed / 0.31) * dt));
      const blurA = THREE.MathUtils.clamp((Math.abs(mo.speed) - 2.5) / 4, 0, 0.92);
      for (const w of wheels) {
        w.spin.rotation.x = angle.current;
        w.steer.rotation.y = w.front ? mo.steer * 0.45 : 0;
        (w.blur.material as THREE.MeshStandardMaterial).opacity = blurA;
        w.blur.visible = blurA > 0.01;
      }
    }
    if (mo) { body.rotation.set(mo.pitch ?? 0, 0, mo.roll ?? 0); body.position.y = mo.bob ?? 0; }
    if (mo && lights) {
      const blink = (clock.elapsedTime % 0.7) < 0.38;
      const k = 1 - Math.exp(-dt * 18); // lamps ramp up and down like real bulbs instead of popping
      lights.uTail.value += ((mo.brake ? 6 : 0.9) - lights.uTail.value) * k;
      lights.uRev.value += ((mo.reverse ? 4 : 0) - lights.uRev.value) * k;
      lights.uSigL.value += ((mo.signal === -1 && blink ? 1 : 0) - lights.uSigL.value) * Math.min(1, k * 2);
      lights.uSigR.value += ((mo.signal === 1 && blink ? 1 : 0) - lights.uSigR.value) * Math.min(1, k * 2);
      lights.uHead.value = 2.2 * ambience.dusk;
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

const LUXURY_URL = '/models/cars/luxury_saloon/luxury_saloon.glb';

/** A Paris registration (fictional). */
function parisPlate() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#123c9c'; g.fillRect(0, 0, 120, 256); g.fillRect(904, 0, 120, 256);
  g.fillStyle = '#ffffff'; g.font = '700 86px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('F', 60, 180); g.font = '700 72px Arial, sans-serif'; g.fillText('75', 964, 180);
  g.fillStyle = '#ffd400'; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.beginPath(); g.arc(60 + Math.cos(a) * 34, 80 + Math.sin(a) * 34, 5, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#111111'; g.font = '700 168px "Arial Narrow", Arial, sans-serif'; g.fillText('BS-750-PX', 512, 136);
  g.strokeStyle = '#111111'; g.lineWidth = 8; g.strokeRect(4, 4, 1016, 248);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
  return t;
}

/**
 * The Boss's car: a long, low luxury saloon in black, chrome grille, privacy glass and Paris plates
 * ("Gourami", a fictional design; see LICENSES-cars.md).
 */
export function LuxurySaloon({ paint = '#0b0d11' }: { paint?: string }) {
  const { scene } = useAsset(LUXURY_URL);
  const model = useMemo(() => {
    const m = scene.clone(true);
    const plate = parisPlate();
    m.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      if (mat.name === 'Paint') { mat.color.set(paint); mat.metalness = 0.75; mat.roughness = 0.2; mat.envMapIntensity = 1.6; }
      else if (mat.name === 'Glass') { mat.color.set('#07090c'); mat.metalness = 0.6; mat.roughness = 0.08; mat.envMapIntensity = 1.2; } // privacy glass
      else if (mat.name === 'Chrome') { mat.metalness = 1; mat.roughness = 0.12; mat.envMapIntensity = 1.8; }
      else if (mat.name === 'RearLED') { mat.emissive.set('#ff1a10'); mat.emissiveIntensity = 2.2; mat.toneMapped = false; }
      else if (/^NumberPlate/.test(mat.name)) { mat.map = plate; }
      mesh.material = mat; mesh.castShadow = false; mesh.receiveShadow = true;
    });
    return m;
  }, [scene, paint]);
  return <primitive object={model} />;
}
preloadAsset(LUXURY_URL);
