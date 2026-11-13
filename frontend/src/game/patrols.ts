// Live police patrols, shared by the scene (which drives them) and the minimap (which shows them).
/** Where each patrol is and how long it stays on alert after reporting you (seconds). */
export const patrols = [0, 1].map(() => ({ x: -9999, z: -9999, h: 0, alert: 0 }));
/** How far a patrol sees, in metres. */
export const PATROL_SIGHT = 26;
