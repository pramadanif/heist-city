// The Seine, stone quays, a bridge, roads and sidewalks with photoscanned PBR textures (Poly Haven, CC0).
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { Lamp } from './Props';
import { ambience } from '../game/ambience';
import { BLOCK, CELL, N, PARKS, PLAZA, PROMENADE_X, QUAY_X, RIVER_W, SUN_DIR, W, cellCenter } from '../game/world';

export const FOG_COLOR = '#cfdae6';
export const sunDir = new THREE.Vector3(...SUN_DIR).normalize();

const TEX = (name: string) => [
  `/textures/${name}/${name}_diff_1k.jpg`,
  `/textures/${name}/${name}_nor_gl_1k.jpg`,
  `/textures/${name}/${name}_arm_1k.jpg`,
];

/** Loads a Poly Haven texture set and returns material props with the given tiling. */
export function usePbr(name: string, repeat: [number, number], opts: { color?: boolean; normalScale?: number } = {}) {
  const [diff, nor, arm] = useTexture(TEX(name));
  return useMemo(() => {
    const tile = (t: THREE.Texture, srgb: boolean) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(repeat[0], repeat[1]);
      c.anisotropy = 8;
      c.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      c.needsUpdate = true;
      return c;
    };
    const ns = opts.normalScale ?? 1;
    return {
      ...(opts.color === false ? {} : { map: tile(diff, true) }),
      normalMap: tile(nor, false),
      normalScale: new THREE.Vector2(ns, ns),
      roughnessMap: tile(arm, false),
      aoMap: tile(arm, false),
      aoMapIntensity: 0.8,
      metalness: 0,
    };
  }, [diff, nor, arm, repeat[0], repeat[1], opts.color, opts.normalScale]);
}

export const RIVER_Y = -3.6;
export const BRIDGE_Z = cellCenter(4, 0).z;
const RIVER_MID = QUAY_X - RIVER_W / 2;

export function River() {
  const normals = useTexture('/textures/waternormals.jpg');
  // Reflects the HDRI environment instead of re-rendering the city into a mirror texture:
  // the mirror pass cost a full second render of the scene every frame.
  const water = useMemo(() => {
    const n1 = normals.clone(); n1.wrapS = n1.wrapT = THREE.RepeatWrapping; n1.repeat.set(6, 240); n1.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ color: '#284f52', roughness: 0.06, metalness: 0.0, normalMap: n1, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.25 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(RIVER_W + 4, 3000), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(RIVER_MID, RIVER_Y, W / 2); m.receiveShadow = true;
    return m;
  }, [normals]);
  useFrame((_, dt) => {
    const n = (water.material as THREE.MeshStandardMaterial).normalMap!;
    n.offset.x += dt * 0.004; n.offset.y += dt * 0.012;
  });
  const wall = usePbr('white_sandstone_blocks_02', [400, 1.2], { normalScale: 1.2 });
  const cobble = usePbr('cobblestone_pavement', [2, 600], { normalScale: 1 });
  const H = 0.3 - RIVER_Y + 1.5;
  return (
    <group>
      <primitive object={water} />
      {/* quay walls on both banks */}
      {[QUAY_X - 0.6, QUAY_X - RIVER_W + 0.6].map(x => (
        <mesh key={x} position={[x, 0.3 - H / 2, W / 2]} castShadow receiveShadow>
          <boxGeometry args={[1.2, H, 3000]} />
          <meshStandardMaterial {...wall} color="#d9ccb5" />
        </mesh>
      ))}
      {/* low stone parapet along the near quay, open where the street runs onto the bridge */}
      {[[W / 2 - 1500, BRIDGE_Z - 8], [BRIDGE_Z + 8, W / 2 + 1500]].map(([z0, z1]) => (
        <mesh key={z0} position={[QUAY_X + 0.35, 0.75, (z0 + z1) / 2]} castShadow receiveShadow>
          <boxGeometry args={[0.7, 0.9, z1 - z0]} />
          <meshStandardMaterial {...wall} color="#e6dac6" />
        </mesh>
      ))}
      {/* cobbled quay walk between parapet and the promenade */}
      <mesh rotation-x={-Math.PI / 2} position={[(QUAY_X + PROMENADE_X - 4) / 2, 0.02, W / 2]} receiveShadow>
        <planeGeometry args={[PROMENADE_X - 4 - QUAY_X, 3000]} />
        <meshStandardMaterial {...cobble} color="#cdbfae" />
      </mesh>
      <Bridge />
    </group>
  );
}

/**
 * Three-arch stone bridge carrying the Bridge exit across the river, dressed like the great Paris bridges:
 * pale voussoirs and keystones on each arch, a moulded cornice, vase-baluster balustrades, cast-iron lamps
 * and four tall end piers crowned in gold.
 */
function Bridge() {
  const stone = usePbr('white_sandstone_blocks_02', [6, 1.5], { normalScale: 1.1 });
  const L = RIVER_W + 2, top = 0.3;
  const span = L / 3, rx = span * 0.4, ry = top - RIVER_Y - 1.1;
  const archCentres = [0, 1, 2].map(k => -L / 2 + span * (k + 0.5));
  const geo = useMemo(() => {
    const bottom = RIVER_Y - 1.5;
    const s = new THREE.Shape();
    s.moveTo(-L / 2, bottom); s.lineTo(L / 2, bottom); s.lineTo(L / 2, top); s.lineTo(-L / 2, top); s.lineTo(-L / 2, bottom);
    // shallow elliptical arches springing from the waterline, kept below the deck
    for (const cx of archCentres) {
      const h = new THREE.Path();
      h.moveTo(cx + rx, bottom + 0.4); h.lineTo(cx + rx, RIVER_Y);
      h.absellipse(cx, RIVER_Y, rx, ry, 0, Math.PI, false, 0);
      h.lineTo(cx - rx, bottom + 0.4); h.lineTo(cx + rx, bottom + 0.4);
      s.holes.push(h);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 14, bevelEnabled: false, curveSegments: 24 });
    g.translate(0, 0, -7);
    return g;
  }, []);
  // the ring of voussoirs round each arch, standing slightly proud of both faces
  const voussoir = useMemo(() => {
    const ring = new THREE.Shape(), t = 0.9;
    ring.absellipse(0, 0, rx + t, ry + t, 0, Math.PI, false, 0);
    ring.lineTo(-rx, 0);
    ring.absellipse(0, 0, rx, ry, Math.PI, 0, true, 0);
    ring.lineTo(rx + t, 0);
    return new THREE.ExtrudeGeometry(ring, { depth: 14.3, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -7.15);
  }, []);
  const balusters = useMemo(() => {
    // a turned vase baluster
    const prof = [[0.0, 0], [0.09, 0], [0.09, 0.06], [0.05, 0.1], [0.075, 0.32], [0.045, 0.52], [0.06, 0.58], [0.06, 0.62], [0.0, 0.62]].map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(prof, 8);
    const pts: THREE.Matrix4[] = [], o = new THREE.Object3D();
    for (const z of [-6.6, 6.6]) for (let x = -L / 2 + 3; x <= L / 2 - 3; x += 0.36) { o.position.set(x, 0.56, z); o.updateMatrix(); pts.push(o.matrix.clone()); }
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#efe5d3', roughness: 0.8 }), pts.length);
    pts.forEach((mx, i) => m.setMatrixAt(i, mx)); m.castShadow = true; m.receiveShadow = true;
    return m;
  }, []);
  const gold = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e8b84a', metalness: 1, roughness: 0.28, emissive: '#7a4e10', emissiveIntensity: 0.6 }), []);
  const lampXs = useMemo(() => [-L / 2 + 9, -L / 2 + 22, 0, L / 2 - 22, L / 2 - 9], []);
  return (
    <group position={[RIVER_MID, 0, BRIDGE_Z]}>
      <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial {...stone} color="#e3d6c0" /></mesh>
      {archCentres.map(cx => (
        <group key={cx}>
          <mesh geometry={voussoir} position={[cx, RIVER_Y, 0]} receiveShadow><meshStandardMaterial {...stone} color="#f1e8d8" /></mesh>
          {/* keystone with a carved medallion */}
          <mesh position={[cx, RIVER_Y + ry + 0.45, 0]}><boxGeometry args={[1.3, 1.5, 14.5]} /><meshStandardMaterial {...stone} color="#f6eee0" /></mesh>
          {[7.28, -7.28].map(z => <mesh key={z} position={[cx, RIVER_Y + ry + 0.5, z]} rotation-x={Math.PI / 2} material={gold}><cylinderGeometry args={[0.42, 0.42, 0.1, 24]} /></mesh>)}
        </group>
      ))}
      {/* moulded cornice under the balustrade, overhanging the faces */}
      {[-7.15, 7.15].map(z => <mesh key={z} position={[0, 0.18, z]} castShadow receiveShadow><boxGeometry args={[L, 0.36, 0.5]} /><meshStandardMaterial {...stone} color="#f1e8d8" /></mesh>)}
      {/* balustrade: plinth, vase balusters, hand rail */}
      {[-6.6, 6.6].map(z => (
        <group key={z}>
          <mesh position={[0, 0.43, z]} castShadow receiveShadow><boxGeometry args={[L - 4, 0.26, 0.5]} /><meshStandardMaterial {...stone} color="#ece1cf" /></mesh>
          <mesh position={[0, 1.25, z]} castShadow receiveShadow><boxGeometry args={[L - 4, 0.16, 0.56]} /><meshStandardMaterial {...stone} color="#f3eadb" /></mesh>
          {/* small stone posts dividing the balustrade into bays */}
          {[-1, -0.5, 0, 0.5, 1].map(f => <mesh key={f} position={[f * (L / 2 - 2.5), 0.85, z]} castShadow><boxGeometry args={[0.5, 0.95, 0.6]} /><meshStandardMaterial {...stone} color="#efe4d2" /></mesh>)}
        </group>
      ))}
      <primitive object={balusters} />
      {/* cast-iron candelabra lamps on the posts */}
      <group position={[0, 0.8, 0]}>{lampXs.flatMap(x => [-6.6, 6.6].map(z => <Lamp key={`${x}${z}`} x={x} z={z} />))}</group>
      {/* four end piers, each crowned with a gilded finial */}
      {[-1, 1].flatMap(sx => [-1, 1].map(sz => (
        <group key={`${sx}${sz}`} position={[sx * (L / 2 - 1.2), 0.3, sz * 6.6]}>
          <mesh position={[0, 0.9, 0]} castShadow receiveShadow><boxGeometry args={[2.2, 1.8, 2.2]} /><meshStandardMaterial {...stone} color="#e9dfcc" /></mesh>
          <mesh position={[0, 5.4, 0]} castShadow receiveShadow><boxGeometry args={[1.5, 7.4, 1.5]} /><meshStandardMaterial {...stone} color="#efe5d3" /></mesh>
          <mesh position={[0, 9.3, 0]} castShadow><boxGeometry args={[2.0, 0.5, 2.0]} /><meshStandardMaterial {...stone} color="#f3eadb" /></mesh>
          <mesh position={[0, 9.9, 0]} material={gold}><cylinderGeometry args={[0.55, 0.75, 0.7, 20]} /></mesh>
          <mesh position={[0, 10.9, 0]} material={gold}><sphereGeometry args={[0.6, 20, 14]} /></mesh>
          <mesh position={[0, 12.1, 0]} material={gold}><coneGeometry args={[0.38, 1.8, 16]} /></mesh>
          {[0, Math.PI / 2].map(r => <mesh key={r} position={[0, 11.2, 0]} rotation-y={r} material={gold}><torusGeometry args={[0.85, 0.07, 8, 24, Math.PI]} /></mesh>)}
        </group>
      )))}
    </group>
  );
}

export function Ground() {
  const asphalt = usePbr('asphalt_02', [(W + 16) / 8, (W + 40) / 8], { normalScale: 0.8 });
  const asphaltLong = usePbr('asphalt_02', [1, (W + 600) / 8], { normalScale: 0.8 });
  // grey precast slabs about 1.1 m square, like the pavements along Paris boulevards
  const pav = usePbr('precast_stone_paving', [BLOCK / 2.2, BLOCK / 2.2], { normalScale: 1 });
  const prom = usePbr('precast_stone_paving', [8 / 2.2, (W + 600) / 2.2], { normalScale: 1 });
  // Paris squares: a lawn inside a pale gravel allée
  const lawn = usePbr('leafy_grass', [(BLOCK - 9) / 3, (BLOCK - 9) / 3], { normalScale: 0.8 });
  const gravel = usePbr('coast_sand_01', [(BLOCK - 2) / 4, (BLOCK - 2) / 4], { normalScale: 0.6 });
  const blocks = useMemo(() => {
    const out: { x: number; z: number; park: boolean }[] = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!PLAZA.has(`${r}-${c}`)) out.push({ x: c * CELL + CELL / 2, z: r * CELL + CELL / 2, park: PARKS.has(`${r}-${c}`) });
    return out;
  }, []);
  const dashes = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 3), new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }), 2000);
    const o = new THREE.Object3D(); let i = 0;
    for (let k = 0; k <= N; k++) for (let s = -6; s < W + 6; s += 7) {
      o.position.set(k * CELL, 0.02, s); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); m.setMatrixAt(i++, o.matrix);
      o.position.set(s, 0.02, k * CELL); o.rotation.set(-Math.PI / 2, 0, Math.PI / 2); o.updateMatrix(); m.setMatrixAt(i++, o.matrix);
    }
    m.count = i; m.receiveShadow = true;
    return m;
  }, []);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[(QUAY_X + 700) / 2, -0.05, W / 2]} receiveShadow>
        <planeGeometry args={[700 - QUAY_X, 3000]} />
        <meshStandardMaterial {...asphalt} color="#a9a4ad" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[QUAY_X - RIVER_W - 300, 0.0, W / 2]} receiveShadow>
        <planeGeometry args={[600, 3000]} />
        <meshStandardMaterial {...asphalt} color="#a9a4ad" />
      </mesh>

      <mesh rotation-x={-Math.PI / 2} position={[W / 2 - 2, 0, W / 2]} receiveShadow>
        <planeGeometry args={[W + 16, W + 40]} />
        <meshStandardMaterial {...asphalt} color="#dedae2" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.003, W / 2]} receiveShadow>
        <planeGeometry args={[8, W + 600]} />
        <meshStandardMaterial {...asphaltLong} color="#dedae2" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[W + 60, 0.003, CELL * 3]} receiveShadow>
        <planeGeometry args={[120, 8]} />
        <meshStandardMaterial {...asphalt} color="#dedae2" />
      </mesh>
      {/* plain boxes keep the slab texture's UVs at 0..1 per face, so the tiling stays true to scale */}
      <mesh position={[PROMENADE_X - 2, 0.14, W / 2]} receiveShadow>
        <boxGeometry args={[8, 0.28, W + 600]} />
        <meshStandardMaterial {...prom} color="#dcd8d2" />
      </mesh>
      {blocks.map((b, i) => (
        <group key={i} position={[b.x, 0, b.z]}>
          <mesh position={[0, 0.14, 0]} receiveShadow>
            <boxGeometry args={[BLOCK, 0.28, BLOCK]} />
            <meshStandardMaterial {...pav} color="#dcd8d2" />
          </mesh>
          {b.park && (
            <>
              <mesh position={[0, 0.3, 0]} receiveShadow>
                <boxGeometry args={[BLOCK - 2, 0.04, BLOCK - 2]} />
                <meshStandardMaterial {...gravel} color="#d8cdb8" />
              </mesh>
              <mesh position={[0, 0.34, 0]} receiveShadow>
                <boxGeometry args={[BLOCK - 9, 0.08, BLOCK - 9]} />
                <meshStandardMaterial {...lawn} color="#c9c2a8" />
              </mesh>
            </>
          )}
        </group>
      ))}
      <primitive object={dashes} />
      <ParkHoops />
    </group>
  );
}

/** The knee-high iron hoops that edge every Paris lawn, one InstancedMesh for all squares. */
function ParkHoops() {
  const mesh = useMemo(() => {
    const geo = new THREE.TorusGeometry(0.32, 0.018, 4, 10, Math.PI);
    const spots: [number, number, number][] = [];
    const half = (BLOCK - 9) / 2 + 0.15;
    for (const key of PARKS) {
      const [r, c] = key.split('-').map(Number); const p = cellCenter(r, c);
      for (let t = -half; t < half; t += 0.6) {
        spots.push([p.x + t + 0.3, p.z - half, 0], [p.x + t + 0.3, p.z + half, 0]);
        spots.push([p.x - half, p.z + t + 0.3, Math.PI / 2], [p.x + half, p.z + t + 0.3, Math.PI / 2]);
      }
    }
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.6, roughness: 0.45 }), spots.length);
    const o = new THREE.Object3D();
    spots.forEach(([x, z, ry], i) => { o.position.set(x, 0.3, z); o.rotation.set(0, ry, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    return m;
  }, []);
  return <primitive object={mesh} />;
}

export function Lights({ quality }: { quality: 'low' | 'medium' | 'high' }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const size = quality === 'high' ? 4096 : 2048;
  useEffect(() => {
    const l = light.current; if (!l) return;
    l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); (l.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
  }, [size]);
  const target = useMemo(() => new THREE.Object3D(), []);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const dayCol = useMemo(() => new THREE.Color('#fff2e2'), []), duskCol = useMemo(() => new THREE.Color('#8fa6d8'), []);
  useFrame(({ camera, gl }) => {
    const l = light.current; if (!l) return;
    // overhead views (the reveal map and the switch shot) show no sun shadows: from that height the 160 m shadow
    // area slides under the camera and its contents pop in and out. The map is still drawn every frame so it is
    // never stale when the camera comes back down.
    const cm = useGame.getState().camMode, overhead = cm === 'top' || cm === 'switch';
    if (!gl.shadowMap.autoUpdate) gl.shadowMap.autoUpdate = true;
    const d = ambience.dusk;
    l.intensity = THREE.MathUtils.lerp(2.9, 0.45, d); l.color.copy(dayCol).lerp(duskCol, d);
    // seen from high up, the 160 m shadow area slides under the camera and its edge made dark patches pop in and
    // out; fade the shadows away as the camera climbs (intensity only, so no shader recompiles)
    l.shadow.intensity = overhead ? 0 : THREE.MathUtils.lerp(1, 0.55, d) * (1 - THREE.MathUtils.smoothstep(camera.position.y, 18, 55)); // softer at night, when the moon is the only light
    if (hemi.current) hemi.current.intensity = THREE.MathUtils.lerp(0.5, 0.18, d);
    // keep the shadow frustum centered on what the camera is looking at, snapped to avoid shimmer
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const p = camera.position.clone().addScaledVector(fwd, 35); p.y = 0;
    p.x = Math.round(p.x / 2) * 2; p.z = Math.round(p.z / 2) * 2;
    target.position.copy(p);
    l.position.copy(p).addScaledVector(sunDir, 180);
    target.updateMatrixWorld();
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#dfeaf7', '#8a7b6c', 0.5]} />
      <directionalLight ref={light} target={target} color="#fff2e2" intensity={2.9} castShadow={quality !== 'low'}
        shadow-mapSize={[size, size]} shadow-bias={-0.0003} shadow-normalBias={0.03}
        shadow-camera-left={-80} shadow-camera-right={80} shadow-camera-top={80} shadow-camera-bottom={-80}
        shadow-camera-near={10} shadow-camera-far={420} />
      <primitive object={target} />
    </>
  );
}
