// Third-person controller (walk + drive) and the camera rig.
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { axis, bindKeyboard, input } from '../game/input';
import { rt } from '../game/runtime';
import { useGame } from '../game/store';
import { collide, playerCarBox, SOLIDS } from '../game/physics';
import { camShake, doAction, near } from '../game/actions';
import { ARC, INFORMANTS, VAULTS, W, cellCenter } from '../game/world';
import { sfx } from '../game/sfx';
import { Person, type Motion } from './Person';
import { CarModel, type CarMotion } from './Vehicles';
import { trafficBoxes } from './Npcs';

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const angleDamp = (a: number, b: number, k: number, dt: number) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
};
const bank = cellCenter(VAULTS[0].r, VAULTS[0].c);

export function Player() {
  const charRef = useRef<THREE.Group>(null);
  const carRef = useRef<THREE.Group>(null);
  const carBody = useRef<THREE.Group>(null);
  const susp = useRef({ roll: 0, pitch: 0, lastV: 0, bob: 0 });
  const charMotion = useRef<Motion>({ speed: 0 });
  const carMotion = useRef<CarMotion>({ speed: 0, steer: 0 });
  const { camera, gl, size, scene } = useThree();
  const camPos = useRef(new THREE.Vector3(-20, 8, bank.z + 50));
  const camLook = useRef(new THREE.Vector3(0, 3, bank.z));
  const switchCam = useRef({ t: 0, from: new THREE.Vector3(), look: new THREE.Vector3() });

  useEffect(() => bindKeyboard(doAction), []);

  // drag to orbit, wheel to zoom
  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
    const move = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      rt.camYaw -= (e.clientX - drag.x) * 0.006;
      rt.camPitch = Math.max(0.04, Math.min(0.95, rt.camPitch + (e.clientY - drag.y) * 0.004));
      drag.x = e.clientX; drag.y = e.clientY; rt.lastDrag = performance.now() / 1000;
    };
    const up = () => { drag = null; };
    const wheel = (e: WheelEvent) => { rt.camDist = Math.max(3.5, Math.min(14, rt.camDist + e.deltaY * 0.006)); };
    el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
    el.addEventListener('wheel', wheel, { passive: true });
    return () => { el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); el.removeEventListener('wheel', wheel); };
  }, [gl]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = useGame.getState();
    const active = g.phase === 'explore' && !g.planOpen && !g.dialog && g.camMode === 'follow';
    const { x: ax, y: ay } = active ? axis() : { x: 0, y: 0 };

    if (rt.mode === 'walk') {
      const yaw = rt.camYaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
      let dx = fx * ay - fz * ax, dz = fz * ay + fx * ax;
      const len = Math.hypot(dx, dz);
      const target = len > 0.1 ? (input.held.has('sprint') ? 5.8 : 3.2) * Math.min(1, len) : 0;
      rt.pSpeed = damp(rt.pSpeed, target, 10, dt);
      if (len > 0.1) { dx /= len; dz /= len; rt.ph = angleDamp(rt.ph, Math.atan2(dx, dz), 12, dt); }
      const mx = Math.sin(rt.ph) * rt.pSpeed * dt, mz = Math.cos(rt.ph) * rt.pSpeed * dt;
      const res = collide(rt.px + mx, rt.pz + mz, 0.38, [playerCarBox(rt.cx, rt.cz, rt.ch), ...trafficBoxes]);
      rt.px = res.x; rt.pz = res.z;
      rt.cv = damp(rt.cv, 0, 3, dt);
    } else {
      const throttle = ay;
      if (throttle > 0) rt.cv += (rt.cv < 0 ? 30 : 13) * throttle * dt;
      else if (throttle < 0) rt.cv += (rt.cv > 0 ? -30 : -9) * -throttle * dt;
      else rt.cv = damp(rt.cv, 0, 0.7, dt);
      if (input.held.has('brake')) rt.cv = damp(rt.cv, 0, 3.5, dt);
      rt.cv = Math.max(-9, Math.min(34, rt.cv));
      rt.steer = damp(rt.steer, -ax, 8, dt);
      rt.ch += rt.steer * dt * 1.75 * Math.max(-1, Math.min(1, rt.cv / 8));
      const res = collide(rt.cx + Math.sin(rt.ch) * rt.cv * dt, rt.cz + Math.cos(rt.ch) * rt.cv * dt, 2.1, trafficBoxes);
      if (res.hit && Math.abs(rt.cv) > 7) { sfx.bump(); camShake.v = Math.min(1, camShake.v + Math.abs(rt.cv) / 30); rt.cv *= -0.25; }
      else if (res.hit) rt.cv *= 0.6;
      rt.cx = res.x; rt.cz = res.z;
      rt.px = rt.cx; rt.pz = rt.cz; rt.pSpeed = 0;
    }
    charMotion.current.speed = rt.pSpeed;
    carMotion.current.speed = rt.cv; carMotion.current.steer = rt.steer;

    if (charRef.current) {
      charRef.current.visible = rt.mode === 'walk';
      charRef.current.position.set(rt.px, 0.28, rt.pz);
      charRef.current.rotation.y = rt.ph;
    }
    if (carRef.current) { carRef.current.position.set(rt.cx, 0, rt.cz); carRef.current.rotation.y = rt.ch; }
    // suspension feel: body rolls into turns, squats on throttle, dives on braking
    const sp = susp.current;
    const accel = (rt.cv - sp.lastV) / Math.max(dt, 1e-3); sp.lastV = rt.cv;
    sp.roll = damp(sp.roll, rt.steer * Math.min(1, Math.abs(rt.cv) / 18) * 0.055 * Math.sign(rt.cv || 1), 6, dt);
    sp.pitch = damp(sp.pitch, Math.max(-0.045, Math.min(0.045, -accel * 0.0035)), 5, dt);
    sp.bob += dt * Math.abs(rt.cv) * 0.9;
    if (carBody.current) {
      carBody.current.rotation.z = sp.roll;
      carBody.current.rotation.x = sp.pitch;
      carBody.current.position.y = Math.sin(sp.bob) * 0.008 * Math.min(1, Math.abs(rt.cv) / 10);
    }
    // speed sells itself with a slight FOV kick
    const pc = camera as THREE.PerspectiveCamera;
    const fov = damp(pc.fov, 55 + (rt.mode === 'drive' ? Math.min(14, Math.abs(rt.cv) * 0.42) : 0), 3, dt);
    if (Math.abs(fov - pc.fov) > 0.01) { pc.fov = fov; pc.updateProjectionMatrix(); }

    // proximity prompts
    if (g.phase === 'explore') {
      near.car = rt.mode === 'walk' && Math.hypot(rt.px - rt.cx, rt.pz - rt.cz) < 3.6;
      near.npc = null;
      if (rt.mode === 'walk') for (const i of INFORMANTS) if (Math.hypot(i.x - rt.px, i.z - rt.pz) < 3.4) near.npc = i.id;
      const inf = INFORMANTS.find(i => i.id === near.npc);
      const prompt = inf ? `E|Talk to ${inf.name}, ${inf.role.toLowerCase()}`
        : near.car ? 'F|Get in the car'
        : rt.mode === 'drive' && Math.abs(rt.cv) < 4 ? 'F|Get out' : null;
      if (prompt !== g.prompt) g.set({ prompt });
      rt.timeLeft = Math.max(0, rt.timeLeft - dt);
    } else if (g.prompt) g.set({ prompt: null });

    // camera
    let tp: THREE.Vector3, tl: THREE.Vector3, k = 9;
    if (g.camMode === 'orbit') {
      const t = clock.elapsedTime * 0.08;
      // slow orbit around the Arc; the Eiffel Tower swings through the background
      tp = new THREE.Vector3(ARC.x + Math.cos(t * 0.6 + 2.4) * 34, 2.6 + Math.sin(t) * 0.8, ARC.z + Math.sin(t * 0.6 + 2.4) * 34);
      tl = new THREE.Vector3(ARC.x, 13, ARC.z);
      k = 2;
    } else if (g.camMode === 'top') {
      const portrait = size.width < size.height;
      tp = new THREE.Vector3(W / 2 - 10, portrait ? 470 : 300, W / 2 + (portrait ? 120 : 150));
      tl = new THREE.Vector3(W / 2 - 10, 0, W / 2 + 6);
      k = 1.8;
    } else { // follow (also the end point of the switch shot)
      const drive = rt.mode === 'drive';
      const fx = drive ? rt.cx : rt.px, fz = drive ? rt.cz : rt.pz;
      if (drive && performance.now() / 1000 - rt.lastDrag > 1.4) rt.camYaw = angleDamp(rt.camYaw, rt.ch, 2.6, dt);
      const dist = drive ? rt.camDist + 3.6 + Math.abs(rt.cv) * 0.06 : rt.camDist;
      const pitch = drive ? Math.max(0.12, rt.camPitch - 0.06) : rt.camPitch;
      const fwd = new THREE.Vector3(Math.sin(rt.camYaw), 0, Math.cos(rt.camYaw));
      tl = new THREE.Vector3(fx, drive ? 1.4 : 1.55, fz).addScaledVector(fwd, drive ? 3 : 1.4);
      tp = new THREE.Vector3(fx, (drive ? 1.2 : 1.45) + Math.sin(pitch) * dist, fz).addScaledVector(fwd, -Math.cos(pitch) * dist);
      // pull the camera in front of walls
      const from = new THREE.Vector3(fx, tp.y, fz);
      for (let s = 0.15; s <= 1.0001; s += 0.085) {
        const p = from.clone().lerp(tp, s);
        if (SOLIDS.some(([x0, x1, z0, z1]) => p.x > x0 - 0.4 && p.x < x1 + 0.4 && p.z > z0 - 0.4 && p.z < z1 + 0.4)) { tp.copy(from.lerp(tp, Math.max(0.12, s - 0.1))); break; }
      }
      k = 10;
    }
    if (g.camMode === 'switch') {
      // GTA-style character switch: lift into the sky, glide over the city, then drop in three beats
      const sw = switchCam.current;
      if (sw.t === 0) { sw.from.copy(camPos.current); sw.look.copy(camLook.current); }
      sw.t += dt;
      const T = sw.t, high = 260, mid = 95, low = 28;
      const e = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
      const ePow = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : 1 - Math.pow(1 - x, 4));
      const over = (h: number) => new THREE.Vector3(tl.x, h, tl.z + h * 0.02);
      let p: THREE.Vector3, l: THREE.Vector3;
      if (T < 1.0) { // rise from wherever the camera was
        const a = e(T / 1.0);
        p = sw.from.clone().lerp(new THREE.Vector3(sw.from.x, high, sw.from.z + 6), a);
        l = sw.look.clone().lerp(new THREE.Vector3(sw.from.x, 0, sw.from.z), a);
      } else if (T < 1.9) { // glide high above the city to the target
        const a = e((T - 1.0) / 0.9);
        p = new THREE.Vector3(sw.from.x, high, sw.from.z + 6).lerp(over(high), a);
        l = new THREE.Vector3(sw.from.x, 0, sw.from.z).lerp(new THREE.Vector3(tl.x, 0, tl.z), a);
      } else if (T < 2.45) { p = over(high).lerp(over(mid), ePow((T - 1.9) / 0.4)); l = new THREE.Vector3(tl.x, 0, tl.z); }
      else if (T < 3.0) { p = over(mid).lerp(over(low), ePow((T - 2.45) / 0.4)); l = new THREE.Vector3(tl.x, 0, tl.z); }
      else { // swoop down behind the character
        const a = ePow((T - 3.0) / 0.75);
        p = over(low).lerp(tp, a);
        l = new THREE.Vector3(tl.x, 0, tl.z).lerp(tl, a);
      }
      for (const beat of [0.05, 1.9, 2.45, 3.0]) if (T - dt < beat && T >= beat) sfx.whoosh();
      camPos.current.copy(p); camLook.current.copy(l);
      if (T >= 3.75) { sw.t = 0; g.set({ camMode: 'follow' }); }
    } else {
      camPos.current.x = damp(camPos.current.x, tp.x, k, dt);
      camPos.current.y = damp(camPos.current.y, tp.y, k, dt);
      camPos.current.z = damp(camPos.current.z, tp.z, k, dt);
      camLook.current.lerp(tl, 1 - Math.exp(-k * dt));
    }
    camera.position.copy(camPos.current);
    if (camShake.v > 0) {
      camera.position.x += (Math.random() - 0.5) * camShake.v * 0.9;
      camera.position.y += (Math.random() - 0.5) * camShake.v * 0.6;
      camShake.v = Math.max(0, camShake.v - dt * 1.6);
    }
    camera.lookAt(camLook.current);
    // thin the haze when the camera lifts for the bird's-eye reveal
    const fog = scene.fog as THREE.Fog | null;
    if (fog) { const top = g.camMode === 'top' || g.camMode === 'switch'; fog.near = damp(fog.near, top ? 900 : 320, 2, dt); fog.far = damp(fog.far, top ? 2600 : 2000, 2, dt); }
  });

  return (
    <>
      <group ref={charRef}><Person kind="thief" motion={charMotion} /></group>
      <group ref={carRef}><group ref={carBody}><CarModel kind="coupe" paint="#14161b" motion={carMotion} /></group></group>
    </>
  );
}
