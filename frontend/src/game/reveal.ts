// Timeline of the reveal cutscene, in seconds since finalize() returned.
export const REVEAL = {
  lockStart: 1.7,
  lockGap: 0.28,
  get rbStart() { return this.lockStart + 8 * this.lockGap + 0.45; },
  rbGap: 0.4,
  get routeStart() { return this.rbStart + 3 * this.rbGap + 0.5; },
  segDur: 0.42,
  tail: 1.4,
};
