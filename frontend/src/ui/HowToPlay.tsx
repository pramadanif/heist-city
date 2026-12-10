// How to play: six short chapters, each a looping scene that acts the rule out with the thief, the informants and
// the police (howScenes.tsx), and the planner's own 8 × 8 board for the getaway. Numbers come from the game's
// rules (logic.ts, lock.ts, world.ts), so the guide can't drift from the game.
import { useEffect, useState, type ReactNode } from 'react';
import { useGame } from '../game/store';
import { MAX_ROUTE, NEAR_BLOCKS, manh } from '../game/logic';
import { LOCK } from '../game/lock';
import { COLS, EXITS, VAULTS } from '../game/world';
import { sfx } from '../game/sfx';
import { hex } from './howActors';
import { FEEDBACK, G0, GSTEP, GUESSES, InformantScene, JobScene, SEG, SafeScene, ScanScene, VerdictScene, type SceneFn } from './howScenes';

const S = 38, PAD = 22, SIDE = S * 8 + PAD * 2;
const X = (c: number) => PAD + c * S, Y = (r: number) => PAD + r * S;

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
        </g>
      ))}
      {children}
    </svg>
  );
}

/** A police car seen from above, its roof lights flashing; `guess` draws it faint, as a rumour. */
const TopCop = ({ cell, t, guess = false }: { cell: number; t: number; guess?: boolean }) => {
  const red = Math.floor(t * 7) % 2 === 0;
  return (
    <g transform={`translate(${X(cell & 7) + S / 2} ${Y(cell >> 3) + S / 2})`} opacity={guess ? 0.75 : 1}>
      <circle r="17" fill={red ? 'rgba(229,83,61,.3)' : 'rgba(80,140,255,.3)'} />
      <rect x="-8" y="-13" width="16" height="26" rx="4" fill="#eef0f4" />
      <rect x="-8" y="-4" width="16" height="7" fill="#11141c" />
      <rect x="-6" y="-2" width="6" height="3" fill={red ? '#ff4a3a' : '#7a2a24'} /><rect x="0" y="-2" width="6" height="3" fill={red ? '#24365e' : '#4a8cff'} />
    </g>
  );
};

/** The getaway car seen from above, pointing along `angle` (degrees, 0 = right). */
const TopCar = ({ x, y, angle }: { x: number; y: number; angle: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <rect x="-13" y="-7.5" width="26" height="15" rx="4" fill="#232836" stroke="#ffcf4a" strokeWidth="1.5" />
    <rect x="1" y="-5.5" width="7" height="11" rx="2" fill="#4b5a78" />
    <rect x="-10" y="-4" width="6" height="8" rx="1" fill="#ffcf4a" />
  </g>
);

const Pop = ({ children }: { children: ReactNode }) => <span className="how-pop commit">{children}</span>;

// 5 · the plan -----------------------------------------------------------------------------------------------
const PLAN_TARGET = 2; // Mirage Jewelers, D3
const ROUTE = [11, 3, 2, 1, 0]; // D2 → D1 → C1 → B1 → A1 (North Station)
const HOT_EXIT = 1; // Pip: "a roadblock next to the Ring Road"
const hot = (i: number) => manh(i >> 3, i & 7, EXITS[HOT_EXIT].r, EXITS[HOT_EXIT].c) <= 1;
const DRIVE = 9.6, CELL_T = 0.45;
function PlanStage({ t }: { t: number }) {
  const steps = ROUTE.filter((_, k) => t > 3 + k * 0.8).length;
  const enc = t > 7.6 && t < DRIVE;
  const v = VAULTS[PLAN_TARGET];
  const start = v.r * 8 + v.c;
  const end = steps ? ROUTE[steps - 1] : start;
  const next = (i: number) => steps < ROUTE.length && t > 2.8 && manh(i >> 3, i & 7, end >> 3, end & 7) === 1 && !ROUTE.slice(0, steps).includes(i);
  // the getaway drives the route, then off the map through the exit
  const path = [start, ...ROUTE].map(c => ({ x: X(c & 7) + S / 2, y: Y(c >> 3) + S / 2 }));
  path.push({ x: path[path.length - 1].x, y: path[path.length - 1].y - S * 1.2 });
  const d = (t - DRIVE) / CELL_T, k = Math.min(path.length - 2, Math.floor(d)), f = d - k;
  const car = d > 0 && d < path.length - 1 ? {
    x: path[k].x + (path[k + 1].x - path[k].x) * f, y: path[k].y + (path[k + 1].y - path[k].y) * f,
    a: Math.atan2(path[k + 1].y - path[k].y, path[k + 1].x - path[k].x) * 180 / Math.PI,
  } : null;
  return (<>
    <Board
      cell={i => [t > 1.5 && hot(i) ? 'risky' : '', ROUTE.indexOf(i) >= 0 && ROUTE.indexOf(i) < steps ? 'route' : next(i) ? 'next' : '', steps === ROUTE.length && i === 0 ? 'out' : ''].join(' ')}
      vault={i => (i === PLAN_TARGET ? 'target' : 'faint')}>
      {t > 1.5 && [EXITS[HOT_EXIT].r * 8 + EXITS[HOT_EXIT].c - 1, (EXITS[HOT_EXIT].r + 1) * 8 + EXITS[HOT_EXIT].c].map(c => <TopCop key={c} cell={c} t={t} guess />)}
      {ROUTE.slice(0, steps).map((c, k) => (
        <text key={c} className={`hb-step ${enc ? 'enc' : ''}`} x={X(c & 7) + S / 2} y={Y(c >> 3) + S / 2 + 4}>{enc ? hex(k + Math.floor(t * 4), 3) : k + 1}</text>
      ))}
      {t > 1.5 && (
        <g className="hb-note" transform={`translate(${X(EXITS[HOT_EXIT].c) + S - 2} ${Y(EXITS[HOT_EXIT].r + 2) + S / 2 + 3})`}>
          <text textAnchor="end">Pip: police at the Ring Road</text>
        </g>
      )}
      {car && <TopCar x={car.x} y={car.y} angle={car.a} />}
    </Board>
    {enc && <Pop>commitPlan: 1 target + {MAX_ROUTE} cells, all encrypted</Pop>}
    {t > DRIVE + CELL_T * (path.length - 1) && <Pop>Out by the North Station, clear of the police</Pop>}
  </>);
}

const peg = (k: number) => {
  const f = FEEDBACK[k], p: string[] = [];
  if (f.exact) p.push(`${f.exact} right place`);
  if (f.near) p.push(`${f.near} wrong place`);
  return p.join(' + ') || 'none in the code';
};
const meaning = (k: number) => {
  const f = FEEDBACK[k];
  return f.exact === LOCK.digits ? 'every digit right, the safe opens.'
    : f.exact && f.near ? 'one digit is right and in place, another is in the code but elsewhere.'
      : f.exact ? 'right digit, right place.'
        : f.near ? 'a digit is in the code, but in another place.'
          : 'none of these digits is in the code.';
};

interface Chapter { title: string; keys?: string; len: number; still: number; Stage: SceneFn; beats: [number, string][]; lead: string; points: ReactNode[]; tip?: string }

const CHAPTERS: Chapter[] = [
  {
    title: 'The job', len: 13, still: 11.5, Stage: JobScene,
    beats: [[0, 'An armoured van brings the gold into the quarter.'], [3.3, 'It goes into one of 8 targets. Which one is chosen onchain, encrypted.'], [6, 'Now every target looks the same. Nobody can tell which one holds the gold.'], [6.6, 'The police set roadblocks the same way: three to start.'], [10.3, 'Then they hide. You won\'t see them, and neither will anyone reading the chain.'], [10.9, 'The Boss: find the gold and get out.']],
    lead: 'One of 8 targets holds the gold. Find it, open its safe, and drive out through one of 4 exits before the 5:00 clock runs out.',
    points: [
      'The gold\'s target and 3 police roadblocks are picked by the contract and stay encrypted (Zama FHE). Reading the blockchain doesn\'t reveal them.',
      'You start with €1,500 for informants, 3 scans and a car.',
      'Every scan and tip is a public transaction. The police see that you acted, never what you learned, and seal one more roadblock each time.',
      'The loop: find the gold → open its safe → plan a way out → let the city decide.',
    ],
  },
  {
    title: 'Scan', keys: 'Q', len: 13, still: 9, Stage: ScanScene,
    beats: [[0, 'Walk anywhere in the city.'], [2.6, 'Press Q: the scanner pings from where you stand.'], [4, 'Your block leaves your phone encrypted. The contract measures the distance to the gold on ciphertext.'], [6.6, `Only your phone can decrypt the answer: NEAR, the gold is within ${NEAR_BLOCKS} blocks.`], [8.4, 'The police see that you scanned. Never where, never the answer.'], [11, 'But they react: one more roadblock.']],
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
    title: 'Informants', keys: 'E', len: 13, still: 7, Stage: InformantScene,
    beats: [[0, 'Walk up to an informant and press E.'], [2.5, 'Pay €500 for one yes-or-no question.'], [3.5, 'Her answer is computed on the encrypted city. Out loud it\'s just ciphertext.'], [5.4, 'Only your phone can decrypt it: NO, the gold is on the west side.'], [7.6, 'A patrol drives by. They saw you pay. They didn\'t hear a thing.'], [11.2, 'They react anyway: one more roadblock.']],
    lead: 'Three informants sell one encrypted yes-or-no answer each, for €500.',
    points: [
      <><b>Margot</b>, the waitress: is the gold on the east side (columns E to H)? Crosses off targets.</>,
      <><b>Didier</b>, the cab driver: is any roadblock in the north half (rows 1 to 4)? Marks streets risky or clear.</>,
      <><b>Pip</b>, the street kid: is there a roadblock next to the exit you name? Tells you which way out is hot.</>,
      '2 tips per job. Each tip adds 1 roadblock.',
    ],
  },
  {
    title: 'Open the safe', keys: 'E', len: 13.5, still: 12, Stage: SafeScene,
    beats: [
      [0, 'At the target\'s door, press E and guess its 3-digit code.'],
      ...GUESSES.map((g, k): [number, string] => [G0 + k * GSTEP + 2.2, `${g.join(' ')}: ${peg(k)}, ${meaning(k)}`]),
    ],
    lead: 'You can only rob a target whose safe you opened. Each guess tells you how close you are.',
    points: [
      `The code has ${LOCK.digits} digits, each 1 to ${LOCK.symbols}. Repeats are allowed.`,
      <><b className="v-exact">right place</b> a digit is right and where it belongs. <b className="v-near">wrong place</b> a digit is in the code, but elsewhere. An answer never says which digit.</>,
      `${LOCK.tries} tries. Miss them all and the alarm locks that safe for good and adds ${LOCK.alarmRoadblocks} roadblocks.`,
      'The code stays encrypted onchain, and only you see the answers. Not sure of the target? You can open more than one safe.',
    ],
    tip: 'Change one digit at a time. The safe panel dims digits that can\'t be in the code and shows what each wheel can still be.',
  },
  {
    title: 'Plan the getaway', keys: 'M', len: 13, still: 8, Stage: PlanStage,
    beats: [[0, 'Open the map (M), press Plan the heist and pick a target you opened.'], [1.5, 'Pip said the police are at the Ring Road: those streets are striped red.'], [2.8, 'Step cell by cell to an exit, away from them. No diagonals.'], [7.6, `Encrypt & go: target and route are encrypted, padded to ${MAX_ROUTE} cells.`], [DRIVE, 'If the route is clear, your getaway drives exactly this way out.']],
    lead: 'Draw your way out from the target to an exit, around the streets your tips marked risky.',
    points: [
      `Start on a cell next to the target, then step to a neighbouring cell until you reach an exit. Up to ${MAX_ROUTE} cells.`,
      'Roadblocks stay hidden. Striped red cells are risky per your tips; blue ones are clear.',
      `Encrypt & go sends the target and route encrypted, padded to ${MAX_ROUTE} cells so nobody learns how long your route is.`,
      'Plan before the clock hits 0:00.',
    ],
  },
  {
    title: 'The verdict', len: SEG * 3, still: SEG * 0.8, Stage: VerdictScene,
    beats: [[0, 'Getaway: right target, safe open, route clear. The bars ride in the boot.'], [SEG, 'Wrong door: you got out clean, but the gold was in another target.'], [SEG * 2, 'Busted: one roadblock on your route is enough.']],
    lead: 'The contract checks your encrypted plan without decrypting it, then reveals the whole round to everyone.',
    points: [
      <><b>Getaway</b>: right target, safe open and no roadblock on your route. You carry off 16 to 79 gold bars. Onchain they are paid in HeistGold, a confidential token only you can read.</>,
      <><b>Wrong door</b>: a clean escape, but the gold was elsewhere or the safe was shut.</>,
      <><b>Busted</b>: your route crossed a roadblock.</>,
      'Stars: ★ get away · ★★ with the gold · ★★★ with the gold and 2:00 or more left when you commit. Afterwards the gold, the roadblocks and your plan are public: press Verify to recompute the round yourself.',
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
            <div className={`how-anim ${c.Stage === PlanStage ? 'board' : ''}`}><c.Stage t={t} /></div>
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
