// Per-frame mutable state shared by the scene, the minimap and the controller.
// Kept outside React so 60 fps updates never trigger re-renders.
import { CAR_SPAWN, SPAWN } from './world';

export const rt = {
  mode: 'walk' as 'walk' | 'drive',
  px: SPAWN.x, pz: SPAWN.z, ph: SPAWN.heading, pSpeed: 0,
  cx: CAR_SPAWN.x, cz: CAR_SPAWN.z, ch: CAR_SPAWN.heading, cv: 0, steer: 0,
  camYaw: SPAWN.heading, camPitch: 0.22, camDist: 6.2,
  lastDrag: -10,
  revealT: -1,
  /** frames drawn so far (dev builds), for measuring the frame rate */
  frames: 0,
  timeLeft: 300,
  /** chain work in flight (transactions, decryptions): the clock stops while the city waits on Zama */
  chainBusy: 0,
};

export function resetRuntime() {
  Object.assign(rt, {
    mode: 'walk', px: SPAWN.x, pz: SPAWN.z, ph: SPAWN.heading, pSpeed: 0,
    cx: CAR_SPAWN.x, cz: CAR_SPAWN.z, ch: CAR_SPAWN.heading, cv: 0, steer: 0,
    camYaw: SPAWN.heading, camPitch: 0.22, camDist: 6.2, lastDrag: -10, revealT: -1, timeLeft: 300, chainBusy: 0,
  });
}

export const focus = () => (rt.mode === 'drive' ? { x: rt.cx, z: rt.cz, h: rt.ch } : { x: rt.px, z: rt.pz, h: rt.ph });
