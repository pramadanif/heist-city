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
} as const;
export type PersonKind = keyof typeof PEOPLE;

// in-place clip speeds baked by the converter (extras.rootMotionSpeed), m/s
const WALK_SPEED = { male: 1.01, female: 1.22 };
const RUN_SPEED = { male: 2.88, female: 2.78 };

export interface Motion { speed: number }

export function Person({ kind, motion, idle = 'Idle' }: { kind: PersonKind; motion?: MutableRefObject<Motion>; idle?: string }) {
  const { scene, animations } = useAsset(PEOPLE[kind]);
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
        mesh.castShadow = true; mesh.receiveShadow = true;
      }
    });
    return m;
  }, [scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  const actions = useMemo(() => {
    const get = (name: string) => {
      const clip = THREE.AnimationClip.findByName(animations, name);
      return clip ? mixer.clipAction(clip) : null;
    };
    return { Idle: get(idle) ?? get('Idle'), Walk: get('Walk'), Run: get('Run') };
  }, [animations, mixer, idle]);
  const current = useRef<keyof typeof actions>('Idle');

  useEffect(() => {
    const a = actions.Idle;
    if (a) { a.time = Math.random() * a.getClip().duration; a.play(); }
    return () => { mixer.stopAllAction(); };
  }, [actions, mixer]);

  useFrame((_, dt) => {
    const sp = motion?.current.speed ?? 0;
    const want: keyof typeof actions = sp > 2.1 ? 'Run' : sp > 0.15 ? 'Walk' : 'Idle';
    if (want !== current.current && actions[want]) {
      const from = actions[current.current], to = actions[want]!;
      to.reset().setEffectiveWeight(1).play();
      if (from) from.crossFadeTo(to, 0.25, false);
      current.current = want;
    }
    const s = female ? 'female' : 'male';
    if (want === 'Walk' && actions.Walk) actions.Walk.timeScale = THREE.MathUtils.clamp(sp / WALK_SPEED[s], 0.6, 2.0);
    if (want === 'Run' && actions.Run) actions.Run.timeScale = THREE.MathUtils.clamp(sp / RUN_SPEED[s], 0.7, 2.1);
    mixer.update(Math.min(dt, 0.05));
  });

  return <primitive object={model} />;
}

Object.values(PEOPLE).forEach(preloadAsset);
