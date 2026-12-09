import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { objective } from '../game/objective';
import { gps } from '../game/gps';
import { vaultFeasible } from '../game/logic';
import { VAULTS } from '../game/world';
import { SuspectStrip } from './Casebook';

const STAGES = ['Find the gold', 'Open the safe', 'Plan the getaway'];

/** Top-centre objective: where the job stands, what to do now and how far the gold line runs. */
export function ObjectiveBanner() {
  const g = useGame();
  const meters = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      // the satnav picks the nearest target every quarter second; mirror its choice and distance
      const s = !gps.path.length ? '' : gps.meters < 6 ? `${gps.place} · you are here` : `${gps.place} · ${Math.round(gps.meters / 5) * 5} m`;
      if (s !== last && meters.current) { meters.current.textContent = s; last = s; }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  const o = objective(g);
  if (!o || g.tutorial || g.timeUp || g.stepper || g.phoneOpen || g.planOpen || g.mapOpen || g.dialog || g.lockOpen !== null || g.casebookOpen || g.camMode !== 'follow') return null;
  const stage = o.keys === 'M' ? 2 : o.title === 'Open the safe' ? 1 : 0;
  return (
    <div className="objective" role="status" aria-live="polite" key={o.title}>
      <ol className="obj-stages">
        {STAGES.map((s, i) => <li key={s} className={i < stage ? 'done' : i === stage ? 'now' : ''}>{s}</li>)}
      </ol>
      <div className="obj-main">
        <small>Objective</small>
        <b>{o.title}</b>
        {o.keys && <kbd>{o.keys}</kbd>}
      </div>
      <p>{o.hint}</p>
      {o.target && <div className="obj-where"><i /><span ref={meters} /></div>}
      <SuspectStrip />
      <div className="obj-left">Gold could be in <b>{VAULTS.filter((_, i) => vaultFeasible(i, g.pings, g.intel)).length}</b> of 8 targets · <b>{3 - g.pings.length}</b> scans · <b>{Math.min(2 - g.askedInformants.length, Math.floor(g.cash / 500))}</b> tips left</div>
    </div>
  );
}
