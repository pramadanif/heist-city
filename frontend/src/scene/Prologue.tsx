// The briefing on the bridge at night, Eiffel Tower behind: the thief walks up to the Boss, who explains the job.
// Always mounted (hidden) so its shaders compile during the loading screen.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { heistCam } from '../game/reveal';
import { LINES, PROLOGUE_LENGTH, lineAt, prologue } from '../game/prologue';
import { BRIDGE_Z } from './Landscape';
import { Person, type Motion } from './Person';
import { StretchLimo } from './Vehicles';

const DECK = 0.3;
const BOSS = new THREE.Vector3(-84, DECK, BRIDGE_Z + 4.6);
const MEET = new THREE.Vector3(-81.6, DECK, BRIDGE_Z + 3.6);
const FROM = new THREE.Vector3(-72, DECK, BRIDGE_Z + 2.4);
// the Boss's car, parked along the bridge behind him, nose toward the tower
const LIMO = new THREE.Vector3(-89.5, DECK, BRIDGE_Z + 1.9);
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function PrologueScene() {
  const root = useRef<THREE.Group>(null);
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

    // the thief walks up during the second card, then stands facing the Boss
    const walk = LINES[1];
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
      <group position={LIMO} rotation-y={-Math.PI / 2}><StretchLimo /></group>
      <group ref={boss} position={BOSS}><Person kind="boss" motion={bossMotion} /></group>
      <group ref={thief} visible={false}><Person kind="thief" motion={thiefMotion} /></group>
    </group>
  );
}
