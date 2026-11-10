// Static layout of the district, a Paris quarter. Units are meters. Row r grows south (+z), column c grows east (+x).
// Haussmann rows line both sides of the main avenue (x = 0). The Arc de Triomphe and its roundabout sit at the centre.
// The Seine flows behind the west row; the street at row 4 leads over the bridge toward the Eiffel Tower.

export const N = 8;
export const CELL = 30;
export const BLOCK = 22;
export const FOOT = 18;
export const W = N * CELL;
export const COLS = 'ABCDEFGH';

export const SEA_X = -58;          // far quay wall of the river channel (kept name for collision code)
export const PROMENADE_X = -6;      // tree-lined sidewalk between the avenue and the quay
export const QUAY_X = -46;          // top edge of the near quay wall; the Seine starts here (behind the west row)
export const RIVER_W = 72;
// The Arc stands in the middle of the quarter on its own Étoile roundabout (scaled to fit 2×2 blocks).
export const ARC = { x: 120, z: 120, heading: 0, scale: 0.65 };
// Where the thief poses on the title screen: the Étoile pavement, south-west of the Arc
export const TITLE_HERO = (() => {
  const x = 120 - 20, z = 120 + 27, d = Math.hypot(20, 27);
  return { x, z, dx: -20 / d, dz: 27 / d };
})();
export const PLAZA = new Set(['3-3', '3-4', '4-3', '4-4']); // blocks given over to the Étoile
export const EIFFEL = { x: -270, z: 135, heading: 0.3 }; // across the Seine, straight down the bridge street
export const WEST_ROW_X = -22;
// Other monuments closing the long views (Codriver open landmark library, CC BY 4.0)
export const MONUMENTS = [
  { id: 'palais-garnier', x: 0, z: -195, rot: 0, y: 0 },              // closes the avenue to the north
  { id: 'pantheon', x: 0, z: 380, rot: 0, y: 0 },                     // closes the avenue to the south
  { id: 'sacre-coeur', x: 640, z: -320, rot: -0.6, y: 38 },           // on the Montmartre hill, far east
  { id: 'notre-dame', x: -230, z: 430, rot: 0.25, y: 0 },             // on the far bank, downstream
] as const;     // Haussmann row lining the west side of the avenue

export type Side = 'N' | 'S' | 'E' | 'W';

export const cname = (r: number, c: number) => COLS[c] + (r + 1);
export const cellCenter = (r: number, c: number) => ({ x: c * CELL + CELL / 2, z: r * CELL + CELL / 2 });
export const cellOf = (i: number) => ({ r: i >> 3, c: i & 7 });
export const idx = (r: number, c: number) => r * N + c;

export interface Vault { short: string; name: string; r: number; c: number; neon: string; front: Side }
export const VAULTS: Vault[] = [
  { short: 'BANK', name: 'Cipher Bank', r: 5, c: 0, neon: '#ffd27a', front: 'W' },
  { short: 'CASINO', name: 'Grand Casino', r: 1, c: 5, neon: '#ffd23f', front: 'S' },
  { short: 'JEWELER', name: 'Mirage Jewelers', r: 2, c: 3, neon: '#8fb4ee', front: 'S' },
  { short: 'ANTIQUES', name: 'Old Clock Antiques', r: 1, c: 1, neon: '#ff8a3d', front: 'S' },
  { short: 'GALLERY', name: 'Opaque Gallery', r: 4, c: 6, neon: '#7fd4ff', front: 'S' },
  { short: 'HOTEL', name: 'Riverside Hotel', r: 2, c: 0, neon: '#4fc3ff', front: 'W' },
  { short: 'PERFUME', name: 'Secret Perfumery', r: 6, c: 3, neon: '#ff5d73', front: 'S' },
  { short: 'MUSEUM', name: 'Museum of Keys', r: 7, c: 6, neon: '#ffe14d', front: 'S' },
];

export interface Exit { name: string; r: number; c: number; side: Side }
export const EXITS: Exit[] = [
  { name: 'North Station', r: 0, c: 0, side: 'N' },
  { name: 'Ring Road', r: 3, c: 7, side: 'E' },
  { name: 'Metro', r: 7, c: 2, side: 'S' },
  { name: 'Bridge', r: 4, c: 0, side: 'W' },
];

export type InformantId = 'bartender' | 'cabbie' | 'kid';
export interface Informant {
  id: InformantId; name: string; role: string; line: string; question: string; needsExit?: boolean;
  x: number; z: number; heading: number; color: string; initial: string;
}
const bank = cellCenter(5, 0);
export const INFORMANTS: Informant[] = [
  { id: 'kid', name: 'Pip', role: 'Street kid with a police scanner', initial: 'P', color: '#c9a27a',
    line: 'My scanner picks up chatter near the exits. Name one and I will tell you if it is hot.',
    question: 'Is there a roadblock next to the exit you name?', needsExit: true,
    x: bank.x - FOOT / 2 - 0.45, z: bank.z + 5.2, heading: -Math.PI / 2 },
  { id: 'bartender', name: 'Margot', role: 'Waitress at the Homomorphic Café', initial: 'M', color: '#ffc94a',
    line: 'Five hundred euros and I tell you one thing. The cop never hears what you asked me.',
    question: 'Is the gold on the east side of town (columns E to H)?',
    x: cellCenter(2, 4).x - 4, z: cellCenter(2, 4).z + FOOT / 2 + 0.6, heading: 0 },
  { id: 'cabbie', name: 'Didier', role: 'Night-shift taxi driver', initial: 'D', color: '#7cc8ff',
    line: 'I drive every street in this town. Pay up and I will tell you where not to drive.',
    question: 'Is any roadblock in the north half (rows 1 to 4)?',
    x: cellCenter(6, 5).x + 2, z: cellCenter(6, 5).z + FOOT / 2 + 2.2, heading: Math.PI / 2 },
];

export const PARKS = new Set(['3-5', '5-2', '0-6', '6-7']); // small squares with trees

export const vaultAt = (r: number, c: number) => VAULTS.findIndex(v => v.r === r && v.c === c);
export const exitAt = (r: number, c: number) => EXITS.findIndex(e => e.r === r && e.c === c);

// Player spawn: on the boulevard just south of the bank, facing north, car parked ahead at the curb.
export const SPAWN = { x: 0.2, z: bank.z + 13.5, heading: Math.PI };
export const CAR_SPAWN = { x: 2.1, z: bank.z + 5.5, heading: Math.PI };
export const SUN_DIR: [number, number, number] = [-0.3, 0.474, 0.83]; // morning sun, 28° high, behind the camera's left shoulder so the avenue is lit

export const PARKED = {
  police: { x: -2.1, z: cellCenter(3, 0).z + 8, heading: Math.PI },
  taxi: { x: cellCenter(6, 5).x - 4, z: cellCenter(6, 5).z + FOOT / 2 + 4, heading: Math.PI / 2 },
};

export const PARKED_CIVILIAN: { x: number; z: number; heading: number; paint: string; kind: 'suv' | 'van' | 'coupe' | 'sedan' | 'hatch' }[] = [
  { x: 2.1, z: bank.z - 34, heading: Math.PI, paint: '#2c3e5c', kind: 'suv' },
  { x: CELL * 2 + 2.1, z: CELL * 4 + 6, heading: 0, paint: '#e8e2d6', kind: 'van' },
  { x: CELL * 3 - 6, z: CELL * 2 - 2.1, heading: Math.PI / 2, paint: '#8c2a24', kind: 'coupe' },
  { x: CELL * 5 + 2.1, z: CELL * 1 + 15, heading: Math.PI, paint: '#bfc4c9', kind: 'sedan' },
  { x: CELL * 6 - 2.1, z: CELL * 6 + 9, heading: 0, paint: '#4d5a3c', kind: 'hatch' },
];
