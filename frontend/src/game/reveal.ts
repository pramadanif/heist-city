// Timeline of the reveal, in seconds since finalize() returned: first the heist cutscene at the
// chosen vault, then the bird's-eye reveal of every secret and the getaway route.
import * as THREE from 'three';

export const REVEAL = {
  /** length of the street-level cutscene (vault opens, gold is carried out, car drives off) */
  heist: 7.6,
  /** street-level police chase: a drifting lap of the Étoile, then the encrypted route */
  chase: 18.5,
  get lockStart() { return this.heist + this.chase + 1.7; },
  lockGap: 0.28,
  get rbStart() { return this.lockStart + 8 * this.lockGap + 0.45; },
  rbGap: 0.3,
  get routeStart() { return this.rbStart + 6 * this.rbGap + 0.5; }, // room for the roadblocks the player's actions added
  segDur: 0.42,
  tail: 1.4,
};

/** Live look of the cinematics: `slow` scales effect time (slow motion), `lines` shows anime speed lines (0..1). */
export const cine = { slow: 1, lines: 0 };

/** Camera the cutscene drives while camMode is 'heist'; the Player copies it every frame. */
export const heistCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
