import { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { useGame } from '../game/store';

const TIPS = [
  'Which target holds the gold, and where the roadblocks are, is sealed onchain. Nobody can read them, not even the deployer.',
  'Scan with Q: near means the gold is within three blocks.',
  'An informant answers on encrypted data. The police see that you paid one, never what you were told.',
  'Your getaway route is encrypted in the browser before it leaves your machine.',
];

/** Covers the screen until every asset is downloaded and every shader is compiled, then fades out. */
export function LoadingScreen() {
  const { active, progress } = useProgress();
  const ready = useGame(s => s.ready);
  const set = useGame(s => s.set);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (ready && !active) { const t = setTimeout(() => setGone(true), 700); return () => clearTimeout(t); }
  }, [ready, active]);
  // the scene reports `ready` once it has rendered after the shader warm-up; this is only a safety net
  useEffect(() => { if (!active && progress === 100) { const t = setTimeout(() => set({ ready: true }), 15000); return () => clearTimeout(t); } }, [active, progress, set]);
  if (gone) return null;
  const pct = ready ? 100 : Math.min(99, progress);
  return (
    <div className={`loading ${ready && !active ? 'out' : ''}`} role="status" aria-live="polite" aria-label={`Loading ${pct.toFixed(0)}%`}>
      <div className="load-band"><i style={{ width: `${pct}%` }} /></div>
      <div className="load-siren" aria-hidden>
        <div className="load-lenses">
          <b className="lamp blue"><span /><i className="lit"><i className="load-flare" /><span /></i></b>
          <b className="lamp white"><span /></b>
          <b className="lamp red"><span /><i className="lit"><i className="load-flare" /><span /></i></b>
        </div>
      </div>
      <div className="load-text">{pct < 100 ? <>Loading<em /></> : 'Ready'}</div>
      <div className="load-pct">{pct.toFixed(0)}%</div>
      <p className="load-tip">{tip}</p>
      <div className="load-mark">Heist City</div>
    </div>
  );
}
