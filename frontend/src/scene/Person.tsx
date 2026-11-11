// Realistic rigged humans (Microsoft Rocketbox, MIT) with skeletal animation and crossfades.
// Every file shares the same Biped rig, stands on y = 0, faces +Z and is in metres.
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { preloadAsset, useAsset } from './assets';

export const PEOPLE = {
  thief: '/models/people/thief/thief.glb',
  informant: '/models/people/informant/informant.glb',
  waiter: '/models/people/waiter/waiter.glb',
  cabDriver: '/models/people/cab_driver/cab_driver.glb',
  man: '/models/people/pedestrian_male/pedestrian_male.glb',
  woman: '/models/people/pedestrian_female/pedestrian_female.glb',
  police: '/models/people/police/police.glb',
  boss: '/models/people/boss/boss.glb',
} as const;
export type PersonKind = keyof typeof PEOPLE;

// in-place clip speeds baked by the converter (extras.rootMotionSpeed), m/s
const WALK_SPEED = { male: 1.01, female: 1.22 };
const RUN_SPEED = { male: 2.88, female: 2.78 };

/** `action` plays a one-off clip (e.g. 'Phone', 'LookAround') while the character stands still. */
export interface Motion { speed: number; action?: 'Phone' | 'LookAround' | 'Talk' }

export function Person({ kind, motion, idle = 'Idle', clipsFrom, shadow = false, phone = false, sign }: {
  kind: PersonKind; motion?: MutableRefObject<Motion>; idle?: string; shadow?: boolean;
  /** a smartphone in the right hand, shown while the 'Phone' action plays */
  phone?: boolean;
  /** a placard on a pole, gripped in the right hand: the image shown on the board */
  sign?: string;
  /** borrow animation clips from another file on the same rig (all male Rocketbox avatars share one) */
  clipsFrom?: PersonKind;
}) {
  const { scene, animations: own } = useAsset(PEOPLE[kind]);
  const { animations: borrowed } = useAsset(PEOPLE[clipsFrom ?? kind]);
  const animations = clipsFrom ? borrowed : own;
  const female = kind === 'woman';
  const model = useMemo(() => {
    const m = cloneSkinned(scene);
    m.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (/opacity/i.test(mat.name)) {
        // hair and eyelash cards: hard alpha edge, and no self-shadowing (it striped the hair)
        const m = mat.clone(); m.alphaTest = 0.5; m.transparent = false; m.side = THREE.DoubleSide; m.envMapIntensity = 0.4;
        mesh.material = m; mesh.castShadow = false; mesh.receiveShadow = false;
      } else {
        mesh.castShadow = shadow; mesh.receiveShadow = true; // crowds skip the shadow pass; only the player casts
      }
    });
    return m;
  }, [scene, shadow]);
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  // the placard follows the hand but stays upright, like a sign someone is holding up
  const placard = useMemo(() => {
    if (!sign) return null;
    let hand: THREE.Object3D | undefined;
    model.traverse(o => { if (!hand && /^Bip01[ _]R[ _]Hand$/.test(o.name)) hand = o; });
    if (!hand) return null;
    const tex = new THREE.TextureLoader().load(sign); tex.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#6b4a2a', roughness: 0.8 });
    // the group's origin is the grip: the pole runs through the fist, the board sits on top with the pole behind it
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.9, 10), wood); pole.position.set(0, 0.5, -0.045);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: '#c99a7c', roughness: 0.7 })); fist.scale.set(1, 1.3, 1);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.66, 0.04), new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.6 })); frame.position.set(0, 1.42, -0.02);
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3 });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.6), face); front.position.set(0, 1.42, 0.001);
    const rear = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.6), face); rear.position.set(0, 1.42, -0.041); rear.rotation.y = Math.PI;
    pole.castShadow = frame.castShadow = true;
    g.add(pole, fist, frame, front, rear); model.add(g);
    return { g, hand };
  }, [model, sign]);
  const handPos = useMemo(() => new THREE.Vector3(), []);
  const handPhone = useMemo(() => {
    if (!phone) return null;
    let hand: THREE.Object3D | undefined; // the loader turns 'Bip01 R Hand' into 'Bip01_R_Hand'
    model.traverse(o => { if (!hand && /^Bip01[ _]R[ _]Hand$/.test(o.name)) hand = o; });
    if (!hand) return null;
    model.updateMatrixWorld(true);
    const ws = hand.getWorldScale(new THREE.Vector3()).x || 1;
    const g = new THREE.Group(); g.scale.setScalar(1 / ws); g.visible = false;
    // held in the palm, screen toward the face (bone x runs along the fingers)
    g.position.set(0.085 / ws, -0.01 / ws, 0.03 / ws); g.rotation.set(0, 0, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.009, 0.072), new THREE.MeshStandardMaterial({ color: '#16171b', metalness: 0.6, roughness: 0.3 }));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.062), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.4, 1.8), toneMapped: false }));
    screen.rotation.x = -Math.PI / 2; screen.position.y = -0.0047;
    g.add(body, screen); hand.add(g);
    return g;
  }, [model, phone]);
  const actions = useMemo(() => {
    const get = (name: string) => {
      const clip = THREE.AnimationClip.findByName(animations, name);
      return clip ? mixer.clipAction(clip) : null;
    };
    return { Idle: get(idle) ?? get('Idle'), Walk: get('Walk'), Run: get('Run'), Phone: get('Phone'), LookAround: get('LookAround'), Talk: get('Talk') };
  }, [animations, mixer, idle]);
  const current = useRef<keyof typeof actions>('Idle');
  const lastSp = useRef(0);

  // Locomotion: idle / walk / run states with short crossfades. Walk and run swap on the same foot (their phase
  // is carried over), and each plays at the rate that matches ground speed, within limits that still look natural.
  // One-off actions (phone, look around, talk) replace idle while the character stands still.
  useEffect(() => {
    const a = actions.Idle;
    if (a) { a.time = Math.random() * a.getClip().duration; a.play(); }
    return () => { mixer.stopAllAction(); };
  }, [actions, mixer]);

  const lod = useRef({ acc: 0, n: 0 });
  const wp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    for (let o: THREE.Object3D | null = model; o; o = o.parent) if (!o.visible) return; // hidden: skip the skinning work
    // animation level of detail: distant people animate at a lower rate, very distant ones not at all
    model.getWorldPosition(wp);
    const dist = wp.distanceTo(camera.position), L = lod.current;
    L.acc += dt; L.n++;
    if (dist > 160) return;
    const every = dist > 70 ? 4 : dist > 35 ? 2 : 1;
    if (L.n % every !== 0) return;
    dt = Math.min(L.acc, 0.12); L.acc = 0;
    const sp = motion?.current.speed ?? 0, actName = motion?.current.action;
    const s = female ? 'female' : 'male', ws = WALK_SPEED[s], rs = RUN_SPEED[s];
    const cur = current.current;
    // choose the gait from where the speed is heading, not where it is this frame: a character setting off
    // into a jog goes straight to the run cycle instead of flashing a walk for a few frames
    const accel = (sp - lastSp.current) / Math.max(dt, 1e-3); lastSp.current = sp;
    const ahead = Math.max(0, sp + THREE.MathUtils.clamp(accel, -12, 12) * 0.3);
    // hysteresis so a speed hovering at a threshold does not flicker between clips
    const runAt = cur === 'Run' ? 2.0 : 2.4, walkAt = cur === 'Idle' || (actName && cur === actName) ? 0.25 : 0.12;
    const gait = Math.max(sp, ahead);
    const want: keyof typeof actions = gait > runAt ? 'Run' : gait > walkAt ? 'Walk' : actName && actions[actName] ? actName : 'Idle';
    if (want !== cur && actions[want]) {
      const from = actions[cur], to = actions[want]!;
      to.reset().setEffectiveWeight(1).play();
      if (from && (cur === 'Walk' || cur === 'Run') && (want === 'Walk' || want === 'Run'))
        to.time = (from.time / from.getClip().duration) * to.getClip().duration; // keep the stride in step
      if (want === 'Phone') to.time = 1.1; // skip the slow reach into the pocket; the scan only lasts a few seconds
      if (from) from.crossFadeTo(to, want === 'Phone' || cur === 'Phone' ? 0.4 : (cur === 'Idle' || want === 'Idle') ? 0.3 : 0.22, false);
      current.current = want;
    }
    if (actions.Walk) actions.Walk.timeScale = THREE.MathUtils.clamp(sp / ws, 0.45, 1.5);
    if (actions.Run) actions.Run.timeScale = THREE.MathUtils.clamp(sp / rs, 0.75, 1.5);
    const act = actName && actions[actName] && current.current === actName ? actions[actName] : null;
    if (handPhone) handPhone.visible = actName === 'Phone' && !!act && act.time > 1.5; // appears once it is out of the pocket
    mixer.update(dt);
    if (placard) {
      placard.hand.getWorldPosition(handPos); model.worldToLocal(handPos);
      placard.g.position.copy(handPos);
      // upright and facing forward; it rocks a little with the chanting arm
      placard.g.rotation.set(0, 0, Math.sin(performance.now() / 420) * 0.06);
    }
  });

  return <primitive object={model} />;
}

Object.values(PEOPLE).forEach(preloadAsset);

