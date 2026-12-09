import { useEffect, useRef, useState } from 'react';
import { useGame, type StepView } from '../game/store';
import { rt } from '../game/runtime';
import { doAction } from '../game/actions';
import { input } from '../game/input';
import { sfx } from '../game/sfx';
import { short } from '../web3/heistClient';
import { EXPLORER } from '../web3/realClient';
import { Minimap } from './Minimap';
import { ObjectiveBanner } from './Objective';
import { Speedometer } from './Speedometer';
import { ScanRadar } from './ScanRadar';
import { LockIcon, RadarIcon, SirenIcon } from './icons';

/** What the colours on the radar mean: scan results, then the map symbols. */
function MapKey() {
  return (
    <ul className="map-key" aria-label="Map legend">
      <li className="h">Scan areas</li>
      <li><i style={{ background: '#ff5d73' }} />Near <em>gold ≤ 3 blocks</em></li>
      <li><i style={{ background: '#7cc8ff' }} />Far <em>4+ blocks</em></li>
      <li className="h">Symbols</li>
      <li><i className="sq" />Target</li>
      <li><i className="dot" style={{ background: '#8fb4ee' }} />Exit</li>
      <li><i className="dot" style={{ background: '#ffe14d' }} />Informant</li>
      <li><i className="line" />Your route</li>
    </ul>
  );
}

function Clock() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = Math.ceil(rt.timeLeft), s = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      if (s !== last && ref.current) { ref.current.textContent = s; ref.current.classList.toggle('low', t <= 30); last = s; }
      const g = useGame.getState();
      if (t === 0 && g.phase === 'explore' && !g.planOpen && !g.timeUp && !g.tutorial) {
        // with an open safe there is still a heist to pull; without one the night is over
        if (g.cracked.length) { g.showToast('Time is up. Commit your plan now.'); g.openPlan(); }
        else g.set({ timeUp: true, lockOpen: null, casebookOpen: false, mapOpen: false, dialog: null, phoneOpen: false });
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
  const jobs = useGame(s => s.jobs);
  if (!jobs.length) return null;
  return <div className="steppers">{jobs.map(v => <StepJob key={v.id} view={v} />)}</div>;
}

function StepJob({ view }: { view: StepView }) {
  return (
    <div className="stepper panel" role="status" aria-live="polite">
      <div className="st-title"><LockIcon /> {view.title}</div>
      {view.steps.some(s => s.state === 'active' && (s.secs ?? 0) >= 45)
        ? <div className="st-paused">The network is busy right now. Still trying, your clock is paused.</div>
        : view.steps.some(s => s.state === 'active' && (s.secs ?? 0) >= 3) && <div className="st-paused">Clock paused while Zama computes on encrypted data</div>}
      <ol>
        {view.steps.map((s, i) => (
          <li key={i} className={s.state}>
            <span className="dot" />
            <span>{s.l}{s.d && <span className="d">{s.d}</span>}</span>
            {s.state === 'active' && s.secs !== undefined && s.secs > 0 && <span className="secs">{s.secs}s</span>}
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
  if (g.phase === 'start' || g.camMode === 'heist' || g.camMode === 'chase' || g.camMode === 'prologue') return null;
  const pingsLeft = 3 - g.pings.length;
  const tips = g.pings.length + g.intel.length;
  const [key, label] = g.prompt?.split('|') ?? [];
  return (
    <div className="hud">
      <ObjectiveBanner />
      <ScanRadar />
      <Speedometer />
      <div className="hud-tr">
        <Clock />
        <div className="money">€{g.cash.toLocaleString('en-US')}</div>
        {/* the police see every scan, tip and sighting on the public chain and seal one more roadblock each time */}
        <div className="heat" title="Roadblocks the police have sealed. They see that you acted, never what you learned. Every scan, tip or patrol sighting adds one.">
          <SirenIcon on /> <b key={g.roadblocks} className="rb-count">{g.roadblocks}</b> <span>roadblocks sealed</span>
        </div>
      </div>
      <button className="gadget" onClick={() => doAction('KeyQ')} disabled={pingsLeft <= 0 || g.phase !== 'explore'} aria-label="Scanner ping">
        <RadarIcon />
        <span className="pips">{[0, 1, 2].map(i => <i key={i} className={i < pingsLeft ? 'on' : ''} />)}</span>
        <kbd>Q</kbd>
        <span className="gadget-label">{pingsLeft} scan{pingsLeft === 1 ? '' : 's'} left · +1 roadblock each</span>
      </button>
      <button className="quality" onClick={() => g.setQuality(g.quality === 'low' ? 'medium' : g.quality === 'medium' ? 'high' : 'low')} title="Graphics quality">
        Graphics: {g.quality === 'low' ? 'Low' : g.quality === 'medium' ? 'Medium' : 'High'}
      </button>
      {g.mode === 'onchain' && g.player && !g.tutorial
        ? <a className="wallet" href={`${EXPLORER}/address/${g.player.address}`} target="_blank" rel="noreferrer" title="Your wallet on Sepolia: every move is a transaction you can open">
            <i /> {short(g.player.address)} · Sepolia{g.player.kind === 'burner' ? ' · burner' : ''}
          </a>
        : <span className="wallet practice" title="Practice: same rules, the secrets stay in your browser and nothing is sent onchain"><i /> Practice · offline</span>}
      <button className="sound" onClick={() => { const m = !g.muted; sfx.setMuted(m); g.set({ muted: m }); }} title="Toggle sound">
        Sound: {g.muted ? 'off' : 'on'}
      </button>
      {!g.sealed && g.chainError && g.phase === 'explore' && (
        <div className="chain-error panel" role="alert">
          <p>{g.chainError}</p>
          <button onClick={() => g.retrySeal()}>Try again</button>
        </div>
      )}

      <div className="hud-bl">
        <div className="radar-row"><Minimap /><MapKey /></div>
        <div className="intel-line"><LockIcon /> Intel: {tips} encrypted tip{tips === 1 ? '' : 's'}</div>
        <div className="hud-hints"><span><kbd>Q</kbd> scan</span><span><kbd>E</kbd> talk</span><span><kbd>F</kbd> car</span><span><kbd>C</kbd> casebook</span><span><kbd>M</kbd> map</span><span><kbd>P</kbd> phone</span><span><kbd>H</kbd> guide</span><span><kbd>Click</kbd> look</span></div>
      </div>

      <aside className="intel panel">
        <div className="sealed">
          <div><span>Gold target</span><span className="h">{g.sealed ? <><LockIcon /> {short(g.client.handles.gold)}</> : 'sealing…'}</span></div>
          <div><span>{g.roadblocks} roadblocks</span><span className="h">{g.sealed ? <><LockIcon /> {short(g.client.handles.roadblocks[0])} +{g.roadblocks - 1}</> : 'sealing…'}</span></div>
        </div>
        <ol>
          {g.log.length === 0 && <li className="empty">Scan a target (Q) or talk to an informant (E). Only you can read the answers.</li>}
          {g.log.map(e => (
            <li key={e.id}>
              <span className="lk"><LockIcon open={e.revealed} /></span>
              <span><b>{e.title}</b><span className={`val ${e.revealed ? e.tone : 'masked'}`}><Scramble text={e.value} active={e.revealed} /></span></span>
            </li>
          ))}
        </ol>
      </aside>

      {label && g.phase === 'explore' && !g.planOpen && !g.mapOpen && !g.dialog && (
        <button className="prompt" onClick={() => doAction(`Key${key}`)}><kbd>{key}</kbd>{label}</button>
      )}
      {g.toast && <div className="toast panel">{g.toast}</div>}

      <button className="crack" onClick={() => doAction('KeyM')} disabled={g.phase !== 'explore'}>
        Start heist <span className="crack-lock"><LockIcon /></span>
      </button>

      {touch && g.phase === 'explore' && <TouchPad />}
      {touch && g.phase === 'explore' && (
        <button className="touch-f" onClick={() => doAction('KeyF')}>Car</button>
      )}
    </div>
  );
}
