// Third-person controller (walk + drive) and the camera rig.
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { axis, bindKeyboard, input } from '../game/input';
import { rt } from '../game/runtime';
import { useGame } from '../game/store';
import { collide, playerCarBox, SOLIDS } from '../game/physics';
import { camShake, doAction, near } from '../game/actions';
import { INFORMANTS, TITLE_HERO, VAULTS, W, cellCenter, groundHeight, roadHeight } from '../game/world';
import { sfx } from '../game/sfx';
import { ambience } from '../game/ambience';
import { heistCam } from '../game/reveal';
import { vaultDoor } from '../game/objective';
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
  const headlight = useRef<THREE.SpotLight>(null);
  const beamTarget = useRef(new THREE.Object3D());
  const susp = useRef({ roll: 0, pitch: 0, lastV: 0, bob: 0, accel: 0 });
  const signal = useRef({ side: 1 as -1 | 1, hold: 0 });
  // scanning: phone out while the encrypted ping runs, then a look around while the answer sinks in
  const scan = useRef<{ action?: Motion['action']; until: number }>({ until: 0 });
  useEffect(() => {
    const start = () => { scan.current = { action: 'Phone', until: Infinity }; };
    // keep the phone up a moment after the answer arrives, then look around
    const result = () => { const t = performance.now(); scan.current = { action: 'Phone', until: t + 900 }; setTimeout(() => { if (scan.current.until === t + 900) scan.current = { action: 'LookAround', until: performance.now() + 2800 }; }, 900); };
    const reset = () => { scan.current = { until: 0 }; };
    addEventListener('heist:ping-start', start); addEventListener('heist:ping-result', result); addEventListener('heist:reset', reset);
    return () => { removeEventListener('heist:ping-start', start); removeEventListener('heist:ping-result', result); removeEventListener('heist:reset', reset); };
  }, []);
  const charMotion = useRef<Motion>({ speed: 0 });
  const carMotion = useRef<CarMotion>({ speed: 0, steer: 0 });
  const { camera, gl, size, scene } = useThree();
  const camPos = useRef(new THREE.Vector3(-20, 8, bank.z + 50));
  const camLook = useRef(new THREE.Vector3(0, 3, bank.z));
  const switchCam = useRef({ t: 0, from: new THREE.Vector3(), look: new THREE.Vector3() });

  useEffect(() => bindKeyboard(doAction), []);

  // Free look: click the scene to lock the cursor and steer the camera with the mouse (Esc releases it).
  // Touch and locked-out browsers fall back to dragging.
  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number; id: number } | null = null;
    const look = (dx: number, dy: number) => {
      rt.camYaw -= dx * 0.0032;
      rt.camPitch = Math.max(0.04, Math.min(0.95, rt.camPitch + dy * 0.0024));
      rt.lastDrag = performance.now() / 1000;
    };
    const canLook = () => { const g = useGame.getState(); return g.phase === 'explore' && g.camMode === 'follow' && !g.planOpen && !g.mapOpen && !g.dialog && g.lockOpen === null && !g.casebookOpen && !g.howOpen; };
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        if (e.button === 0 && canLook() && document.pointerLockElement !== el) el.requestPointerLock?.();
        return;
      }
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (document.pointerLockElement === el) { if (canLook()) look(e.movementX, e.movementY); return; }
      if (!drag || drag.id !== e.pointerId) return;
      look((e.clientX - drag.x) * 1.9, (e.clientY - drag.y) * 1.7);
      drag.x = e.clientX; drag.y = e.clientY;
    };
    const up = () => { drag = null; };
    // release the cursor whenever a menu opens
    const unsub = useGame.subscribe(s => { if (!(s.phase === 'explore' && s.camMode === 'follow' && !s.planOpen && !s.mapOpen && !s.dialog && s.lockOpen === null && !s.casebookOpen && !s.howOpen) && document.pointerLockElement === el) document.exitPointerLock(); });
    const wheel = (e: WheelEvent) => { rt.camDist = Math.max(3.5, Math.min(14, rt.camDist + e.deltaY * 0.006)); };
    el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
    el.addEventListener('wheel', wheel, { passive: true });
    return () => { unsub(); el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); el.removeEventListener('wheel', wheel); };
  }, [gl]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = useGame.getState();
    const active = g.phase === 'explore' && !g.planOpen && !g.mapOpen && !g.dialog && g.lockOpen === null && !g.casebookOpen && !g.howOpen && g.camMode === 'follow';
    const { x: ax, y: ay } = active ? axis() : { x: 0, y: 0 };

    if (rt.mode === 'walk') {
      const yaw = rt.camYaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
      let dx = fx * ay - fz * ax, dz = fz * ay + fx * ax;
      const len = Math.hypot(dx, dz);
      const target = len > 0.1 ? (input.held.has('sprint') ? 4.4 : 2.9) * Math.min(1, len) : 0;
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
      // the car's footprint as two circles (bonnet and boot) instead of one big circle, so it only
      // stops when the body actually touches something
      const sx = Math.sin(rt.ch), sz = Math.cos(rt.ch);
      let nx = rt.cx + sx * rt.cv * dt, nz = rt.cz + sz * rt.cv * dt, hit = false;
      for (const o of [1.3, -1.3]) {
        const px = nx + sx * o, pz = nz + sz * o;
        const r = collide(px, pz, 0.95, trafficBoxes);
        if (r.hit) { nx += r.x - px; nz += r.z - pz; hit = true; }
      }
      if (hit && Math.abs(rt.cv) > 7) { sfx.bump(); camShake.v = Math.min(1, camShake.v + Math.abs(rt.cv) / 30); rt.cv *= -0.25; }
      else if (hit) rt.cv *= 0.6;
      rt.cx = nx; rt.cz = nz;
      // lamps: brake when slowing against the motion, white when reversing, indicators while turning
      const cm = carMotion.current;
      cm.brake = input.held.has('brake') || (throttle < 0 && rt.cv > 0.5) || (throttle > 0 && rt.cv < -0.5);
      cm.reverse = rt.cv < -0.3;
      if (Math.abs(rt.steer) > 0.35 && Math.abs(rt.cv) > 0.5) { signal.current.side = rt.steer > 0 ? 1 : -1; signal.current.hold = 0.8; }
      else signal.current.hold = Math.max(0, signal.current.hold - dt);
      cm.signal = signal.current.hold > 0 ? signal.current.side : 0;
      rt.px = rt.cx; rt.pz = rt.cz; rt.pSpeed = 0;
    }
    charMotion.current.speed = rt.pSpeed;
    charMotion.current.action = rt.mode === 'walk' && performance.now() < scan.current.until ? scan.current.action : undefined;
    carMotion.current.speed = rt.cv; carMotion.current.steer = rt.steer;

    if (charRef.current) {
      charRef.current.visible = g.phase !== 'start' && rt.mode === 'walk' && g.camMode !== 'phone' && g.camMode !== 'heist' && g.camMode !== 'chase' && g.camMode !== 'prologue';
      // feet on whatever is underfoot, easing over kerbs instead of popping
      const gy = groundHeight(rt.px, rt.pz), y0 = charRef.current.position.y;
      charRef.current.position.set(rt.px, Math.abs(gy - y0) > 1 ? gy : y0 + (gy - y0) * Math.min(1, dt * 14), rt.pz);
      charRef.current.rotation.y = rt.ph;
    }
    if (carRef.current) { carRef.current.position.set(rt.cx, roadHeight(rt.cx, rt.cz), rt.cz); carRef.current.rotation.y = rt.ch; carRef.current.visible = g.phase !== 'start' && g.camMode !== 'heist' && g.camMode !== 'chase'; } // the title screen has its own thief and car on this very spot // the cutscene has its own thief and car
    // suspension feel: body rolls into turns, squats on throttle, dives on braking
    const sp = susp.current;
    // acceleration smoothed over ~0.25 s: per-frame differences are noisy and made the body judder on its wheels
    const rawAccel = (rt.cv - sp.lastV) / Math.max(dt, 1e-3); sp.lastV = rt.cv;
    sp.accel = damp(sp.accel, rawAccel, 4, dt); const accel = sp.accel;
    sp.roll = damp(sp.roll, rt.steer * Math.min(1, Math.abs(rt.cv) / 18) * 0.03 * Math.sign(rt.cv || 1), 5, dt);
    sp.pitch = damp(sp.pitch, Math.max(-0.018, Math.min(0.018, -accel * 0.0016)), 4, dt);
    sp.bob += dt * Math.abs(rt.cv) * 0.9;
    // applied by CarModel to the body only, so the wheels stay on the road
    carMotion.current.roll = sp.roll; carMotion.current.pitch = sp.pitch;
    carMotion.current.bob = 0;
    if (rt.mode === 'walk') { carMotion.current.brake = false; carMotion.current.reverse = false; carMotion.current.signal = 0; }
    if (headlight.current) headlight.current.intensity = (rt.mode === 'drive' ? 90 : 25) * ambience.dusk;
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
      // on foot at a target's door: its safe can be tried
      near.vault = null;
      if (rt.mode === 'walk') VAULTS.forEach((v, i) => { const d = vaultDoor(v); if (Math.hypot(d.x - rt.px, d.z - rt.pz) < 4.5 && !g.lockedOut.includes(i)) near.vault = i; });
      const lockV = near.vault !== null ? VAULTS[near.vault] : null;
      // standing at a target's door: offer the scan right there
      const fp = rt.mode === 'drive' ? { x: rt.cx, z: rt.cz } : { x: rt.px, z: rt.pz };
      const atTarget = g.pings.length < 3 ? VAULTS.find(v => { const d = vaultDoor(v); return Math.hypot(d.x - fp.x, d.z - fp.z) < 7 && !g.pings.some(p => p.r === v.r && p.c === v.c); }) : undefined;
      const prompt = inf ? `E|Talk to ${inf.name}, ${inf.role.toLowerCase()}`
        : lockV ? (g.cracked.includes(near.vault!) ? `E|${lockV.name}: safe open` : `E|Open the safe at ${lockV.name}`)
        : atTarget ? `Q|Scan ${atTarget.name}`
        : near.car ? 'F|Get in the car'
        : rt.mode === 'drive' && Math.abs(rt.cv) < 4 ? 'F|Get out' : null;
      if (prompt !== g.prompt) g.set({ prompt });
      if (!g.tutorial && !g.phoneOpen && !g.mapOpen && !g.planOpen && !g.casebookOpen && !g.timeUp && !g.howOpen && g.camMode === 'follow' && rt.chainBusy === 0) rt.timeLeft = Math.max(0, rt.timeLeft - dt);
    } else if (g.prompt) g.set({ prompt: null });

    // camera
    let tp: THREE.Vector3, tl: THREE.Vector3, k = 9;
    if (g.camMode === 'orbit') {
      const t = clock.elapsedTime * 0.08;
      // slow orbit around the Arc; the Eiffel Tower swings through the background
      // character portrait: the thief on the right third, the Arc rising behind him; a gentle handheld drift
      const H = TITLE_HERO, rx = -H.dz, rz = H.dx; // camera right vector when looking back toward the Arc
      tp = new THREE.Vector3(H.x + H.dx * 5.2 + rx * 0.4 + Math.sin(t * 1.3) * 0.08, 1.35 + Math.sin(t) * 0.04, H.z + H.dz * 5.2 + rz * 0.4);
      tl = new THREE.Vector3(H.x + rx * 1.9, 1.5, H.z + rz * 1.9);
      k = 2;
    } else if (g.camMode === 'top') {
      const portrait = size.width < size.height;
      tp = new THREE.Vector3(W / 2 - 10, portrait ? 470 : 300, W / 2 + (portrait ? 120 : 150));
      tl = new THREE.Vector3(W / 2 - 10, 0, W / 2 + 6);
      k = 1.8;
    } else if (g.camMode === 'phone') {
      // first person at eye height, head tilted down toward the phone in his hands
      const fx = Math.sin(rt.ph), fz = Math.cos(rt.ph);
      tp = new THREE.Vector3(rt.px + fx * 0.12, 1.66, rt.pz + fz * 0.12);
      tl = new THREE.Vector3(rt.px + fx * 1.4, 1.05, rt.pz + fz * 1.4);
      rt.camYaw = rt.ph; // when the phone closes the third-person camera starts right behind him
      k = 7;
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
      if (T >= 3.75) { sw.t = 0; g.set({ camMode: 'phone', phoneOpen: true }); } // land in first person, phone in hand
    } else if (g.camMode === 'heist' || g.camMode === 'chase' || g.camMode === 'prologue') {
      // the cutscene frames its own shots (with hard cuts), so follow it exactly
      camPos.current.copy(heistCam.pos); camLook.current.copy(heistCam.look);
    } else {
      // overhead: once nearly there, lock the camera so the city does not shimmer from sub-pixel drift
      if (g.camMode === 'top' && camPos.current.distanceTo(tp) < 0.05) { camPos.current.copy(tp); camLook.current.copy(tl); }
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
    // depth precision: high up, a 0.1 m near plane leaves too few depth steps for surfaces a few mm apart
    // (road, pavement, markings) and they flicker; raise it with height, which costs nothing up there
    const cine = g.camMode === 'prologue' || g.camMode === 'heist' || g.camMode === 'chase';
    // cutscene cameras never come closer than ~0.5 m to anything, so they can afford a deeper near plane too
    const pc2 = camera as THREE.PerspectiveCamera, nearPlane = THREE.MathUtils.clamp(camera.position.y * 0.02, cine ? 0.35 : 0.1, 6);
    if (Math.abs(pc2.near - nearPlane) > 0.02) { pc2.near = nearPlane; pc2.updateProjectionMatrix(); }
    // thin the haze when the camera lifts for the bird's-eye reveal
    const fog = scene.fog as THREE.Fog | null;
    if (fog) { const top = g.camMode === 'top' || g.camMode === 'switch'; fog.near = damp(fog.near, top ? 400 : 320, 2, dt); fog.far = damp(fog.far, top ? 780 : 2000, 2, dt); }
  });

  return (
    <>
      <group ref={charRef}><Person kind="thief" motion={charMotion} shadow phone /></group>
      <group ref={carRef}>
        <group ref={carBody}><CarModel kind="sedan" paint="#14161b" motion={carMotion} shadow lamps /></group>
        {/* headlights: always mounted (a changing light count recompiles every shader), dimmed when parked */}
        <primitive object={beamTarget.current} position={[0, 0, 14]} />
        <spotLight ref={headlight} position={[0, 0.75, 2.3]} target={beamTarget.current} angle={0.55} penumbra={0.7} distance={45} decay={1.4} color="#fff1d6" intensity={0} />
      </group>
    </>
  );
}
