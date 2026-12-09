// The cast and set of the How to play scenes, drawn side-on in SVG: the thief, the police, the informants, their
// cars, roadblocks and a Paris street at night. Every actor is placed by its feet (or wheels) at (x, y).
import type { ReactNode } from 'react';

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
/** A value keyed over time: holds before the first key and after the last, eases between keys. */
export function key(t: number, pts: [number, number][]) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) { const [t0, v0] = pts[i - 1], [t1, v1] = pts[i]; return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0)); }
  }
  return pts[pts.length - 1][1];
}
/** Is the value keyed by `pts` still changing at t (someone walking, a car driving)? */
export const moving = (t: number, pts: [number, number][]) => pts.some(([t0, v0], i) => i > 0 && t > pts[i - 1][0] && t < t0 && v0 !== pts[i - 1][1]);
/** A ciphertext-looking handle that changes as the animation runs. */
export const hex = (seed: number, n = 4) => (((seed + 1) * 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, n);

export const W = 640, H = 400, WALK_Y = 318, ROAD_Y = 368;

type Kind = 'thief' | 'cop' | 'waitress' | 'boss';
const LOOK: Record<Kind, { body: string; dark: string; legs: string; skin: string }> = {
  thief: { body: '#2a3044', dark: '#1c2130', legs: '#353c50', skin: '#e0b48e' },
  cop: { body: '#1f3a6b', dark: '#152a50', legs: '#16243f', skin: '#c99872' },
  waitress: { body: '#4a2a2a', dark: '#361e1e', legs: '#2a1d1d', skin: '#f0c6a0' },
  boss: { body: '#3b3d44', dark: '#2a2c32', legs: '#22242a', skin: '#d6a47e' },
};

export type Pose = 'stand' | 'phone' | 'reach' | 'cheer' | 'hands-up';

/** A person, side-on and facing right (flip faces left). `step` drives the walk cycle while `walking`. */
export function Person({ x, y = WALK_Y, kind, walking = false, step = 0, flip = false, pose = 'stand', bag = false, s = 1.25 }:
  { x: number; y?: number; kind: Kind; walking?: boolean; step?: number; flip?: boolean; pose?: Pose; bag?: boolean; s?: number }) {
  const L = LOOK[kind];
  const sw = walking ? Math.sin(step * 10) * 26 : 0;
  const bob = walking ? Math.abs(Math.sin(step * 10)) * -1.6 : 0;
  const arm = pose === 'phone' ? -118 : pose === 'reach' ? -80 : pose === 'cheer' || pose === 'hands-up' ? -168 : sw;
  const back = pose === 'hands-up' ? -168 : pose === 'cheer' ? 20 : -sw;
  const legs = (a: number) => (
    <g transform={`translate(0 -31) rotate(${a})`}>
      <rect x="-3.6" y="0" width="7.2" height="29" rx="3.2" fill={L.legs} />
      <rect x="-4.2" y="26" width="11" height="5" rx="2" fill="#0b0d12" />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="0" cy="1" rx="15" ry="3.2" fill="rgba(0,0,0,.4)" />
      <g transform={`translate(0 ${bob})`}>
        {legs(-sw)}
        <g transform={`translate(-1 -53) rotate(${back})`}><rect x="-3" y="0" width="6.4" height="23" rx="3" fill={L.dark} /><circle cx="0" cy="23" r="3.4" fill={L.skin} /></g>
        {bag && <g transform="translate(-14 -50)"><rect x="-8" y="0" width="16" height="20" rx="5" fill="#5a3b22" /><rect x="-5" y="4" width="10" height="4" rx="1" fill="#ffcf4a" /></g>}
        {legs(sw)}
        <rect x="-10.5" y="-58" width="21" height="31" rx="8" fill={L.body} />
        {kind === 'waitress' && <rect x="-7" y="-46" width="14" height="20" rx="3" fill="#efe6d6" />}
        {kind === 'cop' && <><rect x="-10.5" y="-33" width="21" height="4" fill="#0b0d12" /><circle cx="5" cy="-49" r="2.4" fill="#ffcf4a" /></>}
        {kind === 'boss' && <rect x="-11.5" y="-58" width="23" height="40" rx="7" fill={L.body} />}
        <circle cx="1" cy="-67" r="9.5" fill={L.skin} />
        {kind === 'thief' && <><path d="M-9.5 -68 a10.5 10.5 0 0 1 21 0 z" fill="#0b0d12" /><rect x="-9.5" y="-69" width="20" height="4" fill="#0b0d12" /><rect x="-3" y="-67.5" width="14" height="4" rx="2" fill="#0b0d12" /><circle cx="7" cy="-65.6" r="1.2" fill="#fff" /></>}
        {kind === 'cop' && <><rect x="-9" y="-78" width="19" height="7" rx="2" fill="#16294a" /><rect x="3" y="-73" width="11" height="3" rx="1.5" fill="#0b0d12" /><circle cx="1" cy="-75" r="1.6" fill="#ffcf4a" /><circle cx="6" cy="-66" r="1.2" fill="#1b1b1b" /></>}
        {kind === 'waitress' && <><path d="M-9 -70 a10 10 0 0 1 19 -2 l-2 3 a9 9 0 0 0 -16 2 z" fill="#3a2418" /><circle cx="-9" cy="-72" r="4.5" fill="#3a2418" /><circle cx="6" cy="-66" r="1.2" fill="#1b1b1b" /></>}
        {kind === 'boss' && <><rect x="-12" y="-75" width="26" height="3" rx="1" fill="#15161a" /><rect x="-7" y="-84" width="16" height="10" rx="2" fill="#15161a" /><circle cx="6" cy="-66" r="1.2" fill="#1b1b1b" /></>}
        <g transform={`translate(2 -53) rotate(${arm})`}>
          <rect x="-3.2" y="0" width="6.4" height="23" rx="3" fill={L.body} stroke="rgba(255,255,255,.18)" strokeWidth=".8" />
          <circle cx="0" cy="23" r="3.6" fill={L.skin} />
          {pose === 'phone' && <rect x="-4" y="20" width="8" height="12" rx="1.5" fill="#0b0d12" stroke="#9ec5ff" strokeWidth="1.4" />}
        </g>
      </g>
    </g>
  );
}

/** The roof lights alternate red and blue. */
const flash = (t: number) => Math.floor(t * 7) % 2 === 0;

/** A police car, side-on, wheels on (x, y), facing right (flip faces left). */
export function CopCar({ x, y = ROAD_Y, t, flip = false, lights = true }: { x: number; y?: number; t: number; flip?: boolean; lights?: boolean }) {
  const red = flash(t);
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      {lights && <circle cx="0" cy="-48" r="44" fill={red ? 'rgba(229,83,61,.22)' : 'rgba(80,140,255,.22)'} />}
      <ellipse cx="0" cy="1" rx="52" ry="4" fill="rgba(0,0,0,.45)" />
      <path d="M-26 -28 L-15 -43 L17 -43 L29 -28 Z" fill="#eef0f4" />
      <path d="M-22 -29 L-13 -40 L0 -40 L0 -29 Z M3 -29 L3 -40 L15 -40 L24 -29 Z" fill="#33415e" />
      <rect x="-50" y="-29" width="100" height="20" rx="7" fill="#eef0f4" />
      <rect x="-50" y="-19" width="100" height="7" fill="#11141c" />
      <text x={flip ? 2 : -2} y="-21.5" className="ha-police" transform={flip ? 'scale(-1 1)' : undefined}>POLICE</text>
      <rect x="-9" y="-48" width="9" height="5" rx="1.5" fill={lights && red ? '#ff4a3a' : '#7a2a24'} />
      <rect x="0" y="-48" width="9" height="5" rx="1.5" fill={lights && !red ? '#4a8cff' : '#24365e'} />
      <rect x="44" y="-25" width="6" height="5" rx="1.5" fill="#fff6d0" />
      <rect x="-50" y="-25" width="4" height="5" rx="1" fill="#e5533d" />
      {[-30, 30].map(w => <g key={w}><circle cx={w} cy="-7" r="9" fill="#0b0d12" /><circle cx={w} cy="-7" r="3.5" fill="#8a909c" /></g>)}
    </g>
  );
}

/** The getaway car, side-on. `gold` shows bars in the open boot. */
export function Getaway({ x, y = ROAD_Y, gold = false, flip = false }: { x: number; y?: number; gold?: boolean; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <ellipse cx="0" cy="1" rx="52" ry="4" fill="rgba(0,0,0,.45)" />
      <path d="M-28 -27 L-14 -42 L16 -42 L31 -27 Z" fill="#232836" />
      <path d="M-24 -28 L-12 -39 L0 -39 L0 -28 Z M3 -28 L3 -39 L14 -39 L26 -28 Z" fill="#4b5a78" />
      <rect x="-50" y="-29" width="100" height="20" rx="7" fill="#232836" />
      <rect x="-50" y="-21" width="100" height="2.5" fill="#ffcf4a" />
      {gold && <g>{[-46, -40, -34].map(b => <rect key={b} x={b} y="-34" width="6" height="5" rx="1" fill="#ffcf4a" />)}</g>}
      <rect x="44" y="-25" width="6" height="5" rx="1.5" fill="#fff6d0" />
      {[-30, 30].map(w => <g key={w}><circle cx={w} cy="-7" r="9" fill="#0b0d12" /><circle cx={w} cy="-7" r="3.5" fill="#8a909c" /></g>)}
    </g>
  );
}

/** The armoured van that brings the gold in. */
export function Van({ x, y = ROAD_Y }: { x: number; y?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="1" rx="62" ry="4" fill="rgba(0,0,0,.45)" />
      <rect x="-60" y="-58" width="84" height="48" rx="4" fill="#5d6370" />
      <rect x="-56" y="-52" width="76" height="6" fill="#ffcf4a" />
      <text x="-18" y="-28" className="ha-van">GOLD</text>
      <path d="M24 -46 L44 -46 L58 -28 L58 -10 L24 -10 Z" fill="#6b7280" />
      <path d="M28 -43 L42 -43 L53 -29 L28 -29 Z" fill="#33415e" />
      <rect x="54" y="-22" width="5" height="5" rx="1.5" fill="#fff6d0" />
      {[-40, 38].map(w => <g key={w}><circle cx={w} cy="-7" r="10" fill="#0b0d12" /><circle cx={w} cy="-7" r="4" fill="#8a909c" /></g>)}
    </g>
  );
}

/** A police roadblock across the road. Hidden, it's only a dashed outline with a question mark. */
export function Barrier({ x, y = ROAD_Y + 2, t, hidden = false, pop = 0 }: { x: number; y?: number; t: number; hidden?: boolean; pop?: number }) {
  const sc = pop ? 0.4 + 0.6 * smooth(pop) + Math.sin(clamp01(pop) * Math.PI) * 0.15 : 1;
  if (hidden) return (
    <g transform={`translate(${x} ${y})`} className="ha-hidden">
      <rect x="-30" y="-26" width="60" height="22" rx="3" />
      <text x="0" y="-9">?</text>
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${sc})`}>
      <rect x="-24" y="-18" width="4" height="18" fill="#c9ced8" /><rect x="20" y="-18" width="4" height="18" fill="#c9ced8" />
      <rect x="-30" y="-26" width="60" height="10" rx="2" fill="#f2f2f2" />
      {[-26, -12, 2, 16].map(sx => <path key={sx} d={`M${sx} -26 l8 0 l-6 10 l-8 0 z`} fill="#e5533d" />)}
      <circle cx="-26" cy="-30" r="3.4" fill={flash(t) ? '#ffb43a' : '#6b4a1a'} />
      <circle cx="26" cy="-30" r="3.4" fill={!flash(t) ? '#ffb43a' : '#6b4a1a'} />
    </g>
  );
}

/** A speech or thought bubble; its tail points down at (x, y). */
export function Bubble({ x, y, w = 150, h = 40, children, think = false, dark = false }: { x: number; y: number; w?: number; h?: number; children: ReactNode; think?: boolean; dark?: boolean }) {
  const bx = Math.min(W - w - 6, Math.max(6, x - w / 2));
  return (
    <g className={`ha-bubble ${dark ? 'dark' : ''}`}>
      {think
        ? <><circle cx={x} cy={y - 5} r="3" /><circle cx={x + 4} cy={y - 13} r="5" /></>
        : <path d={`M${x - 7} ${y - 14} L${x} ${y} L${x + 7} ${y - 14} Z`} />}
      <rect x={bx} y={y - 14 - h - (think ? 6 : 0)} width={w} height={h} rx="8" />
      <foreignObject x={bx} y={y - 14 - h - (think ? 6 : 0)} width={w} height={h}>
        <div className="ha-bubble-text">{children}</div>
      </foreignObject>
    </g>
  );
}

/** A big phone held up to the camera: what only the player sees. */
export function PhoneCard({ x, y, w = 150, h = 210, title, children }: { x: number; y: number; w?: number; h?: number; title: string; children: ReactNode }) {
  return (
    <g className="ha-phone">
      <rect x={x} y={y} width={w} height={h} rx="16" />
      <rect x={x + 7} y={y + 7} width={w - 14} height={h - 14} rx="11" className="scr" />
      <foreignObject x={x + 7} y={y + 7} width={w - 14} height={h - 14}>
        <div className="ha-phone-screen"><small>{title}</small>{children}</div>
      </foreignObject>
    </g>
  );
}

/** "The chain": where encrypted values go to be computed on. */
export function Chain({ x, y, t, busy }: { x: number; y: number; t: number; busy: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} className="ha-chain">
      {[0, 1, 2].map(i => <rect key={i} x={-34 + i * 24} y={-10} width="20" height="20" rx="3" className={busy && Math.floor(t * 5) % 3 === i ? 'on' : ''} />)}
      <text y="26">Zama FHE · onchain</text>
    </g>
  );
}

const WINDOWS = [0.2, 0.5, 0.8];
/** A Haussmann block front with a shop sign. */
export function Building({ x, w = 124, h = 190, sign, locked = false, lit = 0.6, seed = 0, accent = '#ffcf4a', door = 'shop' }:
  { x: number; w?: number; h?: number; sign?: string; locked?: boolean; lit?: number; seed?: number; accent?: string; door?: 'shop' | 'vault' | 'none' }) {
  const top = WALK_Y - h;
  return (
    <g className="ha-bld">
      <path d={`M${x - 3} ${top + 4} L${x + 12} ${top - 22} L${x + w - 12} ${top - 22} L${x + w + 3} ${top + 4} Z`} fill="#262c3a" />
      {[0.25, 0.75].map(f => <rect key={f} x={x + w * f - 7} y={top - 16} width="14" height="14" rx="2" fill="#3a4152" />)}
      <rect x={x} y={top} width={w} height={h} fill="#4d4a52" />
      <rect x={x} y={top + 54} width={w} height="3" fill="#5d5a62" />
      {[0, 1].map(row => WINDOWS.map((f, i) => {
        const on = ((seed * 7 + row * 3 + i * 5) % 10) / 10 < lit;
        return <rect key={`${row}${i}`} x={x + w * f - 9} y={top + 14 + row * 48} width="18" height="28" rx="2" fill={on && !locked ? '#ffcf8a' : '#262b38'} opacity={on && !locked ? 0.85 : 1} />;
      }))}
      {sign && (
        <g>
          <rect x={x + 10} y={WALK_Y - 76} width={w - 20} height="18" rx="2" fill="#12151d" stroke={locked ? '#8fb4ee' : accent} strokeWidth="1.5" />
          <text x={x + w / 2} y={WALK_Y - 63} className="ha-sign" fill={locked ? '#8fb4ee' : accent}>{locked ? `0x${hex(seed + 11)}…` : sign}</text>
          {locked && <g transform={`translate(${x + w - 16} ${WALK_Y - 67})`}><path d="M-3 -1 V-4 a3 3 0 0 1 6 0 V-1" fill="none" stroke="#8fb4ee" strokeWidth="1.6" /><rect x="-4.5" y="-1" width="9" height="7" rx="1.5" fill="#8fb4ee" /></g>}
        </g>
      )}
      {door === 'shop' && <rect x={x + w / 2 - 13} y={WALK_Y - 52} width="26" height="52" rx="2" fill="#1a1e28" />}
      {door === 'vault' && <rect x={x + w / 2 - 16} y={WALK_Y - 56} width="32" height="56" rx="2" fill="#262b38" stroke="#8a909c" strokeWidth="2" />}
    </g>
  );
}

/** The street at night: sky, the Eiffel Tower far off, pavement and road. Children go between the set and the lamps. */
export function Street({ children, t = 0 }: { children?: ReactNode; t?: number }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ha" aria-hidden preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="ha-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#070b16" /><stop offset="1" stopColor="#1a2238" /></linearGradient>
        <radialGradient id="ha-lamp"><stop offset="0" stopColor="rgba(255,214,140,.55)" /><stop offset="1" stopColor="rgba(255,214,140,0)" /></radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#ha-sky)" />
      <circle cx="560" cy="52" r="16" fill="#f3ead2" opacity=".85" />
      <g fill="#20283c">
        <path d="M585 320 L600 200 L606 120 L609 70 L611 70 L614 120 L620 200 L635 320 Z" />
        <rect x="0" y="232" width={W} height="90" />
      </g>
      <circle cx="610" cy={68} r="2" fill={Math.floor(t * 2) % 2 ? '#ffcf4a' : '#a27a20'} />
      {children}
      <rect x="0" y={WALK_Y} width={W} height="16" fill="#4a4f5c" />
      <rect x="0" y={WALK_Y + 14} width={W} height="2" fill="#6c7280" />
      <rect x="0" y={WALK_Y + 16} width={W} height={H - WALK_Y - 16} fill="#22252e" />
      {Array.from({ length: 9 }, (_, i) => <rect key={i} x={i * 80 + 10} y={ROAD_Y - 18} width="40" height="3" fill="#8a8f9a" opacity=".6" />)}
    </svg>
  );
}

/** Things on the road (cars, roadblocks) must draw after the road, so scenes pass them separately. */
export function Scene({ set, road, over, t }: { set: ReactNode; road?: ReactNode; over?: ReactNode; t: number }) {
  return (
    <div className="ha-wrap">
      <Street t={t}>{set}</Street>
      <svg viewBox={`0 0 ${W} ${H}`} className="ha ha-top" aria-hidden preserveAspectRatio="xMidYMid slice">
        {road}
        {[90, 330, 570].map(lx => <g key={lx}><rect x={lx} y={WALK_Y - 110} width="3" height="110" fill="#1a1d24" /><circle cx={lx + 1.5} cy={WALK_Y - 112} r="5" fill="#ffe2a6" /><circle cx={lx + 1.5} cy={WALK_Y - 100} r="46" fill="url(#ha-lamp-top)" /></g>)}
        <defs><radialGradient id="ha-lamp-top"><stop offset="0" stopColor="rgba(255,214,140,.28)" /><stop offset="1" stopColor="rgba(255,214,140,0)" /></radialGradient></defs>
        {over}
      </svg>
    </div>
  );
}

/** A banner over the scene: the outcome, a stamp, the police reacting. */
export function Banner({ x, y, text, sub, kind = 'gold' }: { x: number; y: number; text: string; sub?: string; kind?: 'gold' | 'red' | 'blue' | 'white' }) {
  const w = Math.max(text.length * 13 + 24, (sub?.length ?? 0) * 6.2 + 24);
  return (
    <g className={`ha-banner ${kind}`} transform={`translate(${x} ${y})`}>
      <rect x={-w / 2} y="-22" width={w} height={sub ? 44 : 32} rx="3" />
      <text y="2" className="big">{text}</text>
      {sub && <text y="17" className="sub">{sub}</text>}
    </g>
  );
}
