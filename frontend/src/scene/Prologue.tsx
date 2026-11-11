// The briefing on the bridge at night, Eiffel Tower behind: the thief walks up to the Boss, who explains the job.
// Always mounted (hidden) so its shaders compile during the loading screen.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { heistCam } from '../game/reveal';
import { LINES, PROLOGUE_LENGTH, lineAt, prologue } from '../game/prologue';
import { BRIDGE_Z } from './Landscape';
import { Person, type Motion } from './Person';
import { useAsset, preloadAsset } from './assets';
import { CarModel, type CarMotion } from './Vehicles';
import { EIFFEL } from '../game/world';
import { LuxurySaloon } from './Vehicles';

const DECK = 0.3;
const BOSS = new THREE.Vector3(-84, DECK, BRIDGE_Z + 4.6);
const MEET = new THREE.Vector3(-81.6, DECK, BRIDGE_Z + 3.6);
const FROM = new THREE.Vector3(-72, DECK, BRIDGE_Z + 2.4);
// the Boss's car, parked along the bridge behind him, nose toward the tower
const BOSS_CAR = new THREE.Vector3(-89.5, DECK, BRIDGE_Z + 1.9);
// the opening: a cargo jet sweeps past the Eiffel Tower, lands at an airport outside the city, and an armoured
// truck with a police escort brings the gold down the avenue into the quarter
const PLANE_URL = '/models/prologue/airliner.glb', TRUCK_URL = '/models/prologue/armored_truck.glb';
const AIRPORT = new THREE.Vector3(-1500, 0, -500);  // far west, beyond the skyline
const TOWER_TOP = 330;
// a low pass right behind the tower, seen from the Champ de Mars lawns
const flyA = new THREE.Vector3(EIFFEL.x + 90, 300, EIFFEL.z - 620), flyB = new THREE.Vector3(EIFFEL.x + 60, 230, EIFFEL.z + 620);

/** Centres a model, stands it on the ground, scales it to `length` metres and turns its nose (the side away
 * from `rear`, or along its longest side) to +z. */
function useNormalized(url: string, length: number, rear?: RegExp, axis?: RegExp, repaint?: (m: THREE.MeshStandardMaterial) => THREE.Material) {
  const { scene } = useAsset(url);
  return useMemo(() => {
    const inner = scene.clone(true);
    inner.updateMatrixWorld(true);
    const boxOf = (re?: RegExp) => { const b = new THREE.Box3(); inner.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (!re || re.test(m.name + ' ' + (m.material as THREE.Material).name))) b.expandByObject(m); }); return b; };
    const all = boxOf(), ax = axis ? boxOf(axis) : all;
    const sz = ax.getSize(new THREE.Vector3()), c = all.getCenter(new THREE.Vector3());
    const alongX = sz.x > sz.z;
    let yaw = alongX ? Math.PI / 2 : 0; // longest side to z (rotating +90° about y sends +x to -z)
    if (rear) {
      const r = boxOf(rear).getCenter(new THREE.Vector3()).sub(c);
      const fwd = alongX ? -r.x : -r.z; // the nose is opposite the rear
      if (alongX) yaw = fwd > 0 ? -Math.PI / 2 : Math.PI / 2; else yaw = fwd > 0 ? 0 : Math.PI;
    }
    const k = length / Math.max(sz.x, sz.z);
    const pivot = new THREE.Group(), turn = new THREE.Group();
    inner.position.set(-c.x, -all.min.y, -c.z);
    turn.rotation.y = yaw; turn.add(inner);
    pivot.scale.setScalar(k); pivot.add(turn);
    pivot.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; if (repaint) m.material = repaint(m.material as THREE.MeshStandardMaterial); } });
    return pivot;
  }, [scene, length, rear, axis, repaint]);
}

/** Zama Air livery (yellow body, black tail): the downloaded model wears a real airline's livery, which must not appear in the game. */
const cargoLivery = (src: THREE.MeshStandardMaterial) => {
  const m = src.clone();
  if (/fuselage|Object0[12]/i.test(m.name)) { m.map = null; m.color.set('#ffd208'); m.metalness = 0.25; m.roughness = 0.35; }
  else if (/tail|kil/i.test(m.name)) { m.map = null; m.color.set('#111111'); m.metalness = 0.3; m.roughness = 0.4; }
  return m;
};

function canvasTex(w: number, h: number, paint: (g: CanvasRenderingContext2D, t: THREE.CanvasTexture) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  paint(c.getContext('2d')!, t); return t;
}

/** The real Zama wordmark (cut from the official avatar, black on yellow) followed by "AIR". */
function logoTitle() {
  return canvasTex(1024, 192, (g, t) => {
    const img = new Image();
    img.onload = () => {
      // the avatar is the wordmark centred on yellow
      const sw = img.naturalWidth * 0.84, sh = img.naturalHeight * 0.22, sx = img.naturalWidth * 0.08, sy = img.naturalHeight * 0.39;
      const dh = 150, dw = dh * sw / sh;
      g.clearRect(0, 0, 1024, 192);
      g.drawImage(img, sx, sy, sw, sh, 20, 21, dw, dh);
      // keep only the black letters: the avatar's yellow becomes transparent, so the paint shows through
      const px = g.getImageData(0, 0, 1024, 192), d = px.data;
      for (let i = 0; i < d.length; i += 4) { const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; d[i + 3] = d[i + 3] * THREE.MathUtils.clamp((0.75 - lum) / 0.45, 0, 1); d[i] = d[i + 1] = d[i + 2] = 17; }
      g.putImageData(px, 0, 0);
      g.fillStyle = '#111111'; g.font = '600 150px "Barlow Condensed", sans-serif'; g.textBaseline = 'middle';
      g.fillText('AIR', 40 + dw, 100);
      t.needsUpdate = true;
    };
    img.src = '/brand/zama-logo.png';
  });
}

/** A row of cabin windows and the forward door, drawn as dark rounded panes. */
const windowRow = () => canvasTex(2048, 64, g => {
  g.clearRect(0, 0, 2048, 64);
  for (let i = 0; i < 38; i++) {
    const x = 60 + i * 51; if (i === 3) continue;
    g.fillStyle = '#1b2430'; g.beginPath(); g.roundRect(x, 14, 26, 36, 12); g.fill();
    g.fillStyle = 'rgba(255,220,160,.55)'; g.beginPath(); g.roundRect(x + 4, 18, 18, 28, 9); g.fill(); // warm cabin light
  }
  g.strokeStyle = '#3a3a3a'; g.lineWidth = 4; g.strokeRect(205, 4, 44, 58); // forward door
});

/** Livery decals sized from the model's own fuselage and tail: windows, the Zama logo, a Z on the fin, cockpit. */
function Titles({ model }: { model: THREE.Object3D }) {
  const parts = useMemo(() => {
    // measured in the plane group's space (the model's own scale included), where the decals are placed
    model.updateMatrixWorld(true);
    const inv = model.parent ? model.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
    const box = (re: RegExp) => { const b = new THREE.Box3(); model.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && re.test((m.material as THREE.Material).name)) { const bb = new THREE.Box3().setFromObject(m).applyMatrix4(inv); b.union(bb); } }); return b; };
    const mat = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide });
    const glow = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false, side: THREE.DoubleSide });
    const fin = canvasTex(256, 256, g => { g.fillStyle = '#ffd208'; g.font = '400 230px "Bebas Neue", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Z', 128, 140); });
    // cockpit glazing, u runs towards the nose, v up the side: two side windows, then the windscreen sweeping up
    const cockpit = canvasTex(256, 128, g => {
      const pane = (pts: number[][]) => {
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
        const gr = g.createLinearGradient(0, 10, 0, 100); gr.addColorStop(0, '#2b3a4c'); gr.addColorStop(0.45, '#0c121a'); gr.addColorStop(1, '#05080c');
        g.fillStyle = gr; g.fill(); g.lineWidth = 5; g.strokeStyle = '#1b1d21'; g.stroke();
      };
      pane([[22, 58], [84, 52], [84, 92], [26, 94]]);
      pane([[98, 50], [160, 40], [162, 92], [98, 92]]);
      pane([[176, 34], [242, 12], [246, 90], [176, 92]]);
    });
    const glass = new THREE.MeshStandardMaterial({ map: cockpit, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.12, metalness: 0.7, side: THREE.DoubleSide });
    return { fus: box(/fuselage/i), tail: box(/tail|kil/i), logo: mat(logoTitle()), windows: glow(windowRow()), fin: mat(fin), cockpit: glass };
  }, [model]);
  const { fus, tail } = parts;
  const strips = useMemo(() => {
    if (fus.isEmpty()) return null;
    // the fuselage as an elliptical tube: decals are curved strips laid just proud of its skin
    const len = fus.max.z - fus.min.z, rx = (fus.max.x - fus.min.x) / 2, ry = (fus.max.y - fus.min.y) / 2;
    const cx = (fus.min.x + fus.max.x) / 2, cy = (fus.min.y + fus.max.y) / 2;
    const strip = (side: 1 | -1, a0: number, a1: number, z0: number, z1: number) => {
      const N = 40, M = 6, pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
        const z = z0 + (z1 - z0) * (i / N), a = a0 + (a1 - a0) * (j / M);
        pos.push(cx + side * Math.cos(a) * (rx + 0.025), cy + Math.sin(a) * (ry + 0.025), z);
        uv.push(side > 0 ? 1 - i / N : i / N, j / M); // reads nose-to-tail on the right, tail-to-nose on the left (as on real jets)
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
        const q = i * (M + 1) + j;
        if (side > 0) idx.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2); else idx.push(q, q + 1, q + M + 1, q + 1, q + M + 2, q + M + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g.computeVertexNormals(); return g;
    };
    const mid = (k0: number, k1: number) => [fus.min.z + len * k0, fus.min.z + len * k1] as const;
    // windows sit just above the equator, the logo below them; strip lengths keep the textures' proportions
    const winA = [0.1, 0.32], logoA = [-0.46, 0.0];
    const [wz0, wz1] = mid(0.16, 0.84);
    const logoLen = (logoA[1] - logoA[0]) * ry * (1024 / 192), lc = 0.5;
    const [lz0, lz1] = [fus.min.z + len * lc - logoLen / 2, fus.min.z + len * lc + logoLen / 2];
    return [1, -1].flatMap(sd => [
      { g: strip(sd as 1 | -1, winA[0], winA[1], wz0, wz1), m: parts.windows },
      { g: strip(sd as 1 | -1, logoA[0], logoA[1], lz0, lz1), m: parts.logo },
    ]);
  }, [fus, parts]);
  // the nose tapers, so the cockpit glazing is laid onto the real skin: each vertex is found by casting a ray at the hull
  const cockpit = useMemo(() => {
    if (fus.isEmpty()) return null;
    model.updateMatrixWorld(true);
    const P = model.parent ? model.parent.matrixWorld.clone() : new THREE.Matrix4(), inv = P.clone().invert();
    const meshes: THREE.Mesh[] = []; model.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const all = new THREE.Box3().setFromObject(model).applyMatrix4(inv);
    const len = all.max.z - all.min.z, nose = all.max.z;
    const cx = (fus.min.x + fus.max.x) / 2, cy = (fus.min.y + fus.max.y) / 2, R = Math.max(fus.max.x - fus.min.x, fus.max.y - fus.min.y);
    const ray = new THREE.Raycaster();
    const skin = (side: number, a: number, z: number) => {
      const o = new THREE.Vector3(cx + side * Math.cos(a) * R * 2, cy + Math.sin(a) * R * 2, z).applyMatrix4(P);
      const t = new THREE.Vector3(cx, cy, z).applyMatrix4(P);
      ray.set(o, t.sub(o).normalize());
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) return null;
      const p = hit.point.applyMatrix4(inv), n = new THREE.Vector3(p.x - cx, p.y - cy, 0).normalize();
      return p.addScaledVector(n, 0.03);
    };
    const z0 = nose - len * 0.14, z1 = nose - len * 0.07, N = 14, M = 8, A0 = 0.12, A1 = 1.2;
    return [1, -1].map(side => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      let last = new THREE.Vector3(cx, cy, z0);
      for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
        const z = z0 + (z1 - z0) * (i / N), p = skin(side, A0 + (A1 - A0) * (j / M), z) ?? last;
        last = p; pos.push(p.x, p.y, p.z); uv.push(i / N, j / M);
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const q = i * (M + 1) + j; idx.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g.computeVertexNormals(); return g;
    });
  }, [model, fus]);
  if (!strips) return null;
  const ty = tail.isEmpty() ? fus.max.y + 4 : (tail.min.y + tail.max.y) / 2 + (tail.max.y - tail.min.y) * 0.15, tz = tail.isEmpty() ? fus.min.z + 3 : (tail.min.z + tail.max.z) / 2;
  return (
    <>
      {strips.map((st, i) => <mesh key={i} name="livery-decal" geometry={st.g} material={st.m} />)}
      {cockpit?.map((g, i) => <mesh key={`c${i}`} name="cockpit-glass" geometry={g} material={parts.cockpit} />)}
      {[1, -1].map(sx => <mesh key={sx} position={[sx * 0.16, ty, tz]} rotation-y={sx * Math.PI / 2} material={parts.fin}><planeGeometry args={[2.6, 2.6]} /></mesh>)}
    </>
  );
}

/** Navigation lights that blink like a real airliner's: red port, green starboard, white strobes. */
function NavLights({ span }: { span: number }) {
  const strobe = useRef<THREE.MeshBasicMaterial>(null), beacon = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (strobe.current) strobe.current.opacity = (t % 1.2) < 0.06 || ((t + 0.15) % 1.2) < 0.06 ? 1 : 0;
    if (beacon.current) beacon.current.opacity = (t % 1) < 0.12 ? 1 : 0.1;
  });
  const dot = (x: number, y: number, z: number, col: THREE.Color, ref?: React.Ref<THREE.MeshBasicMaterial>, r = 0.7) => (
    <mesh position={[x, y, z]}><sphereGeometry args={[r, 10, 8]} /><meshBasicMaterial ref={ref} color={col} toneMapped={false} transparent /></mesh>
  );
  return (
    <>
      {dot(span / 2, 2, 0, new THREE.Color(0.3, 4, 0.6))}
      {dot(-span / 2, 2, 0, new THREE.Color(4, 0.2, 0.15))}
      {dot(0, 5.5, -2, new THREE.Color(4, 0.4, 0.2), beacon, 0.6)}
      {dot(span / 2, 2, -0.5, new THREE.Color(6, 6, 6), strobe, 0.5)}
      {dot(-span / 2, 2, -0.5, new THREE.Color(6, 6, 6), strobe, 0.5)}
      {/* landing lights */}
      <mesh position={[0, 1.6, 8]}><sphereGeometry args={[0.9, 10, 8]} /><meshBasicMaterial color={new THREE.Color(8, 8, 7)} toneMapped={false} /></mesh>
    </>
  );
}

/** A runway at night: dark ground, asphalt strip with edge and centre lights, a terminal and a control tower. */
function Airport() {
  const lights = useMemo(() => {
    const pts: THREE.Matrix4[] = [], o = new THREE.Object3D();
    for (let z = -900; z <= 900; z += 30) for (const x of [-24, 24]) { o.position.set(x, 0.3, z); o.updateMatrix(); pts.push(o.matrix.clone()); }
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 1.6), toneMapped: false }), pts.length);
    pts.forEach((p, i) => m.setMatrixAt(i, p));
    return m;
  }, []);
  return (
    <group position={AIRPORT}>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.05, 0]}><planeGeometry args={[2400, 2400]} /><meshStandardMaterial color="#1b1f1c" roughness={1} /></mesh>
      <mesh rotation-x={-Math.PI / 2}><planeGeometry args={[46, 1900]} /><meshStandardMaterial color="#2a2c30" roughness={0.9} /></mesh>
      {Array.from({ length: 40 }, (_, i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[0, 0.02, -900 + i * 46]}><planeGeometry args={[1.2, 22]} /><meshBasicMaterial color="#d8d6cf" /></mesh>
      ))}
      <primitive object={lights} />
      <mesh position={[120, 12, 160]}><boxGeometry args={[160, 24, 50]} /><meshStandardMaterial color="#20252c" roughness={0.3} metalness={0.6} /></mesh>
      <mesh position={[60, 30, 100]}><cylinderGeometry args={[4, 5, 60, 12]} /><meshStandardMaterial color="#55595f" /></mesh>
      <mesh position={[60, 63, 100]}><cylinderGeometry args={[9, 7, 8, 12]} /><meshStandardMaterial color="#1c2430" emissive="#7fb2e5" emissiveIntensity={0.6} /></mesh>
    </group>
  );
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function PrologueScene() {
  const root = useRef<THREE.Group>(null);
  const plane = useRef<THREE.Group>(null), truck = useRef<THREE.Group>(null), escorts = useRef<(THREE.Group | null)[]>([]);
  const planeModel = useNormalized(PLANE_URL, 36, /tail/i, /fuselage/i, cargoLivery);
  const truckModel = useNormalized(TRUCK_URL, 7.2, /reardoor|bumper_rear|Stoplights/i);
  const convoy = useRef<CarMotion>({ speed: 14, steer: 0 });
  const truckBody = useRef<THREE.Group>(null);
  // the truck's wheels, regrouped on pivots at their centres so they can roll (the model has them separate)
  const truckWheels = useMemo(() => {
    truckModel.updateMatrixWorld(true);
    const byWheel = new Map<string, THREE.Object3D[]>();
    truckModel.traverse(o => { const m = /^wheel(FL|FR|RL|RR)_/i.exec(o.name); if (m && (o as THREE.Mesh).isMesh) { const k = m[1].toUpperCase(); byWheel.set(k, [...(byWheel.get(k) ?? []), o]); } });
    const out: THREE.Group[] = [];
    for (const parts of byWheel.values()) {
      const b = new THREE.Box3(); parts.forEach(p => b.expandByObject(p));
      const pivot = new THREE.Group(); pivot.position.copy(truckModel.worldToLocal(b.getCenter(new THREE.Vector3())));
      truckModel.add(pivot); pivot.updateMatrixWorld(true);
      parts.forEach(p => pivot.attach(p));
      out.push(pivot);
    }
    return out;
  }, [truckModel]);
  const roll = useRef(0);
  const thief = useRef<THREE.Group>(null);
  const boss = useRef<THREE.Group>(null);
  const thiefMotion = useRef<Motion>({ speed: 0 });
  const bossMotion = useRef<Motion>({ speed: 0 });

  useFrame((_, dt) => {
    const g = useGame.getState();
    const on = g.camMode === 'prologue';
    if (root.current) root.current.visible = on;
    if (!on) { prologue.t = 0; return; }
    const t = (prologue.t += Math.min(dt, 0.05));
    const line = LINES[lineAt(t)];
    const lt0 = (t - line.at) / line.dur;
    // the jet and the convoy only exist in their own shots
    if (plane.current) plane.current.visible = line.shot === 'flyby' || line.shot === 'airport';
    if (truck.current) truck.current.visible = line.shot === 'airport' || line.shot === 'convoy';
    escorts.current.forEach(e => { if (e) e.visible = line.shot === 'convoy'; });
    if (line.shot === 'flyby' && plane.current) {
      const p = flyA.clone().lerp(flyB, lt0), dir = flyB.clone().sub(flyA).normalize();
      plane.current.position.copy(p); plane.current.rotation.set(-0.04, Math.atan2(dir.x, dir.z), 0.18);
    }
    if (line.shot === 'airport' && plane.current && truck.current) {
      // touchdown and roll-out on the runway; the truck waits on the apron
      const k = ease(Math.min(1, lt0 * 1.1)), z = THREE.MathUtils.lerp(-700, 150, 1 - Math.pow(1 - k, 2));
      const y = Math.max(0, 40 * (1 - lt0 * 2.2));
      plane.current.position.set(AIRPORT.x, AIRPORT.y + y, AIRPORT.z + z); plane.current.rotation.set(y > 0 ? -0.06 : 0, 0, 0);
      truck.current.position.set(AIRPORT.x + 40, 0, AIRPORT.z + 190); truck.current.rotation.y = -Math.PI / 2;
    }
    if (line.shot === 'convoy' && truck.current) {
      // down the avenue toward the Arc, police in front and behind
      // southbound in the right-hand lane, starting clear of the opera house that closes the avenue
      const z = THREE.MathUtils.lerp(-42, 110, lt0), speed = 152 / line.dur;
      truck.current.position.set(-1.8, 0, z); truck.current.rotation.y = 0;
      // a heavy truck: wheels rolling, the body swaying and bobbing a little on the cobbles
      roll.current += (speed / 0.5) * dt;
      truckWheels.forEach(w => { w.rotation.x = roll.current; });
      if (truckBody.current) { truckBody.current.position.y = Math.sin(t * 9) * 0.012; truckBody.current.rotation.z = Math.sin(t * 1.7) * 0.008; }
      convoy.current.speed = speed;
      escorts.current.forEach((e, i) => { if (e) { e.position.set(-1.8 + (i ? 0.3 : -0.2), 0, z + (i ? -11 : 12)); e.rotation.y = 0; } });
    }

    // the thief walks up during the second card, then stands facing the Boss
    const walk = LINES.find(l => l.shot === 'walk')!;
    const k = Math.min(1, Math.max(0, (t - walk.at) / (walk.dur - 0.3)));
    const tp = FROM.clone().lerp(MEET, k);
    thiefMotion.current.speed = k > 0 && k < 1 ? FROM.distanceTo(MEET) / (walk.dur - 0.3) : 0;
    const toBoss = Math.atan2(BOSS.x - MEET.x, BOSS.z - MEET.z);
    if (thief.current) {
      thief.current.position.copy(tp);
      thief.current.rotation.y = k < 1 ? Math.atan2(MEET.x - FROM.x, MEET.z - FROM.z) : toBoss;
      thief.current.visible = t >= walk.at - 0.2;
    }
    // the Boss looks out at the tower until the thief arrives, then turns round
    const turn = ease((t - (walk.at + walk.dur - 1.2)) / 1.0);
    if (boss.current) boss.current.rotation.y = -Math.PI / 2 + (Math.atan2(MEET.x - BOSS.x, MEET.z - BOSS.z) + Math.PI / 2) * turn;
    bossMotion.current.action = line.who === 'THE BOSS' ? 'Talk' : undefined;

    // shots
    const dir = BOSS.clone().sub(MEET).setY(0).normalize(), right = v(dir.z, 0, -dir.x);
    const mid = BOSS.clone().add(MEET).multiplyScalar(0.5);
    const lt = (t - line.at) / line.dur;
    const wide = mid.clone().add(v(6.5, 1.5, -3.4));
    switch (line.shot) {
      case 'flyby': // from the Champ de Mars, looking up past the tower as the jet roars by
        heistCam.pos.set(EIFFEL.x - 300 + lt * 30, 3.5, EIFFEL.z + 18);
        heistCam.look.lerpVectors(new THREE.Vector3(EIFFEL.x, TOWER_TOP * 0.55, EIFFEL.z), plane.current?.position ?? flyA, 0.35);
        break;
      case 'airport': { // low beside the runway as it touches down
        const pp = plane.current?.position ?? AIRPORT;
        // starts wide as it touches down, then tracks alongside it on the roll-out so the windows and logo read
        const near = ease((lt - 0.35) / 0.4);
        heistCam.pos.set(AIRPORT.x - THREE.MathUtils.lerp(45, 32, near), THREE.MathUtils.lerp(3, 2.4, near), THREE.MathUtils.lerp(AIRPORT.z + 70, pp.z + 6, near));
        heistCam.look.set(pp.x, pp.y + 3, pp.z + 2);
        break;
      }
      case 'convoy': { // three beats: the convoy roars through the gate, a tracking shot on the truck, a crane into the city
        const tp2 = truck.current?.position ?? new THREE.Vector3();
        if (lt < 0.36) { // low on the road inside the gate, the convoy charging at the lens, lights flaring
          const k = ease(lt / 0.36);
          heistCam.pos.set(1.1, 0.55 + k * 0.35, 27 - k * 4); heistCam.look.set(tp2.x, 1.6, tp2.z);
        } else if (lt < 0.7) { // a three-quarter front view from the oncoming lane, sliding back along the truck, wheels turning
          const k = (lt - 0.36) / 0.34;
          heistCam.pos.set(2.9, 1.25, tp2.z + 7.5 - k * 5); heistCam.look.set(tp2.x, 1.3, tp2.z - 0.5 - k * 1.5);
        } else { // rise behind the convoy as it heads down the avenue toward the Arc
          const k = ease((lt - 0.7) / 0.3);
          heistCam.pos.set(0.6, 2.5 + k * 22, tp2.z - 16 - k * 10); heistCam.look.set(tp2.x, 1, tp2.z + 25 + k * 40);
        }
        break;
      }
      case 'establish':
        heistCam.pos.lerpVectors(v(-36, 9, 110), v(-46, 6.5, 117), ease(lt));
        heistCam.look.set(-170, 24, BRIDGE_Z + 2);
        break;
      case 'walk':
        heistCam.pos.set(-73.5, DECK + 1.3, BRIDGE_Z - 3.2);
        heistCam.look.copy(tp).setY(DECK + 1.2);
        break;
      case 'boss': // over the thief's shoulder
        heistCam.pos.copy(MEET).addScaledVector(dir, -0.95 + lt * 0.15).addScaledVector(right, 0.5).setY(DECK + 1.72);
        heistCam.look.copy(BOSS).setY(DECK + 1.58);
        break;
      case 'thief': // over the Boss's shoulder
        heistCam.pos.copy(BOSS).addScaledVector(dir, 0.95 - lt * 0.15).addScaledVector(right, -0.5).setY(DECK + 1.72);
        heistCam.look.copy(MEET).setY(DECK + 1.58);
        break;
      case 'wide': // both of them, the tower glowing beyond
        heistCam.pos.copy(wide).addScaledVector(v(-1, 0, 0.3), lt * 0.8);
        heistCam.look.copy(mid).setY(DECK + 1.3);
        break;
      case 'crane': // lift off over the river toward the quarter
        heistCam.pos.lerpVectors(wide, v(-36, 42, BRIDGE_Z + 18), ease(lt));
        heistCam.look.lerpVectors(mid.clone().setY(DECK + 1.3), v(80, 0, 130), ease(lt));
        break;
    }
    if (t >= PROLOGUE_LENGTH) g.endPrologue();
  });

  return (
    <group ref={root} visible={false}>
      <group position={BOSS_CAR} rotation-y={-Math.PI / 2}><LuxurySaloon /></group>
      <group ref={plane} visible={false}><primitive object={planeModel} /><Titles model={planeModel} /><NavLights span={34} /></group>
      <group ref={truck} visible={false}>
        <group ref={truckBody}><primitive object={truckModel} /></group>
        {/* headlight glows and beams (no real lights: changing the light count would recompile every shader) */}
        {[-0.75, 0.75].map(x => (
          <group key={x} position={[x, 1.0, 3.65]}>
            <mesh><sphereGeometry args={[0.13, 10, 8]} /><meshBasicMaterial color={new THREE.Color(6, 5.6, 4.6)} toneMapped={false} /></mesh>
            {/* the pool the headlight throws on the road ahead */}
            <mesh position={[0, -0.97, 5.5]} rotation-x={-Math.PI / 2} scale={[1, 2.2, 1]}><circleGeometry args={[1.6, 24]} /><meshBasicMaterial color={new THREE.Color(0.55, 0.5, 0.4)} transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} /></mesh>
          </group>
        ))}
        {[-0.85, 0.85].map(x => <mesh key={x} position={[x, 1.0, -3.62]}><sphereGeometry args={[0.1, 8, 6]} /><meshBasicMaterial color={new THREE.Color(4, 0.2, 0.1)} toneMapped={false} /></mesh>)}
      </group>
      {[0, 1].map(i => <group key={i} ref={el => { escorts.current[i] = el; }} visible={false}><CarModel kind="hatch" livery="police" flashing motion={convoy} /></group>)}
      <Airport />
      <group ref={boss} position={BOSS}><Person kind="boss" motion={bossMotion} /></group>
      <group ref={thief} visible={false}><Person kind="thief" motion={thiefMotion} /></group>
    </group>
  );
}

preloadAsset(PLANE_URL);
preloadAsset(TRUCK_URL);
