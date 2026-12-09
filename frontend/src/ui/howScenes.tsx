// The How to play scenes with people in them: the gold arriving, a scan, an informant, a safe, and the three
// ways a heist can end. Each is a pure function of t (seconds into its loop), so it can be scrubbed and filmed.
import type { ReactNode } from 'react';
import { NEAR_BLOCKS, manh } from '../game/logic';
import { LOCK, lockFeedback, type Code, type Feedback } from '../game/lock';
import { VAULTS } from '../game/world';
import {
  Banner, Barrier, Bubble, Building, Chain, CopCar, Getaway, PhoneCard, Person, Scene, Van,
  clamp01, hex, key, moving, smooth, ROAD_Y, WALK_Y,
} from './howActors';

const arc = (p: number, x0: number, y0: number, x1: number, y1: number, lift = 40) =>
  ({ x: x0 + (x1 - x0) * p, y: y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * lift });

/** A packet of ciphertext flying between the phone and the chain. */
function Packet({ p, from, to, label }: { p: number; from: [number, number]; to: [number, number]; label: string }) {
  if (p <= 0 || p >= 1) return null;
  const { x, y } = arc(smooth(p), from[0], from[1], to[0], to[1], 30);
  return <g className="ha-packet" transform={`translate(${x} ${y})`}><rect x="-38" y="-9" width="76" height="16" rx="3" /><text y="3">{label}</text></g>;
}

// 1 · the job ------------------------------------------------------------------------------------------------
const STREET = [{ sign: 'HOTEL', seed: 1 }, { sign: 'BANK', seed: 2 }, { sign: 'CASINO', seed: 3 }, { sign: 'MUSEUM', seed: 4 }];
const bx = (i: number) => 14 + i * 140;
export function JobScene({ t }: { t: number }) {
  const van: [number, number][] = [[0, -90], [3, 362], [5.4, 362], [7, 780]];
  const sealed = t > 6;
  const cop: [number, number][] = [[6.6, 700], [7.8, 470], [8.2, 470], [9, 300], [9.4, 300], [10.8, 720]];
  const copX = key(t, cop);
  const rb = [{ x: 430, at: 8 }, { x: 262, at: 9.2 }];
  return (
    <Scene t={t}
      set={STREET.map((b, i) => <Building key={b.sign} x={bx(i)} sign={b.sign} seed={b.seed} locked={sealed} lit={sealed ? 0 : 0.6} />)}
      road={<>
        <Van x={key(t, van)} />
        {[0, 1, 2].map(i => {
          const p = clamp01((t - 3.3 - i * 0.45) / 0.7);
          if (p <= 0 || p >= 1) return null;
          const { x, y } = arc(p, 350, ROAD_Y - 40, bx(2) + 62, WALK_Y - 24, 46);
          return <rect key={i} x={x - 8} y={y - 4} width="16" height="8" rx="1.5" className="ha-bar" />;
        })}
        {rb.map(r => t > r.at && <Barrier key={r.x} x={r.x} t={t} hidden={t > 10.3} pop={t - r.at < 0.5 ? (t - r.at) / 0.5 : 0} />)}
        {t > 6.6 && t < 10.8 && <Person kind="cop" x={copX} walking={moving(t, cop)} step={t} flip={t < 9.4} pose={(t > 7.8 && t < 8.2) || (t > 9 && t < 9.4) ? 'reach' : 'stand'} />}
        {t > 9.8 && <><Person kind="boss" x={key(t, [[9.8, -40], [10.8, 70]])} walking={t < 10.8} step={t} /><Person kind="thief" x={key(t, [[9.8, -80], [10.8, 120]])} walking={t < 10.8} step={t} flip={t > 10.8} /></>}
      </>}
      over={<>
        {sealed && t < 9.6 && <Banner x={320} y={40} text="SEALED ONCHAIN" sub="every target looks the same" kind="blue" />}
        {t > 10.9 && <Bubble x={74} y={WALK_Y - 86} w={170} h={36}>Find the gold. Don't get caught.</Bubble>}
      </>}
    />
  );
}

// 2 · scan ---------------------------------------------------------------------------------------------------
const SCAN = { r: 4, c: 2 };
/** The quarter on the player's phone: the scan's zone and the targets it crossed off. */
function MiniMap({ zone, cross }: { zone: boolean; cross: boolean }) {
  return (
    <div className="ha-mini">
      {Array.from({ length: 64 }, (_, i) => {
        const r = i >> 3, c = i & 7, v = VAULTS.findIndex(x => x.r === r && x.c === c);
        const near = zone && manh(r, c, SCAN.r, SCAN.c) <= NEAR_BLOCKS;
        const out = cross && v >= 0 && manh(r, c, SCAN.r, SCAN.c) > NEAR_BLOCKS;
        return <i key={i} className={`${near ? 'near' : ''} ${v >= 0 ? 'v' : ''} ${out ? 'x' : ''} ${r === SCAN.r && c === SCAN.c ? 'you' : ''}`} />;
      })}
    </div>
  );
}
export function ScanScene({ t }: { t: number }) {
  const walk: [number, number][] = [[0, -40], [2.4, 250]];
  const tx = key(t, walk), phone: [number, number] = [tx + 16, WALK_Y - 98];
  const chain: [number, number] = [430, 70];
  const copCar: [number, number][] = [[9.4, 760], [10.8, 500]];
  return (
    <Scene t={t}
      set={<>{[0, 1, 2, 3].map(i => <Building key={i} x={bx(i)} seed={i + 5} lit={0.5} sign={i === 1 ? 'JEWELER' : undefined} />)}<Chain x={chain[0]} y={chain[1]} t={t} busy={t > 4.6 && t < 5.8} /></>}
      road={<>
        <Person kind="thief" x={tx} walking={moving(t, walk)} step={t} pose={t > 2.6 && t < 9 ? 'phone' : 'stand'} />
        {t > 2.8 && t < 4.6 && [0, 0.5, 1].map(d => {
          const p = clamp01((t - 2.8 - d * 0.45) / 1.2);
          return p > 0 && p < 1 && <circle key={d} cx={phone[0]} cy={phone[1]} r={8 + p * 90} className="ha-ring" style={{ opacity: 1 - p }} />;
        })}
        <Packet p={(t - 4) / 0.9} from={phone} to={chain} label={`C5 → 0x${hex(Math.floor(t * 6), 4)}`} />
        <Packet p={(t - 5.8) / 0.8} from={chain} to={phone} label={`ans 0x${hex(Math.floor(t * 6) + 9, 4)}`} />
        {t > 9.4 && <CopCar x={key(t, copCar)} t={t} flip />}
        {t > 11 && <Barrier x={420} t={t} pop={t - 11 < 0.5 ? (t - 11) / 0.5 : 0} />}
      </>}
      over={<>
        {t > 6.6 && t < 10.6 && (
          <PhoneCard x={18} y={22} w={170} h={250} title="Scanner · only you">
            <b className={`ha-near ${t > 6.9 ? 'on' : ''}`}>NEAR</b>
            <span>gold within {NEAR_BLOCKS} blocks</span>
            <MiniMap zone={t > 7.2} cross={t > 8} />
            {t > 8 && <em>3 of 8 targets left</em>}
          </PhoneCard>
        )}
        {t > 8.4 && (
          <g className="ha-police-view">
            <rect x="420" y="130" width="206" height="76" rx="6" />
            <text x="432" y="150" className="h">WHAT THE POLICE SEE</text>
            <text x="432" y="170">tx: scan() · 0x3f2a…</text>
            <text x="432" y="188">where? ████ answer? ████</text>
          </g>
        )}
        {t > 11.1 && <Banner x={420} y={262} text="+1 ROADBLOCK" kind="red" />}
      </>}
    />
  );
}

// 3 · informants ---------------------------------------------------------------------------------------------
export function InformantScene({ t }: { t: number }) {
  const walk: [number, number][] = [[0, -40], [2.4, 300]];
  const car: [number, number][] = [[7.6, -100], [9, 250], [9.8, 250], [11, 780]];
  const cx = key(t, car);
  const coin = clamp01((t - 2.6) / 0.7);
  const scrambled = `0x${hex(Math.floor(t * 9), 6)}`;
  return (
    <Scene t={t}
      set={<>
        <Building x={14} seed={8} lit={0.5} />
        <g className="ha-cafe">
          <rect x="160" y={WALK_Y - 190} width="300" height="190" fill="#4d4a52" />
          <rect x="176" y={WALK_Y - 118} width="268" height="22" rx="2" fill="#12151d" stroke="#ffcf4a" strokeWidth="1.5" />
          <text x="310" y={WALK_Y - 102} className="ha-sign" fill="#ffcf4a">HOMOMORPHIC CAFÉ</text>
          {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${170 + i * 28} ${WALK_Y - 92} l28 0 l-3 22 l-22 0 z`} fill={i % 2 ? '#efe6d6' : '#c2382a'} />)}
          <rect x="190" y={WALK_Y - 64} width="110" height="50" rx="2" fill="#ffcf8a" opacity=".7" />
          <rect x="330" y={WALK_Y - 60} width="28" height="60" fill="#1a1e28" />
          <rect x="226" y={WALK_Y - 26} width="36" height="4" fill="#2a2f3a" /><rect x="242" y={WALK_Y - 22} width="4" height="22" fill="#2a2f3a" />
        </g>
        <Building x={474} seed={9} lit={0.4} />
      </>}
      road={<>
        <Person kind="waitress" x={380} flip pose={t > 3.3 && t < 4 ? 'reach' : 'stand'} />
        <Person kind="thief" x={key(t, walk)} walking={moving(t, walk)} step={t} pose={t > 2.5 && t < 3.2 ? 'reach' : t > 5.4 && t < 9 ? 'phone' : 'stand'} />
        {coin > 0 && coin < 1 && (() => { const { x, y } = arc(coin, 312, WALK_Y - 60, 372, WALK_Y - 62, 30); return <g transform={`translate(${x} ${y})`} className="ha-coin"><circle r="9" /><text y="3">€</text></g>; })()}
        {t > 7.6 && t < 11 && <CopCar x={cx} t={t} lights={false} />}
        {t > 11.2 && <Barrier x={540} t={t} pop={t - 11.2 < 0.5 ? (t - 11.2) / 0.5 : 0} />}
      </>}
      over={<>
        {t > 1 && t < 2.8 && <Bubble x={380} y={WALK_Y - 84} w={190} h={36}>€500 and I tell you one thing.</Bubble>}
        {t > 3.5 && t < 9.5 && <Bubble x={380} y={WALK_Y - 84} w={170} h={40} dark><span className="ha-cipher">{scrambled}</span><small>encrypted yes or no</small></Bubble>}
        {t > 5.4 && t < 9.5 && (
          <PhoneCard x={18} y={20} w={170} h={150} title="Margot's tip · only you">
            <b className="ha-no">NO</b>
            <span>The gold is on the west side. East targets crossed off.</span>
          </PhoneCard>
        )}
        {t > 9 && t < 11 && <Bubble x={cx} y={ROAD_Y - 58} w={170} h={40} think>Paid €500. Answer: ????</Bubble>}
        {t > 11.3 && <Banner x={540} y={262} text="+1 ROADBLOCK" kind="red" />}
      </>}
    />
  );
}

// 4 · the safe -----------------------------------------------------------------------------------------------
export const CODE: Code = [2, 6, 4];
export const GUESSES: Code[] = [[1, 2, 3], [2, 4, 5], [2, 6, 4]];
export const FEEDBACK = GUESSES.map(g => lockFeedback(g, CODE));
export const G0 = 0.6, GSTEP = 3.6;
const OPEN_AT = G0 + (GUESSES.length - 1) * GSTEP + 2.2;
function Pegs({ f }: { f: Feedback }) {
  const pegs = [...Array(f.exact).fill('exact'), ...Array(f.near).fill('near')];
  while (pegs.length < LOCK.digits) pegs.push('none');
  return <span className="pegs">{pegs.map((p, i) => <i key={i} className={p} />)}</span>;
}
function SafePanel({ t }: { t: number }) {
  const cur = Math.min(GUESSES.length - 1, Math.max(0, Math.floor((t - G0) / GSTEP)));
  const s0 = G0 + cur * GSTEP;
  const typed = GUESSES[cur].filter((_, j) => t > s0 + j * 0.35);
  const checking = t > s0 + 1.2 && t < s0 + 2.2;
  const done = GUESSES.filter((_, k) => t > G0 + k * GSTEP + 2.2).length;
  const open = t > OPEN_AT;
  const pressed = GUESSES[cur].find((_, j) => t > s0 + j * 0.35 && t < s0 + j * 0.35 + 0.22);
  return (
    <div className={`how-safe ${open ? 'open' : ''}`}>
      <div className="how-dial">
        {Array.from({ length: LOCK.digits }, (_, i) => <span key={i} className={typed[i] && !open ? 'set' : ''}>{open ? '✓' : t < s0 ? '·' : typed[i] ?? '·'}</span>)}
      </div>
      <div className="how-status">{open ? 'Safe open!' : checking ? <><i className="spin" /> checking, encrypted…</> : `${LOCK.tries - done} tries left`}</div>
      <div className="how-keys">{Array.from({ length: LOCK.symbols }, (_, i) => <span key={i} className={pressed === i + 1 ? 'down' : ''}>{i + 1}</span>)}</div>
      <ol className="how-log">{GUESSES.map((g, k) => k < done && <li key={k}><span>{g.join(' ')}</span><Pegs f={FEEDBACK[k]} /></li>)}</ol>
    </div>
  );
}
export function SafeScene({ t }: { t: number }) {
  const open = smooth((t - OPEN_AT) / 0.8);
  const typing = GUESSES.some((_, k) => { const s0 = G0 + k * GSTEP; return t > s0 && t < s0 + 1.1; });
  const miss = GUESSES.findIndex((_, k) => { const a = G0 + k * GSTEP + 2.2; return k < GUESSES.length - 1 && t > a && t < a + 1.2; });
  const door = { x: 172, w: 52 };
  return (
    <div className="ha-wrap">
      <Scene t={t}
        set={<>
          <rect x="20" y={WALK_Y - 230} width="300" height="230" fill="#3c3a44" />
          <rect x="36" y={WALK_Y - 212} width="268" height="24" rx="2" fill="#12151d" stroke="#ffcf4a" strokeWidth="1.5" />
          <text x="170" y={WALK_Y - 195} className="ha-sign" fill="#ffcf4a">CIPHER BANK · VAULT</text>
          <rect x={door.x - 4} y={WALK_Y - 150} width={door.w * 2 + 8} height="150" fill="#1a1d26" />
          <g className="ha-gold-room" opacity={open}>{[0, 1, 2].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} x={door.x + 12 + c * 20} y={WALK_Y - 120 + r * 34} width="16" height="8" rx="1.5" className="ha-bar" />))}</g>
          <g transform={`translate(${door.x} ${WALK_Y - 150}) scale(${1 - open * 0.85} 1)`}>
            <rect width={door.w * 2} height="150" fill="#6b717e" stroke="#9aa1ad" strokeWidth="3" />
            <circle cx={door.w} cy="75" r="24" fill="none" stroke="#c9ced8" strokeWidth="5" />
            {[0, 60, 120].map(a => <rect key={a} x={door.w - 2} y="47" width="4" height="56" fill="#c9ced8" transform={`rotate(${a + (typing ? t * 90 : 0)} ${door.w} 75)`} />)}
          </g>
          <rect x="120" y={WALK_Y - 112} width="22" height="30" rx="3" fill="#12151d" stroke="#8fb4ee" strokeWidth="1.5" />
          {[0, 1, 2].map(r => [0, 1].map(c => <rect key={`${r}${c}`} x={124 + c * 8} y={WALK_Y - 107 + r * 8} width="6" height="5" rx="1" fill={typing && Math.floor(t * 8) % 6 === r * 2 + c ? '#fff' : '#3a4560'} />))}
          <circle cx="170" cy={WALK_Y - 170} r="7" fill={open > 0 ? '#ffcf4a' : '#3a2020'} />
        </>}
        road={<Person kind="thief" x={98} pose={open > 0.5 ? 'cheer' : typing ? 'reach' : 'stand'} />}
        over={<>
          {miss >= 0 && <Bubble x={98} y={WALK_Y - 86} w={120} h={30} think>Hmm… {FEEDBACK[miss].exact + FEEDBACK[miss].near} right</Bubble>}
          {open > 0.6 && <Banner x={170} y={52} text="SAFE OPEN" sub="this target can now be robbed" />}
        </>}
      />
      <div className="how-safe-panel"><SafePanel t={t} /></div>
    </div>
  );
}

// 6 · the verdict --------------------------------------------------------------------------------------------
export const ENDINGS = [
  { name: 'GETAWAY', stars: '★★', sub: '16 to 79 gold bars, only you see how many', checks: [true, true, true], kind: 'gold' as const },
  { name: 'WRONG DOOR', stars: '★', sub: 'a clean escape, but no gold', checks: [false, true, true], kind: 'white' as const },
  { name: 'BUSTED', stars: '', sub: 'your route crossed a roadblock', checks: [true, true, false], kind: 'red' as const },
];
export const SEG = 5.4;
const CHECKS = ['Right target', 'Safe open', 'Route clear'];
export function VerdictScene({ t }: { t: number }) {
  const n = Math.min(ENDINGS.length - 1, Math.floor(t / SEG)), u = t - n * SEG, e = ENDINGS[n];
  const drive: [number, number][] = n === 2 ? [[0, -90], [1.8, 300]] : [[0, -90], [4.4, 740]];
  const carX = key(u, drive);
  const shake = n === 2 && u > 1.8 && u < 2.3 ? Math.sin(u * 80) * 3 : 0;
  const cops: [number, number][] = [[2, 760], [3, 470]];
  return (
    <Scene t={t}
      set={[0, 1, 2, 3].map(i => <Building key={i} x={bx(i)} seed={i + 12} lit={0.5} sign={i === 0 ? (n === 1 ? 'HOTEL' : 'JEWELER') : undefined} />)}
      road={<>
        {n === 2 && <Barrier x={380} t={t} />}
        <g transform={`translate(${shake} 0)`}><Getaway x={carX} gold={n === 0} /></g>
        {n === 2 && u > 2 && <CopCar x={key(u, cops)} t={t} flip />}
        {n === 2 && u > 2.6 && <CopCar x={key(u, [[2.6, -120], [3.6, 100]])} t={t} />}
        {n === 2 && u > 3.2 && <><Person kind="thief" x={key(u, [[3.2, 280], [3.6, 222]])} y={ROAD_Y - 2} pose="hands-up" /><Person kind="cop" x={key(u, [[3.2, 140], [4, 172]])} y={ROAD_Y - 2} walking={u < 4} step={u} /></>}
        {n === 1 && u < 1.4 && <Person kind="thief" x={key(u, [[0, 76], [1.2, 150]])} walking step={u} />}
      </>}
      over={<>
        <foreignObject x="10" y="10" width="620" height="40">
          <div className="ha-checks">{CHECKS.map((c, i) => {
            const shown = u > 0.4 + i * 0.35;
            return <span key={c} className={shown ? (e.checks[i] ? 'yes' : 'no') : ''}>{c} {shown ? (e.checks[i] ? '✓' : '✗') : `0x${hex(i + Math.floor(t * 6), 3)}`}</span>;
          })}</div>
        </foreignObject>
        {n === 1 && u > 0.2 && u < 2.4 && <Bubble x={150} y={WALK_Y - 86} w={150} h={30} think>The safe was empty…</Bubble>}
        {u > (n === 2 ? 3 : 2.4) && <Banner x={320} y={96} text={`${e.name}${e.stars ? '  ' + e.stars : ''}`} sub={e.sub} kind={e.kind} />}
      </>}
    />
  );
}

export type SceneFn = (p: { t: number }) => ReactNode;
