// Timeline of the reveal, in seconds since finalize() returned: first the heist cutscene at the
// chosen vault, then the bird's-eye reveal of every secret and the getaway route.
import * as THREE from 'three';

export const REVEAL = {
  /** length of the street-level cutscene (vault opens, gold is carried out, car drives off) */
  heist: 7.6,
  get lockStart() { return this.heist + 1.7; },
  lockGap: 0.28,
  get rbStart() { return this.lockStart + 8 * this.lockGap + 0.45; },
  rbGap: 0.4,
  get routeStart() { return this.rbStart + 3 * this.rbGap + 0.5; },
  segDur: 0.42,
  tail: 1.4,
};

/** Camera the cutscene drives while camMode is 'heist'; the Player copies it every frame. */
export const heistCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
