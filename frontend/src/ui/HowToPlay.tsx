// How to play: six short chapters, each with a looping animation that acts the rule out on the same 8 × 8 board
// the planner uses. Everything shown is computed from the game's own rules (logic.ts, lock.ts, world.ts), so the
// guide can't drift from the game.
import { useEffect, useState, type ReactNode } from 'react';
import { useGame } from '../game/store';
import { MAX_ROUTE, NEAR_BLOCKS, manh } from '../game/logic';
import { LOCK, lockFeedback, type Code, type Feedback } from '../game/lock';
import { COLS, EXITS, VAULTS, cname } from '../game/world';
import { sfx } from '../game/sfx';

const S = 38, PAD = 22, SIDE = S * 8 + PAD * 2;
const X = (c: number) => PAD + c * S, Y = (r: number) => PAD + r * S;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
/** A ciphertext-looking handle that changes as the animation runs. */
const hex = (seed: number, n = 4) => (((seed + 1) * 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, n);

/** Seconds into a loop of `len`; a still frame at `still` for people who ask for less motion. */
function useLoop(len: number, still: number, key: number) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setT(still); return; }
    const t0 = performance.now();
    let raf = 0;
    const tick = () => { raf = requestAnimationFrame(tick); setT(((performance.now() - t0) / 1000) % len); };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [len, still, key]);
  return t;
}

function Board({ vault, cell, children }: { vault?: (i: number) => string; cell?: (i: number) => string; children?: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${SIDE} ${SIDE}`} className="hb" aria-hidden>
      {[...COLS].map((l, c) => <text key={l} x={X(c) + S / 2} y={PAD - 7} className="hb-lab">{l}</text>)}
      {Array.from({ length: 8 }, (_, r) => <text key={r} x={PAD - 9} y={Y(r) + S / 2 + 3} className="hb-lab">{r + 1}</text>)}
      {Array.from({ length: 64 }, (_, i) => <rect key={i} x={X(i & 7) + 1.5} y={Y(i >> 3) + 1.5} width={S - 3} height={S - 3} rx="3" className={`hb-cell ${cell?.(i) ?? ''}`} />)}
      {EXITS.map(e => (
        <g key={e.name} className="hb-exit">
          <rect x={X(e.c) + 2.5} y={Y(e.r) + 2.5} width={S - 5} height={S - 5} rx="3" />
          <text x={X(e.c) + S / 2} y={Y(e.r) + S - 6}>{e.name.split(' ')[0].toUpperCase()}</text>
        </g>
      ))}
      {VAULTS.map((v, i) => (
        <g key={v.short} className={`hb-vault ${vault?.(i) ?? ''}`}>
          <rect x={X(v.c) + 3} y={Y(v.r) + 3} width={S - 6} height={S - 6} rx="4" />
          <text x={X(v.c) + S / 2} y={Y(v.r) + S / 2 + 3}>{v.short}</text>
          <path className="hb-x" d={`M${X(v.c) + 7} ${Y(v.r) + 7} L${X(v.c) + S - 7} ${Y(v.r) + S - 7} M${X(v.c) + S - 7} ${Y(v.r) + 7} L${X(v.c) + 7} ${Y(v.r) + S - 7}`} />
        </g>
      ))}
      {children}
    </svg>
  );
}

/** A label that pops over the animation: an answer, a stamp, the police reacting. */
const Pop = ({ kind, children }: { kind: 'stamp' | 'police' | 'near' | 'commit'; children: ReactNode }) => <span className={`how-pop ${kind}`}>{children}</span>;

/** A small padlock drawn at (x, y). */
const Lock = ({ x, y, open = false }: { x: number; y: number; open?: boolean }) => (
  <g className={`hb-lock ${open ? 'open' : ''}`} transform={`translate(${x} ${y})`}>
    <path d={open ? 'M-3 -1 V-4 a3 3 0 0 1 6 0' : 'M-3 -1 V-4 a3 3 0 0 1 6 0 V-1'} />
    <rect x="-4.5" y="-1" width="9" height="7" rx="1.5" />
  </g>
);

const RoadblockMark = ({ cell, hidden }: { cell: number; hidden: boolean }) => {
  const x = X(cell & 7) + S / 2, y = Y(cell >> 3) + S / 2;
  return (
    <g className={`hb-rb ${hidden ? 'hidden' : ''}`} transform={`translate(${x} ${y})`}>
      <rect x="-13" y="-5" width="26" height="10" rx="2" />
      <path d="M-9 -5 l-4 10 M-1 -5 l-4 10 M7 -5 l-4 10" />
      <text y="4">?</text>
    </g>
  );
};

// 1 · the job ------------------------------------------------------------------------------------------------
const SHOW_GOLD = 4, SHOW_RB = [11, 37, 52];
function JobStage({ t }: { t: number }) {
  const sealed = t > 4.2;
  let coin: { x: number; y: number } | null = null;
  if (t > 1.8 && t < 4.4) {
    const order = [0, 3, 5, 2, 1, 6, 7, SHOW_GOLD];
    const v = VAULTS[order[Math.min(order.length - 1, Math.floor((t - 1.8) / 0.25))]];
    coin = { x: X(v.c) + S / 2, y: Y(v.r) + 8 };
  }
  return (<>
    <Board vault={i => (t < 0.3 + i * 0.15 ? 'hide' : sealed ? 'sealed' : '')}>
      {coin && <g className="hb-coin" transform={`translate(${coin.x} ${coin.y})`}><rect x="-9" y="-4" width="18" height="8" rx="1.5" /></g>}
      {sealed && VAULTS.map((v, i) => (
        <g key={v.short}>
          <Lock x={X(v.c) + S - 9} y={Y(v.r) + 10} />
          <text className="hb-hex" x={X(v.c) + S / 2} y={Y(v.r) + S - 6}>0x{hex(i + Math.floor(t * 3))}</text>
        </g>
      ))}
      {SHOW_RB.map((c, k) => t > 5.2 + k * 0.4 && <RoadblockMark key={c} cell={c} hidden={t > 7} />)}
    </Board>
    {t > 7 && <Pop kind="stamp">Sealed onchain</Pop>}
  </>);
}

// 2 · scan ---------------------------------------------------------------------------------------------------
const WALK = [[7, 1], [6, 1], [5, 1], [5, 2], [4, 2]] as const;
const SCAN = { r: 4, c: 2 };
function ScanStage({ t }: { t: number }) {
  const k = smooth(t / 2.2) * (WALK.length - 1), i0 = Math.min(WALK.length - 2, Math.floor(k)), f = k - i0;
  const pr = WALK[i0][0] + (WALK[i0 + 1][0] - WALK[i0][0]) * f, pc = WALK[i0][1] + (WALK[i0 + 1][1] - WALK[i0][1]) * f;
  const px = X(pc) + S / 2, py = Y(pr) + S / 2;
  const d = (i: number) => manh(i >> 3, i & 7, SCAN.r, SCAN.c);
  const lit = (i: number) => t > 5.4 + d(i) * 0.12 && d(i) <= NEAR_BLOCKS;
  const crossed = (i: number) => t > 7 && manh(VAULTS[i].r, VAULTS[i].c, SCAN.r, SCAN.c) > NEAR_BLOCKS;
  const sweep = clamp01((t - 3.8) / 1.6);
  return (<>
    <Board cell={i => (lit(i) ? 'near' : '')} vault={i => (crossed(i) ? 'x' : lit(VAULTS[i].r * 8 + VAULTS[i].c) ? 'hot' : '')}>
      {t > 3.8 && t < 5.6 && <circle className="hb-sweep" cx={px} cy={py} r={10 + sweep * 150} style={{ opacity: 1 - sweep }} />}
      <g className="hb-you" transform={`translate(${px} ${py})`}><circle r="8" /><text y="3">YOU</text></g>
      {t > 2.4 && t < 5.4 && (
        <g className="hb-tag" transform={`translate(${px} ${py - 24})`}>
          <rect x="-46" y="-10" width="92" height="17" rx="3" />
          <text y="2">{cname(SCAN.r, SCAN.c)} → 0x{hex(Math.floor(t * 6), 6)}</text>
        </g>
      )}
    </Board>
    {t > 5.4 && t < 8.8 && <Pop kind="near">NEAR{t > 7 && <small>3 of 8 left</small>}</Pop>}
    {t > 8.8 && <Pop kind="police">+1 roadblock</Pop>}
  </>);
}

// 3 · informants ---------------------------------------------------------------------------------------------
function InformantStage({ t }: { t: number }) {
  const ans = t < 2.4 ? null : t < 4.4 ? `0x${hex(Math.floor(t * 8), 8)}` : 'NO';
  const east = (c: number) => c >= 4;
  return (
    <div className="how-npc">
      <div className="how-npc-top">
        <span className="how-av">M</span>
        <div><b>Margot</b><small>Waitress at the Homomorphic Café</small></div>
        <span className={`how-pay ${t > 1 && t < 2.4 ? 'go' : t >= 2.4 ? 'paid' : ''}`}>€500</span>
      </div>
      <div className="how-q">Is the gold on the east side (columns E to H)?</div>
      <div className={`how-ans ${ans === null ? 'wait' : ans === 'NO' ? 'no' : 'enc'}`}>
        {ans === null ? 'Paying…' : ans === 'NO' ? <><b>NO</b><span>The gold is on the west side. Decrypted for you alone.</span></> : <><code>{ans}</code><span>An encrypted yes or no, computed onchain</span></>}
      </div>
      <div className="how-npc-board">
        <Board cell={i => (t > 5.2 && east(i & 7) ? 'off' : '')} vault={i => (t > 5.8 && east(VAULTS[i].c) ? 'x' : '')} />
      </div>
      {t > 8 && <Pop kind="police">+1 roadblock</Pop>}
    </div>
  );
}

// 4 · the safe -----------------------------------------------------------------------------------------------
const CODE: Code = [2, 6, 4];
const GUESSES: Code[] = [[1, 2, 3], [2, 4, 5], [2, 6, 4]];
const FEEDBACK = GUESSES.map(g => lockFeedback(g, CODE));
const G0 = 0.6, GSTEP = 3.6;
function Pegs({ f }: { f: Feedback }) {
  const pegs = [...Array(f.exact).fill('exact'), ...Array(f.near).fill('near')];
  while (pegs.length < LOCK.digits) pegs.push('none');
  return <span className="pegs">{pegs.map((p, i) => <i key={i} className={p} />)}</span>;
}
function SafeStage({ t }: { t: number }) {
  const cur = Math.min(GUESSES.length - 1, Math.max(0, Math.floor((t - G0) / GSTEP)));
  const s0 = G0 + cur * GSTEP;
  const typed = GUESSES[cur].filter((_, j) => t > s0 + j * 0.35);
  const checking = t > s0 + 1.2 && t < s0 + 2.2;
  const done = GUESSES.filter((_, k) => t > G0 + k * GSTEP + 2.2).length;
  const open = done === GUESSES.length;
  const pressed = GUESSES[cur].find((_, j) => t > s0 + j * 0.35 && t < s0 + j * 0.35 + 0.22);
  return (
    <div className={`how-safe ${open ? 'open' : ''}`}>
      <div className="how-dial">
        {Array.from({ length: LOCK.digits }, (_, i) => <span key={i} className={typed[i] && !open ? 'set' : ''}>{open ? '✓' : t < s0 ? '·' : typed[i] ?? '·'}</span>)}
      </div>
      <div className="how-status">{open ? 'Safe open. This target can now be robbed.' : checking ? <><i className="spin" /> Checked against the code, still encrypted…</> : `${LOCK.tries - done} tries left`}</div>
      <div className="how-safe-row">
        <div className="how-keys">{Array.from({ length: LOCK.symbols }, (_, i) => <span key={i} className={pressed === i + 1 ? 'down' : ''}>{i + 1}</span>)}</div>
        <ol className="how-log">
          {GUESSES.map((g, k) => k < done && <li key={k}><span>{g.join(' ')}</span><Pegs f={FEEDBACK[k]} /></li>)}
        </ol>
      </div>
    </div>
  );
}
const peg = (f: Feedback) => {
  const p: string[] = [];
  if (f.exact) p.push(`${f.exact} gold`);
  if (f.near) p.push(`${f.near} white`);
  return p.length ? p.join(' and ') : 'no';
};
const meaning = (f: Feedback) =>
  f.exact === LOCK.digits ? 'every digit right: the safe opens.'
    : f.exact && f.near ? 'one digit is right and in its place, another is in the code but somewhere else.'
      : f.exact ? `${f.exact} digit${f.exact > 1 ? 's are' : ' is'} right and in place.`
        : f.near ? `${f.near === 1 ? 'one digit is' : `${f.near} digits are`} in the code, but in another place.`
          : 'none of these digits is in the code.';

// 5 · the plan -----------------------------------------------------------------------------------------------
const PLAN_TARGET = 2; // Mirage Jewelers, C3
const ROUTE = [11, 3, 2, 1, 0]; // D2 → D1 → C1 → B1 → A1 (North Station)
const HOT_EXIT = 1; // Pip: "a roadblock next to the Ring Road"
const hot = (i: number) => manh(i >> 3, i & 7, EXITS[HOT_EXIT].r, EXITS[HOT_EXIT].c) <= 1;
function PlanStage({ t }: { t: number }) {
  const steps = ROUTE.filter((_, k) => t > 3 + k * 0.8).length;
  const enc = t > 8.4;
  const end = steps ? ROUTE[steps - 1] : VAULTS[PLAN_TARGET].r * 8 + VAULTS[PLAN_TARGET].c;
  const next = (i: number) => steps < ROUTE.length && t > 2.8 && manh(i >> 3, i & 7, end >> 3, end & 7) === 1 && !ROUTE.slice(0, steps).includes(i);
  const v = VAULTS[PLAN_TARGET];
  return (<>
    <Board
      cell={i => [t > 1.5 && hot(i) ? 'risky' : '', ROUTE.indexOf(i) >= 0 && ROUTE.indexOf(i) < steps ? 'route' : next(i) ? 'next' : '', steps === ROUTE.length && i === 0 ? 'out' : ''].join(' ')}
      vault={i => (i === PLAN_TARGET ? 'target' : 'faint')}>
      <Lock x={X(v.c) + S - 9} y={Y(v.r) + 10} open />
      {ROUTE.slice(0, steps).map((c, k) => (
        <text key={c} className={`hb-step ${enc ? 'enc' : ''}`} x={X(c & 7) + S / 2} y={Y(c >> 3) + S / 2 + 4}>{enc ? hex(k + Math.floor(t * 4), 3) : k + 1}</text>
      ))}
      {t > 1.5 && (
        <g className="hb-note" transform={`translate(${X(EXITS[HOT_EXIT].c) + S - 2} ${Y(EXITS[HOT_EXIT].r + 2) + S / 2 + 3})`}>
          <text textAnchor="end">Pip: Ring Road is hot</text>
        </g>
      )}
    </Board>
    {enc && <Pop kind="commit">commitPlan: 1 target + {MAX_ROUTE} cells, all encrypted</Pop>}
  </>);
}

// 6 · the verdict --------------------------------------------------------------------------------------------
const CHECKS = ['Is it the target that holds the gold?', 'Did you open its safe?', 'Does the route miss every roadblock?'];
function VerdictStage({ t }: { t: number }) {
  const revealed = t > 6.6;
  return (
    <div className="how-verdict">
      <div className="how-plan-card">
        <small>Your plan, encrypted in your browser</small>
        <code>target 0x{hex(Math.floor(t * 5), 6)} · route 8 × 0x{hex(Math.floor(t * 5) + 3, 4)}…</code>
      </div>
      <ul className="how-checks">
        {CHECKS.map((c, k) => {
          const st = revealed ? 'yes' : t > 1.6 + k * 1.2 ? 'enc' : t > 1.2 + k * 1.2 ? 'busy' : '';
          return <li key={c} className={st}><span>{c}</span><em>{st === 'yes' ? 'YES' : st === 'enc' ? `0x${hex(k + Math.floor(t * 6), 4)}` : st === 'busy' ? '…' : ''}</em></li>;
        })}
      </ul>
      <p className={`how-verdict-note ${t > 5.2 ? 'on' : ''}`}>{revealed ? 'Decrypted for everyone. Anyone can check it.' : 'Combined into one encrypted outcome. Nobody sees the parts.'}</p>
      <p className={`how-reveal ${t > 8.6 ? 'on' : ''}`}>Gold: <b>{VAULTS[PLAN_TARGET].short}</b> · roadblocks: <b>{SHOW_RB.map(c => cname(c >> 3, c & 7)).join(', ')}</b> · your route: <b>{ROUTE.map(c => cname(c >> 3, c & 7)).join(' → ')}</b></p>
      <div className="how-outcomes">
        <div className={revealed ? 'win' : ''}><b>Getaway</b><span>★★ all three yes</span></div>
        <div><b>Wrong door</b><span>★ clean, no gold</span></div>
        <div><b>Busted</b><span>hit a roadblock</span></div>
      </div>
    </div>
  );
}

interface Chapter { title: string; keys?: string; len: number; still: number; Stage: (p: { t: number }) => ReactNode; beats: [number, string][]; lead: string; points: ReactNode[]; tip?: string }

const CHAPTERS: Chapter[] = [
  {
    title: 'The job', len: 10, still: 8, Stage: JobStage,
    beats: [[0, 'Eight targets in this quarter of Paris, and four exits.'], [1.8, 'The contract hides the gold in one of them, picked with encrypted randomness.'], [4.2, 'Sealed: onchain every target looks the same.'], [5.2, 'Three police roadblocks are hidden in the streets the same way.'], [7, 'Nobody can read them. Not you, not the police, not the game\'s creator.']],
    lead: 'One of 8 targets holds the gold. Find it, open its safe, and drive out through one of 4 exits before the 5:00 clock runs out.',
    points: [
      'The gold\'s target and 3 police roadblocks are picked by the contract and stay encrypted (Zama FHE). Reading the blockchain doesn\'t reveal them.',
      'You start with €1,500 for informants, 3 scans and a car.',
      'Every scan and tip is a public transaction. The police see that you acted, never what you learned, and seal one more roadblock each time.',
      'The loop: find the gold → open its safe → plan a way out → let the city decide.',
    ],
  },
  {
    title: 'Scan', keys: 'Q', len: 11, still: 9.5, Stage: ScanStage,
    beats: [[0, 'Walk anywhere in the city and press Q.'], [2.4, 'Your block is encrypted in your browser before it is sent.'], [3.8, 'The contract measures the distance to the gold on ciphertext.'], [5.4, `Only you can decrypt the answer: NEAR, the gold is within ${NEAR_BLOCKS} blocks.`], [7, 'Targets outside the zone are crossed off. 3 of 8 left.'], [8.8, 'The police saw a scan, not its answer: +1 roadblock.']],
    lead: 'The scanner tells you whether the gold is near or far from the block you stand on.',
    points: [
      <><b className="t-near">Near</b>: the gold's target is within {NEAR_BLOCKS} blocks, counted along the streets (no diagonals). <b className="t-far">Far</b>: {NEAR_BLOCKS + 1} or more.</>,
      'Targets that don\'t fit the answer are crossed off on your map, the planner and your casebook (C).',
      '3 scans per job. The same block twice is refused: it would tell you nothing new.',
      'Each scan adds 1 roadblock.',
    ],
    tip: 'Scan from different sides of the quarter. Two well-placed scans usually leave one or two targets.',
  },
  {
    title: 'Informants', keys: 'E', len: 11, still: 7.5, Stage: InformantStage,
    beats: [[0, 'Walk up to an informant and press E.'], [1, 'Pay €500 for one yes-or-no question.'], [2.4, 'The answer is computed on the encrypted city and comes back encrypted.'], [4.4, 'Only you can decrypt it: NO, the gold is on the west side.'], [5.8, 'The east-side targets are crossed off.'], [8, 'The police saw you pay, not what you heard: +1 roadblock.']],
    lead: 'Three informants sell one encrypted yes-or-no answer each, for €500.',
    points: [
      <><b>Margot</b>, the waitress: is the gold on the east side (columns E to H)? Crosses off targets.</>,
      <><b>Didier</b>, the cab driver: is any roadblock in the north half (rows 1 to 4)? Marks streets risky or clear.</>,
      <><b>Pip</b>, the street kid: is there a roadblock next to the exit you name? Tells you which way out is hot.</>,
      '2 tips per job. Each tip adds 1 roadblock.',
    ],
  },
  {
    title: 'Open the safe', keys: 'E', len: 12.5, still: 11.5, Stage: SafeStage,
    beats: [
      [0, 'At the target\'s door, press E and guess its 3-digit code.'],
      ...GUESSES.map((g, k): [number, string] => [G0 + k * GSTEP + 2.2, `${g.join(' ')}: ${peg(FEEDBACK[k])} dot${FEEDBACK[k].exact + FEEDBACK[k].near === 1 ? '' : 's'}, ${meaning(FEEDBACK[k])}`]),
    ],
    lead: 'You can only rob a target whose safe you opened. Each guess tells you how close you are.',
    points: [
      `The code has ${LOCK.digits} digits, each 1 to ${LOCK.symbols}. Repeats are allowed.`,
      <><span className="pegs"><i className="exact" /></span> right digit, right place. <span className="pegs"><i className="near" /></span> right digit, wrong place.</>,
      `${LOCK.tries} tries. Miss them all and the alarm locks that safe for good and adds ${LOCK.alarmRoadblocks} roadblocks.`,
      'The code stays encrypted onchain, and only you see the dots. Not sure of the target? You can open more than one safe.',
    ],
    tip: 'After a dot, change one digit at a time. The safe panel counts how many codes still fit.',
  },
  {
    title: 'Plan the getaway', keys: 'M', len: 12, still: 8, Stage: PlanStage,
    beats: [[0, 'Open the map (M), press Plan the heist and pick a target you opened.'], [1.5, 'Your tips mark streets: striped red is risky.'], [2.8, 'Step cell by cell to an exit. No diagonals.'], [3 + ROUTE.length * 0.8, `Out by the ${EXITS[0].name}, around the hot Ring Road.`], [8.4, `Encrypt & go: target and route are encrypted, padded to ${MAX_ROUTE} cells.`]],
    lead: 'Draw your way out from the target to an exit, around the streets your tips marked risky.',
    points: [
      `Start on a cell next to the target, then step to a neighbouring cell until you reach an exit. Up to ${MAX_ROUTE} cells.`,
      'Roadblocks stay hidden. Striped red cells are risky per your tips; blue ones are clear.',
      `Encrypt & go sends the target and route encrypted, padded to ${MAX_ROUTE} cells so nobody learns how long your route is.`,
      'Plan before the clock hits 0:00.',
    ],
  },
  {
    title: 'The verdict', len: 12, still: 10, Stage: VerdictStage,
    beats: [[0, 'Your plan leaves your browser encrypted.'], [1.2, 'The contract checks it against the hidden gold and roadblocks, all on ciphertext.'], [5.2, 'The three checks become one encrypted outcome.'], [6.6, 'Then the round is decrypted publicly: a getaway.'], [8.6, 'Every secret is revealed, so anyone can verify the round.']],
    lead: 'The city decides while everything is still encrypted, then reveals the whole round.',
    points: [
      <><b>Getaway</b>: right target, safe open and no roadblock on your route. You carry off 16 to 79 gold bars. Onchain they are paid in HeistGold, a confidential token only you can read.</>,
      <><b>Wrong door</b>: a clean escape, but the gold was elsewhere or the safe was shut.</>,
      <><b>Busted</b>: your route crossed a roadblock.</>,
      'Stars: ★ get away · ★★ with the gold · ★★★ with the gold and 2:00 or more left when you commit. Press Verify on the result to recompute the round yourself.',
    ],
  },
];

const CONTROLS: [string, string][] = [['W A S D', 'move'], ['Shift', 'run'], ['F', 'car'], ['Q', 'scan'], ['E', 'talk, open a safe'], ['M', 'map and planner'], ['C', 'casebook'], ['P', 'phone'], ['H', 'this guide']];

export function HowToPlay() {
  const open = useGame(s => s.howOpen);
  const onTitle = useGame(s => s.phase === 'start');
  const set = useGame(s => s.set), start = useGame(s => s.startSolo);
  const [ch, setCh] = useState(0);
  const c = CHAPTERS[ch];
  const t = useLoop(c.len, c.still, ch + (open ? 100 : 0));
  const go = (n: number) => { setCh(Math.max(0, Math.min(CHAPTERS.length - 1, n))); sfx.step(); };
  const close = () => set({ howOpen: false });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); setCh(n => Math.min(CHAPTERS.length - 1, n + 1)); }
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); setCh(n => Math.max(0, n - 1)); }
      else if (e.code === 'Escape' || e.code === 'KeyH') { e.preventDefault(); close(); }
      else if (/^Digit[1-6]$/.test(e.code)) setCh(Number(e.code.slice(5)) - 1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  if (!open) return null;

  const beat = [...c.beats].reverse().find(([at]) => t >= at)?.[1] ?? c.beats[0][1];
  const last = ch === CHAPTERS.length - 1;
  return (
    <div className="overlay how-overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet how" role="dialog" aria-labelledby="how-title">
        <header><h2 id="how-title">How to play</h2><button className="xbtn" onClick={close}>Close · Esc</button></header>
        <nav className="how-rail" aria-label="Chapters">
          {CHAPTERS.map((x, i) => (
            <button key={x.title} className={i === ch ? 'on' : i < ch ? 'seen' : ''} onClick={() => go(i)} aria-current={i === ch ? 'step' : undefined}>
              <span>{i + 1}</span>{x.title}{x.keys && <kbd>{x.keys}</kbd>}
            </button>
          ))}
        </nav>
        <div className="how-body" key={ch}>
          <div className="how-stage">
            <div className="how-anim"><c.Stage t={t} /></div>
            <p className="how-beat" aria-live="polite" key={beat}>{beat}</p>
            <div className="how-time"><i style={{ width: `${(t / c.len) * 100}%` }} /></div>
          </div>
          <div className="how-text">
            <h3><span>{ch + 1}</span>{c.title}{c.keys && <kbd>{c.keys}</kbd>}</h3>
            <p className="how-lead">{c.lead}</p>
            <ul>{c.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
            {c.tip && <p className="how-tip"><b>Tip</b> {c.tip}</p>}
          </div>
        </div>
        <footer className="how-foot">
          <dl className="how-controls">{CONTROLS.map(([k, d]) => <div key={k}><dt>{k}</dt><dd>{d}</dd></div>)}</dl>
          <div className="row">
            <button className="btn" onClick={() => go(ch - 1)} disabled={ch === 0}>← Back</button>
            {!last ? <button className="btn primary" onClick={() => go(ch + 1)}>Next: {CHAPTERS[ch + 1].title} →</button>
              : onTitle ? <button className="btn primary" onClick={() => { close(); void start({ tutorial: true }); }}>Try it in the tutorial</button>
                : <button className="btn primary" onClick={close}>Back to the job</button>}
          </div>
        </footer>
      </div>
    </div>
  );
}
