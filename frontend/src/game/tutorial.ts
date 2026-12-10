// The guided first heist: fixed secrets (see store.startSolo) and one objective at a time.
import { routeValid } from './logic';
import { rt } from './runtime';
import { INFORMANTS, cellCenter } from './world';
import type { useGame } from './store';

type State = ReturnType<typeof useGame.getState>;
export interface TutStep { title: string; text: string; keys?: string; mark?: { x: number; z: number }; done: (s: State) => boolean }

const bank = cellCenter(5, 0);
const pip = INFORMANTS.find(i => i.id === 'kid')!;
/** The bank safe's code in the drill, handed to the player by the coach. */
export const TUTORIAL_CODE = [2, 6, 4] as const;

export const TUTORIAL: TutStep[] = [
  { title: 'Read the job', text: 'Your phone has the brief from the Boss. Read it, close the phone, then look at the city map.', keys: 'Enter',
    done: s => !s.phoneOpen && !s.mapOpen && s.camMode === 'follow' && s.sealed },
  { title: 'Walk to the bank', text: 'Click the screen to look around with the mouse. Follow the gold line to the marker in front of the Cipher Bank, by the river. Your car is at the kerb (F) if you want it.', keys: 'W A S D',
    mark: { x: bank.x - 12.5, z: bank.z - 2 }, done: () => Math.hypot(rt.px - (bank.x - 12.5), rt.pz - (bank.z - 2)) < 3.5 },
  { title: 'Scan for the gold', text: 'Use your scanner. Your position is encrypted, the distance to the gold is computed on ciphertext, and only you can read the answer.', keys: 'Q',
    done: s => s.pings.length > 0 },
  { title: 'Open the safe', text: `Near means the gold is within three blocks. You can only rob a target whose safe you open. Stand at the bank door and press E. The Boss got tonight's code: type ${TUTORIAL_CODE.join(' ')} and press Enter. On a real job you work it out: each guess tells you how many digits are right.`, keys: 'E',
    mark: { x: bank.x - 12.5, z: bank.z }, done: s => s.cracked.includes(0) },
  { title: 'Ask an informant', text: 'The safe is open. Now talk to Pip, choose the Bridge exit and pay him. He checks the encrypted roadblocks for you.', keys: 'E',
    mark: { x: pip.x - 1.6, z: pip.z }, done: s => s.askedInformants.includes('kid') },
  { title: 'Open the plan', text: 'The Bridge is clear. Open the map with M, then press Plan the heist.', keys: 'M',
    done: s => s.planOpen || s.target !== null },
  { title: 'Pick the target', text: 'Your tips point to the bank. Click the BANK cell on the board.',
    done: s => s.target === 0 },
  { title: 'Draw the getaway', text: 'Click A5, the Bridge exit right next to the bank. One cell is enough.',
    done: s => routeValid(s.target, s.route) },
  { title: 'Pull the heist', text: 'Encrypt the plan and crack it. Your target and route leave your browser encrypted.',
    done: s => s.phase !== 'explore' },
  { title: 'The reveal', text: 'The outcome was computed while still encrypted. Now the gold, the roadblocks and your plan are decrypted publicly so anyone can verify the round.',
    done: s => s.resultOpen },
];
