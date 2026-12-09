// The scanner's radar: while the distance is computed on ciphertext a sweep turns over the quarter's grid; when
// the answer is decrypted the band of blocks it allows lights up, the targets outside it are crossed off, and a
// stamp says how many suspects that scan removed.
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { scanBand, vaultStatus } from '../game/clues';
import type { Heat } from '../game/logic';
import { COLS, VAULTS, cname } from '../game/world';

const SAYS: Record<Heat, string> = { NEAR: 'Gold within 3 blocks', FAR: 'Gold 4 or more blocks away' };
const CELL = 30, PAD = 18;

export function ScanRadar() {
  const [scan, setScan] = useState<{ r: number; c: number; result?: Heat; at: number } | null>(null);
  const pings = useGame(s => s.pings), intel = useGame(s => s.intel), news = useGame(s => s.lastClue);

  useEffect(() => {
    let hide: ReturnType<typeof setTimeout> | undefined;
    const start = (e: Event) => { clearTimeout(hide); const d = (e as CustomEvent<{ r: number; c: number }>).detail; setScan({ ...d, at: performance.now() }); };
    const result = (e: Event) => {
      const res = (e as CustomEvent<Heat>).detail;
      setScan(s => (s ? { ...s, result: res, at: performance.now() } : s));
      hide = setTimeout(() => setScan(null), 4200);
    };
    const reset = () => setScan(null);
    addEventListener('heist:ping-start', start); addEventListener('heist:ping-result', result); addEventListener('heist:reset', reset);
    return () => { clearTimeout(hide); removeEventListener('heist:ping-start', start); removeEventListener('heist:ping-result', result); removeEventListener('heist:reset', reset); };
  }, []);
  useEffect(() => { document.body.classList.toggle('radar-on', !!scan); }, [scan]);
  if (!scan) return null;

  const band = scan.result ? new Set(scanBand(scan.r, scan.c, scan.result)) : null;
  const size = CELL * 8 + PAD * 2;
  const cx = PAD + scan.c * CELL + CELL / 2, cy = PAD + scan.r * CELL + CELL / 2;
  return (
    <div className={`scanradar ${scan.result ?? 'pending'}`} role="status" aria-live="polite">
      <svg viewBox={`0 0 ${size} ${size}`} className="radar-grid" aria-hidden>
        <defs>
          <clipPath id="radar-clip"><rect x={PAD} y={PAD} width={CELL * 8} height={CELL * 8} rx="6" /></clipPath>
          <radialGradient id="radar-sweep" cx="0" cy="0" r="1">
            <stop offset="0" stopColor="#9ec5ff" stopOpacity=".55" /><stop offset="1" stopColor="#9ec5ff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x={PAD} y={PAD} width={CELL * 8} height={CELL * 8} rx="6" className="radar-bg" />
        <g clipPath="url(#radar-clip)">
          {Array.from({ length: 64 }, (_, i) => {
            const r = i >> 3, c = i & 7;
            return <rect key={i} x={PAD + c * CELL + 1} y={PAD + r * CELL + 1} width={CELL - 2} height={CELL - 2} rx="3"
              className={`rc ${band ? (band.has(i) ? 'in' : 'out') : ''}`} style={band ? { animationDelay: `${(Math.abs(r - scan.r) + Math.abs(c - scan.c)) * 45}ms` } : undefined} />;
          })}
          {!scan.result && (
            // the sweep: a fan turning about your cell while the contract works on ciphertext
            <g className="radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
              <path d={`M${cx},${cy} L${cx + 300},${cy} A300,300 0 0,0 ${cx + 300 * Math.cos(-0.7)},${cy + 300 * Math.sin(-0.7)} Z`} fill="url(#radar-sweep)" />
            </g>
          )}
        </g>
        {VAULTS.map((v, i) => {
          const st = vaultStatus(i, pings, intel);
          return (
            <g key={v.short} className={`rv ${st.possible ? 'live' : 'dead'}`} transform={`translate(${PAD + v.c * CELL + CELL / 2} ${PAD + v.r * CELL + CELL / 2})`}>
              <rect x="-7" y="-7" width="14" height="14" rx="2" style={{ fill: v.neon }} />
              {!st.possible && <path d="M-9,-9 L9,9 M9,-9 L-9,9" className="rx" />}
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r="6" className="radar-you" />
        <circle cx={cx} cy={cy} r="6" className="radar-you-ring" />
        {COLS.split('').map((l, c) => <text key={l} x={PAD + c * CELL + CELL / 2} y={PAD - 5} className="radar-lbl">{l}</text>)}
        {Array.from({ length: 8 }, (_, r) => <text key={r} x={PAD - 8} y={PAD + r * CELL + CELL / 2 + 4} className="radar-lbl">{r + 1}</text>)}
      </svg>
      <div className="radar-read">
        {scan.result ? (
          <>
            <b className="radar-stamp">{scan.result}</b>
            <span>{SAYS[scan.result]} of {cname(scan.r, scan.c)}</span>
            {news && news.kind === 'scan' && (
              <em>{news.ruledOut ? `Ruled out ${news.ruledOut} target${news.ruledOut === 1 ? '' : 's'}` : 'No target ruled out'} · {news.left} of 8 left</em>
            )}
          </>
        ) : (
          <>
            <b className="radar-stamp">Scanning</b>
            <span>Distance to the gold, computed on ciphertext</span>
            <em>Only you can decrypt the answer</em>
          </>
        )}
      </div>
    </div>
  );
}
