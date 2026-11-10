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

export function Person({ kind, motion, idle = 'Idle', clipsFrom, shadow = false, phone = false }: {
  kind: PersonKind; motion?: MutableRefObject<Motion>; idle?: string; shadow?: boolean;
  /** a smartphone in the right hand, shown while the 'Phone' action plays */
  phone?: boolean;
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

  useEffect(() => {
    const a = actions.Idle;
    if (a) { a.time = Math.random() * a.getClip().duration; a.play(); }
    return () => { mixer.stopAllAction(); };
  }, [actions, mixer]);

  useFrame((_, dt) => {
    for (let o: THREE.Object3D | null = model; o; o = o.parent) if (!o.visible) return; // hidden: skip the skinning work
    const sp = motion?.current.speed ?? 0, act = motion?.current.action;
    const want: keyof typeof actions = sp > 2.1 ? 'Run' : sp > 0.15 ? 'Walk' : act && actions[act] ? act : 'Idle';
    if (want !== current.current && actions[want]) {
      const from = actions[current.current], to = actions[want]!;
      to.reset().setEffectiveWeight(1).play();
      if (want === 'Phone') to.time = 1.1; // skip the slow reach into the pocket; the scan only lasts a few seconds
      if (from) from.crossFadeTo(to, want === 'Phone' || current.current === 'Phone' ? 0.4 : 0.25, false);
      current.current = want;
    }
    if (handPhone) handPhone.visible = current.current === 'Phone' && (actions.Phone?.time ?? 0) > 1.5; // appears once it is out of the pocket
    const s = female ? 'female' : 'male';
    if (want === 'Walk' && actions.Walk) actions.Walk.timeScale = THREE.MathUtils.clamp(sp / WALK_SPEED[s], 0.6, 2.0);
    if (want === 'Run' && actions.Run) actions.Run.timeScale = THREE.MathUtils.clamp(sp / RUN_SPEED[s], 0.7, 2.1);
    mixer.update(Math.min(dt, 0.05));
  });

  return <primitive object={model} />;
}

Object.values(PEOPLE).forEach(preloadAsset);
