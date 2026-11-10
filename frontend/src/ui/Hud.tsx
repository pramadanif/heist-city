import { useEffect, useRef, useState } from 'react';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { doAction } from '../game/actions';
import { input } from '../game/input';
import { sfx } from '../game/sfx';
import { short } from '../web3/heistClient';
import { Minimap } from './Minimap';
import { LockIcon, RadarIcon, SirenIcon } from './icons';

function Clock() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = Math.ceil(rt.timeLeft), s = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      if (s !== last && ref.current) { ref.current.textContent = s; ref.current.classList.toggle('low', t <= 30); last = s; }
      if (t === 0 && useGame.getState().phase === 'explore' && !useGame.getState().planOpen) {
        useGame.getState().showToast('Time is up. Commit your plan now.');
        useGame.getState().openPlan();
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div className="clock" ref={ref}>05:00</div>;
}

function Scramble({ text, active }: { text: string; active: boolean }) {
  const [shown, setShown] = useState('••••');
  useEffect(() => {
    if (!active) { setShown('••••'); return; }
    const chars = '0123456789abcdef#%&$@';
    const t0 = performance.now(); let raf = 0;
    const step = () => {
      const p = Math.min(1, (performance.now() - t0) / 650), n = Math.floor(p * text.length);
      let s = text.slice(0, n);
      for (let i = n; i < text.length; i++) s += chars[(Math.random() * chars.length) | 0];
      setShown(s);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, [text, active]);
  return <>{shown}</>;
}

export function Stepper() {
  const view = useGame(s => s.stepper);
  if (!view) return null;
  return (
    <div className="stepper panel" role="status" aria-live="polite">
      <div className="st-title"><LockIcon /> {view.title}</div>
      <ol>
        {view.steps.map((s, i) => (
          <li key={i} className={s.state}>
            <span className="dot" />
            <span>{s.l}{s.d && <span className="d">{s.d}</span>}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TouchPad() {
  const stickRef = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stickRef.current; if (!el) return;
    let id: number | null = null;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
      const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      input.stick.x = dx; input.stick.y = -dy;
      if (knob.current) knob.current.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
    };
    const down = (e: PointerEvent) => { id = e.pointerId; el.setPointerCapture(id); move(e); };
    const up = () => { id = null; input.stick.x = 0; input.stick.y = 0; if (knob.current) knob.current.style.transform = ''; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);
  return <div className="stick" ref={stickRef} aria-label="Move"><div className="knob" ref={knob} /></div>;
}

export function Hud() {
  const g = useGame();
  const touch = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (g.phase === 'start') return null;
  const pingsLeft = 3 - g.pings.length;
  const tips = g.pings.length + g.intel.length;
  const [key, label] = g.prompt?.split('|') ?? [];
  return (
    <div className="hud">
      <div className="hud-tr">
        <Clock />
        <div className="money">€{g.cash.toLocaleString('en-US')}</div>
        <div className="heat" title="Public transaction count. The cop can see that you acted, never what you asked.">
          {[0, 1, 2, 3, 4].map(i => <SirenIcon key={i} on={i < g.heat} />)}
        </div>
      </div>
      <button className="gadget" onClick={() => doAction('KeyQ')} disabled={pingsLeft <= 0 || g.phase !== 'explore'} aria-label="Scanner ping">
        <RadarIcon />
        <span className="pips">{[0, 1, 2].map(i => <i key={i} className={i < pingsLeft ? 'on' : ''} />)}</span>
        <kbd>Q</kbd>
      </button>
      <button className="quality" onClick={() => g.setQuality(g.quality === 'low' ? 'medium' : g.quality === 'medium' ? 'high' : 'low')} title="Graphics quality">
        Graphics: {g.quality === 'low' ? 'Low' : g.quality === 'medium' ? 'Medium' : 'High'}
      </button>
      <button className="wallet" onClick={() => { const m = !g.muted; sfx.setMuted(m); g.set({ muted: m }); }} title="Toggle sound">
        <i /> 0x7A3c…9F21 · Sepolia {g.muted ? '· muted' : ''}
      </button>

      <div className="hud-bl">
        <Minimap />
        <div className="intel-line"><LockIcon /> Intel: {tips} encrypted tip{tips === 1 ? '' : 's'}</div>
      </div>

      <aside className="intel panel">
        <div className="sealed">
          <div><span>Gold vault</span><span className="h">{g.sealed ? <><LockIcon /> {short(g.client.handles.gold)}</> : 'sealing…'}</span></div>
          <div><span>3 roadblocks</span><span className="h">{g.sealed ? <><LockIcon /> {short(g.client.handles.roadblocks[0])} +2</> : 'sealing…'}</span></div>
        </div>
        <ol>
          {g.log.length === 0 && <li className="empty">Ping a block or talk to an informant. Only you can read the answers.</li>}
          {g.log.map(e => (
            <li key={e.id}>
              <span className="lk"><LockIcon open={e.revealed} /></span>
              <span><b>{e.title}</b><span className={`val ${e.revealed ? e.tone : 'masked'}`}><Scramble text={e.value} active={e.revealed} /></span></span>
            </li>
          ))}
        </ol>
      </aside>

      {label && g.phase === 'explore' && !g.planOpen && !g.dialog && (
        <button className="prompt" onClick={() => doAction(`Key${key}`)}><kbd>{key}</kbd>{label}</button>
      )}
      {g.toast && <div className="toast panel">{g.toast}</div>}

      <button className="crack" onClick={() => doAction('KeyM')} disabled={g.phase !== 'explore'}>
        Crack Vault <span className="crack-lock"><LockIcon /></span>
      </button>

      {touch && g.phase === 'explore' && <TouchPad />}
      {touch && g.phase === 'explore' && (
        <button className="touch-f" onClick={() => doAction('KeyF')}>Car</button>
      )}
    </div>
  );
}
