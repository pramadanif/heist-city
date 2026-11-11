// Street-level cutscene at the vault the player committed to: the decrypted door swings open, the thief
// walks out with the gold, loads it into the getaway car and drives off. Then the bird's-eye reveal takes over.
// Always mounted (hidden) so its shaders compile during the loading screen instead of mid-reveal.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { REVEAL, heistCam } from '../game/reveal';
import { VAULTS } from '../game/world';
import { CITY, SLAB } from '../game/cityGen';
import { sfx } from '../game/sfx';
import { facade } from './Buildings';
import { Person, type Motion } from './Person';
import { CarModel, type CarMotion } from './Vehicles';
import { rearWheels, tyres } from './Tyres';

const BARS = 8;
const DOOR_W = 2.3, DOOR_H = 3.0;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const archShape = (w: number, h: number) => {
  const s = new THREE.Shape(), r = w / 2;
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0);
  return s;
};

/** The vault room seen through the open door: shelves stacked with gold bars, or bare shelves under a red alarm light. */
function vaultRoomTexture(gold: boolean) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 334;
  const g = c.getContext('2d')!;
  const bg = g.createRadialGradient(128, 150, 10, 128, 170, 260);
  bg.addColorStop(0, gold ? '#5a4220' : '#24272d'); bg.addColorStop(1, gold ? '#140d05' : '#060708');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 334);
  // one-point perspective: back wall and the edges running to the doorway
  const bx0 = 64, bx1 = 192, by0 = 96, by1 = 262;
  g.strokeStyle = gold ? 'rgba(255,220,150,.25)' : 'rgba(200,210,230,.15)'; g.lineWidth = 2;
  g.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
  for (const [x, y, X, Y] of [[bx0, by0, 0, 0], [bx1, by0, 256, 0], [bx0, by1, 0, 334], [bx1, by1, 256, 334]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); }
  // ceiling lamp
  const lamp = g.createRadialGradient(128, 70, 0, 128, 70, 120);
  lamp.addColorStop(0, gold ? 'rgba(255,230,170,.7)' : 'rgba(255,70,60,.45)'); lamp.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = lamp; g.fillRect(0, 0, 256, 334);
  const bar = (x: number, y: number, w = 22, h = 9) => {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#fff1b0'); gr.addColorStop(0.5, '#f0c050'); gr.addColorStop(1, '#a8701c');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x + 3, y); g.lineTo(x + w - 3, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
    g.strokeStyle = '#7a4c10'; g.lineWidth = 1; g.stroke();
  };
  // three shelves on the back wall
  for (let k = 0; k < 3; k++) {
    const y = by0 + 40 + k * 48;
    g.fillStyle = gold ? '#3a2c18' : '#2a2d33'; g.fillRect(bx0 + 4, y, bx1 - bx0 - 8, 5);
    if (gold) for (let r = 0; r < 2; r++) for (let x = bx0 + 8 + r * 11; x < bx1 - 30; x += 24) bar(x, y - 9 - r * 9);
  }
  // pyramid stacks on the floor either side
  if (gold) for (const cx of [34, 222]) for (let row = 0; row < 5; row++) for (let i = 0; i <= 4 - row; i++) bar(cx - (4 - row) * 12 + i * 24 - 11, 300 - row * 10);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function HeistCutscene() {
  const root = useRef<THREE.Group>(null);
  const door = useRef<THREE.Group>(null);
  const handle = useRef<THREE.Group>(null);
  const room = useRef<THREE.Mesh>(null);
  const thief = useRef<THREE.Group>(null);
  const bag = useRef<THREE.Group>(null);
  const car = useRef<THREE.Group>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const thiefMotion = useRef<Motion>({ speed: 0 });
  const carMotion = useRef<CarMotion>({ speed: 0, steer: 0 });
  const cop = useRef<THREE.Group>(null);
  const copMotion = useRef<CarMotion>({ speed: 0, steer: 0 });
  const alarm = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Group>(null);
  const fired = useRef(new Set<string>());
  const tmp = useMemo(() => new THREE.Object3D(), []);

  const rooms = useMemo(() => ({ gold: vaultRoomTexture(true), empty: vaultRoomTexture(false) }), []);
  const roomMat = useMemo(() => new THREE.MeshBasicMaterial({ map: rooms.gold, color: new THREE.Color(1.5, 1.35, 1.1), toneMapped: false }), [rooms]);
  const roomGeo = useMemo(() => {
    const geo = new THREE.ShapeGeometry(archShape(DOOR_W, DOOR_H), 24);
    // ShapeGeometry UVs are in shape units; stretch them to 0..1 so the room texture fills the arch
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + DOOR_W / 2) / DOOR_W, p.getY(i) / DOOR_H);
    return geo;
  }, []);
  const doorGeo = useMemo(() => new THREE.ExtrudeGeometry(archShape(DOOR_W - 0.04, DOOR_H - 0.03), { depth: 0.22, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 20 }).translate(DOOR_W / 2, 0, 0), []);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#9da2aa', metalness: 0.85, roughness: 0.32 }), []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a2d33', metalness: 0.7, roughness: 0.4 }), []);
  const fabric = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2c2a27', roughness: 0.92, metalness: 0 }), []);
  const alarmMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.15), toneMapped: false }), []);
  const beamMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), []);
  const goldMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffcf5a', metalness: 0.9, roughness: 0.22, emissive: '#ff9d2e', emissiveIntensity: 0.5 }), []);

  /** Where things stand for the target vault: u runs along the facade, `out` away from it, both in metres. */
  const place = useMemo(() => (target: number) => {
    const v = VAULTS[target];
    const f = facade(CITY.find(b => b.vault === target)!, v.front);
    const at = (u: number, out: number, y = 0) => new THREE.Vector3().copy(f.o).addScaledVector(f.t, u).addScaledVector(f.n, out).setY(y);
    return { f, at, carYaw: Math.atan2(f.t.x, f.t.z) };
  }, []);

  useFrame(() => {
    const g = useGame.getState(), rev = g.revealed;
    const T = rt.revealT;
    const on = !!rev && g.phase === 'reveal' && T >= 0 && T < REVEAL.heist + 0.2;
    if (root.current) root.current.visible = on;
    if (!on || !rev) { fired.current.clear(); return; }
    const once = (k: string, fn: () => void) => { if (!fired.current.has(k)) { fired.current.add(k); fn(); } };
    const { f, at, carYaw } = place(rev.target);
    const gold = rev.target === rev.gold;
    roomMat.map = gold ? rooms.gold : rooms.empty;

    // the vault door: handle spins, then the slab swings outward on its hinge
    if (room.current) { room.current.position.copy(at(0, 0.13, SLAB)); /* just proud of the ground-floor base course */ room.current.rotation.y = f.rot; }
    if (door.current) {
      door.current.position.copy(at(-DOOR_W / 2, 0.15, SLAB));
      door.current.rotation.y = f.rot - 1.85 * ease((T - 1.35) / 1.0);
    }
    if (handle.current) handle.current.rotation.z = -ease((T - 0.5) / 0.8) * Math.PI * 2;
    once('decrypt', () => sfx.decrypt());
    // the moment the door gives, the alarm goes: a red beacon over the door and a bell
    if (alarm.current) { alarm.current.visible = T > 1.35; alarm.current.position.copy(at(0, 0.35, SLAB + DOOR_H + 0.55)); }
    if (beam.current) beam.current.rotation.y = T * 7;
    if (T > 1.5) once('alarm', () => sfx.alarm());
    if (T > 0.5) once('handle', () => sfx.vault());
    if (T > 1.35) once('open', () => sfx.lock());

    // the thief steps out of the vault and walks to the car
    const keys: [number, number, number][] = [[2.2, 0, -0.5], [3.3, 0.3, 1.2], [4.2, 1.1, 2.25]];
    let u = keys[0][1], o = keys[0][2], sp = 0, yaw = carYaw;
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, u0, o0] = keys[i], [t1, u1, o1] = keys[i + 1];
      if (T >= t0 && T < t1) {
        const k = (T - t0) / (t1 - t0); u = u0 + (u1 - u0) * k; o = o0 + (o1 - o0) * k;
        sp = Math.hypot(u1 - u0, o1 - o0) / (t1 - t0);
        const d = new THREE.Vector3().addScaledVector(f.t, u1 - u0).addScaledVector(f.n, o1 - o0);
        yaw = Math.atan2(d.x, d.z);
      }
      if (T >= t1) { u = u1; o = o1; yaw = carYaw + Math.PI; }
    }
    thiefMotion.current.speed = sp;
    const thiefPos = at(u, o, SLAB);
    if (thief.current) {
      thief.current.visible = T > 2.2 && T < 5.1;
      thief.current.position.copy(thiefPos);
      thief.current.rotation.y = yaw;
    }
    if (bag.current) bag.current.visible = gold && T < 4.1 + BARS * 0.11;
    if (T > 5.1) once('in', () => sfx.door());

    // gold bars arc from the bag into the boot, one after another
    const carC = at(-0.2, 3.5, 0);
    const boot = carC.clone().addScaledVector(f.t, -1.9).setY(0.95);
    const from = thiefPos.clone().setY(SLAB + 1.0);
    let n = 0;
    if (gold && bars.current) {
      for (let i = 0; i < BARS; i++) {
        const k = (T - (4.1 + i * 0.11)) / 0.5;
        if (k <= 0 || k >= 1) { if (k >= 1 && i % 2 === 0) once('bar' + i, () => sfx.gold()); continue; } // every other bar: eight overlapping clinks turned to noise
        tmp.position.lerpVectors(from, boot, k); tmp.position.y += Math.sin(k * Math.PI) * 1.3;
        tmp.rotation.set(k * 7 + i, k * 5, 0); tmp.scale.setScalar(1);
        tmp.updateMatrix(); bars.current.setMatrixAt(n++, tmp.matrix);
      }
      bars.current.count = n; bars.current.instanceMatrix.needsUpdate = true;
    }

    // getaway: a burnout on the spot, rear tyres smoking, then the car launches and fishtails away
    const spin = T > 5.4, go = Math.max(0, T - 6.2);
    if (T > 5.4) once('engine', () => sfx.engine());
    carMotion.current.speed = spin ? 18 + go * 6 : 0;
    carMotion.current.roll = spin && !go ? Math.sin(T * 40) * 0.012 : 0;
    carMotion.current.pitch = go ? Math.max(0, 0.05 - go * 0.06) : 0;
    const tail = go ? Math.sin(go * 9) * 0.2 * Math.exp(-go * 1.6) : 0;
    if (car.current) {
      car.current.position.copy(carC).addScaledVector(f.t, (spin ? 0.15 * Math.min(1, T - 5.4) : 0) + 4.5 * go * go);
      car.current.rotation.y = carYaw + tail;
      if (spin && go < 1.2) rearWheels(car.current.position.x, car.current.position.z, carYaw + tail).forEach((w, i) => tyres.slide(`heist${i}`, w.x, 0, w.z, 0.75));
      else for (const i of [0, 1]) tyres.lift(`heist${i}`);
    }
    // a cruiser screams past the camera after the getaway car
    const cu = -30 + Math.max(0, T - 6.5) * 34;
    // (in the next lane over, clear of the getaway car)
    if (cop.current) { cop.current.visible = T > 6.5; cop.current.position.copy(at(cu, 6.2, 0)); cop.current.rotation.y = carYaw; }
    copMotion.current.speed = 34;

    // three shots with hard cuts: the door, the walk out, the getaway
    if (T < 2.3) {
      const k = ease(T / 2.3);
      heistCam.pos.lerpVectors(at(0.9, 5.2, 1.75), at(0.6, 3.4, 1.6), k);
      heistCam.look.copy(at(0, 0, 1.55));
    } else if (T < 5.2) {
      heistCam.pos.copy(at(3.4, 4.4, 1.3));
      heistCam.look.copy(thiefPos).setY(1.1).lerp(at(0, 1.8, 1.1), 0.3);
    } else {
      heistCam.pos.copy(at(-6.5, 7.6, 2.4));
      heistCam.look.copy(car.current?.position ?? carC).setY(0.8);
      const sh = T > 5.4 && T < 7 ? 0.035 : 0; // the burnout shakes the street
      heistCam.pos.x += Math.sin(T * 41) * sh; heistCam.pos.y += Math.sin(T * 53 + 1) * sh;
    }
    if (T >= REVEAL.heist) once('top', () => g.set({ camMode: 'chase' }));
  });

  return (
    <group ref={root} visible={false}>
      <mesh ref={room} geometry={roomGeo} material={roomMat} />
      <group ref={door}>
        <mesh geometry={doorGeo} material={steel} castShadow />
        {/* the big locking wheel on the door's face */}
        <group ref={handle} position={[DOOR_W / 2, 1.45, 0.3]}>
          <mesh material={steel}><torusGeometry args={[0.42, 0.045, 10, 36]} /></mesh>
          {[0, 1, 2].map(i => <mesh key={i} material={steel} rotation-z={(i * Math.PI) / 3}><boxGeometry args={[0.84, 0.05, 0.05]} /></mesh>)}
          <mesh material={dark} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.1, 0.1, 0.1, 16]} /></mesh>
        </group>
        {[0.45, 2.3].map(y => <mesh key={y} material={dark} position={[0.08, y, 0.12]}><boxGeometry args={[0.16, 0.34, 0.3]} /></mesh>)}
      </group>
      <group ref={thief} visible={false}>
        <Person kind="thief" motion={thiefMotion} />
        {/* duffel bag full of bars */}
        <group ref={bag} position={[0.3, 0.95, 0.12]}>
          <mesh rotation-z={Math.PI / 2} scale={[1, 1, 0.8]} material={fabric}><capsuleGeometry args={[0.16, 0.4, 6, 12]} /></mesh>
          <mesh position={[0, 0.2, 0]} material={fabric}><torusGeometry args={[0.16, 0.022, 6, 16, Math.PI]} /></mesh>
          {[-0.12, 0, 0.12].map(x => <mesh key={x} material={goldMat} position={[x, 0.17, 0]} rotation-y={x * 3}><boxGeometry args={[0.1, 0.05, 0.2]} /></mesh>)}
        </group>
      </group>
      <instancedMesh ref={bars} args={[undefined, undefined, BARS]} material={goldMat} frustumCulled={false}>
        <boxGeometry args={[0.28, 0.09, 0.13]} />
      </instancedMesh>
      <group ref={car}><CarModel kind="sedan" paint="#14161b" motion={carMotion} lamps /></group>
      <group ref={cop} visible={false}><CarModel kind="hatch" livery="police" flashing motion={copMotion} /></group>
      {/* the alarm beacon over the vault door: a red dome with a turning beam */}
      <group ref={alarm} visible={false}>
        <mesh material={alarmMat}><sphereGeometry args={[0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        <mesh material={dark} position-y={-0.04}><cylinderGeometry args={[0.2, 0.2, 0.08, 14]} /></mesh>
        <group ref={beam} position-y={0.08}>
          {[0, Math.PI].map(r => <mesh key={r} material={beamMat} rotation={[0, r, Math.PI / 2]} position={[r ? -1.6 : 1.6, 0, 0]}><coneGeometry args={[0.7, 3.2, 16, 1, true]} /></mesh>)}
        </group>
      </group>
    </group>
  );
}
