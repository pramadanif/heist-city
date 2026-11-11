import voices from './voices.json';
// The opening briefing on the bridge: why the heist happens. Timed lines drive both the scene
// (who talks, which shot) and the subtitle overlay.
export type Shot = 'flyby' | 'airport' | 'convoy' | 'establish' | 'walk' | 'boss' | 'thief' | 'wide' | 'crane';
export interface Line { who?: 'THE BOSS' | 'YOU'; text: string; shot: Shot; dur?: number }

const SCRIPT: Line[] = [
  { text: 'Paris · 9:40 PM', shot: 'flyby', dur: 7 },
  { text: 'A private cargo flight, no passengers', shot: 'airport', dur: 6.5 },
  { text: 'Forty million euros in gold, driven into the city', shot: 'convoy', dur: 9.5 },
  { text: '11:47 PM · the gold has vanished', shot: 'establish', dur: 5 },
  { text: 'On the bridge, minutes later', shot: 'walk', dur: 5.5 },
  { who: 'THE BOSS', text: 'You’re late.', shot: 'boss' },
  { who: 'YOU', text: 'You said it couldn’t wait.', shot: 'thief' },
  { who: 'THE BOSS', text: 'Tonight the mayor’s friends emptied the city’s emergency fund. Forty million euros, in gold.', shot: 'boss' },
  { who: 'THE BOSS', text: 'They hid it in one of eight buildings in this quarter. A bank, a casino, a hotel, a museum, a few shops.', shot: 'wide' },
  { who: 'YOU', text: 'Then we search all eight.', shot: 'thief' },
  { who: 'THE BOSS', text: 'No time. They sealed which one onchain, encrypted. Nobody can read it, not even the police they paid to guard it.', shot: 'boss' },
  { who: 'THE BOSS', text: 'The police set three roadblocks the same way. Hidden. Encrypted. Waiting for you.', shot: 'boss' },
  { who: 'YOU', text: 'So how do I find it?', shot: 'thief' },
  { who: 'THE BOSS', text: 'Encryption cuts both ways. Your scanner and my informants can ask the encrypted city questions, and only you can read the answers.', shot: 'wide' },
  { who: 'THE BOSS', text: 'Find the gold. Pick a clean way out. Give it back to the people it was stolen from.', shot: 'boss' },
  { who: 'YOU', text: 'And if I pick wrong?', shot: 'thief' },
  { who: 'THE BOSS', text: 'Then the police win. You have five minutes. Go.', shot: 'crane', dur: 4.6 },
];

/** Recorded dialogue, if generated (scripts/gen-voices.mjs): line index → clip length in seconds. */
export const VOICE = voices as Record<string, number>;

/** Lines with their start times; a line stays up long enough to read (about 15 characters a second) or to hear. */
export const LINES = (() => {
  let t = 0;
  return SCRIPT.map((l, i) => {
    const dur = Math.max(l.dur ?? Math.max(2.4, 1.1 + l.text.length / 15), VOICE[i] ? VOICE[i] + 0.45 : 0);
    const out = { ...l, at: t, dur };
    t += dur;
    return out;
  });
})();
export const PROLOGUE_LENGTH = LINES[LINES.length - 1].at + LINES[LINES.length - 1].dur;

/** Shared clock: the scene advances it, the subtitle overlay reads it. */
export const prologue = { t: 0 };
export const lineAt = (t: number) => LINES.reduce((cur, l, i) => (t >= l.at ? i : cur), 0);
