import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { routeValid } from '../game/logic';
import { doAction } from '../game/actions';
import { LockIcon } from './icons';

const STEP = 0.55; // seconds between incoming messages

/** The thief's phone: a message thread from the boss with the job, a live task list and a dock of working apps. */
export function Phone() {
  const g = useGame();
  const body = useRef<HTMLDivElement>(null);
  // follow the conversation like a chat app: keep the newest card in view as it arrives
  useEffect(() => {
    if (!g.phoneOpen) return;
    const ids = [0.9, 1.5, 2.1, 2.7].map(t => setTimeout(() => body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' }), t * 1000));
    return () => ids.forEach(clearTimeout);
  }, [g.phoneOpen]);
  if (!g.phoneOpen) return null;
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const tasks = [
    { t: 'Find the gold', d: 'Scan (Q) and pay informants (E)', ok: g.pings.length > 0 || g.intel.length > 0 },
    { t: 'Open the safe', d: 'At a target\'s door press E and guess its 3-digit code', ok: g.cracked.length > 0 },
    { t: 'Plan a getaway to an exit', d: 'Open the map (M), pick an opened target, draw a route', ok: routeValid(g.target, g.route) },
    { t: 'Pull the heist', d: 'Encrypt the plan and let the city decide', ok: g.phase !== 'explore' },
  ];
  const done = tasks.filter(t => t.ok).length;
  const msgs = g.tutorial ? [
    'Training run tonight. The gold is in the Cipher Bank, down by the river. Follow the gold line.',
    'On a real job the city seals the gold onchain, encrypted. Tonight is a drill, so it stays in your browser. Follow the steps on the right.',
  ] : [
    'The gold was moved tonight. It sits in one of eight targets in this quarter: a bank, a casino, shops, a hotel, a museum.',
    g.mode === 'onchain'
      ? 'The city sealed which one onchain, encrypted. The police set three roadblocks the same way. Nobody can read them, not even the cops.'
      : 'Practice run: the city keeps its secrets in your browser, same rules as the real job. Play onchain to have them sealed for real.',
    g.mode === 'onchain'
      ? 'Careful. Every scan and every tip is a public transaction. The police see you acted and seal another roadblock. Patrols too, if they catch you speeding.'
      : 'Careful. Every scan and every tip tips off the police, and they seal another roadblock. Patrols too, if they catch you speeding.',
    'Your scanner and my informants still work. Only you can read what they tell you. Don’t get caught.',
  ];
  const cardAt = 0.3 + msgs.length * STEP;
  const app = (fn: () => void) => () => { g.closePhone(); fn(); };
  return (
    <div className="phone-wrap" role="dialog" aria-label="Phone">
      <div className="phone">
        <span className="phone-btn vol-up" /><span className="phone-btn vol-down" /><span className="phone-btn power" />
        <div className="phone-screen">
          <div className="phone-status">
            <span>{time}</span>
            <span className="phone-island"><i /></span>
            <span className="phone-sys">
              <svg viewBox="0 0 18 12" aria-hidden><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5" width="3" height="7" rx="1" /><rect x="10" y="2.5" width="3" height="9.5" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" opacity=".35" /></svg>
              5G
              <span className="phone-batt"><i /></span>
            </span>
          </div>

          <div className="phone-head">
            <span className="phone-back" aria-hidden>‹</span>
            <span className="phone-avatar">TB</span>
            <div className="phone-who"><b>The Boss</b><small><LockIcon /> FHE · end-to-end encrypted</small></div>
          </div>

          <div className="phone-body" ref={body}>
            <div className="phone-day">Tonight</div>
            {msgs.map((m, i) => (
              <p key={i} className="bubble-in" style={{ animationDelay: `${0.3 + i * STEP}s` }}>
                {m}<time>{time}</time>
              </p>
            ))}
            <div className="typing" style={{ animationDelay: `0s, ${cardAt - 0.05}s` }}><i /><i /><i /></div>

            <div className="phone-job" style={{ animationDelay: `${cardAt}s` }}>
              <div className="job-top"><span>The job</span><em>{g.tutorial ? 'Training' : 'Solo heist'}</em></div>
              <div className="job-stats">
                <div><b>8</b><small>targets</small></div>
                <div><b>3+</b><small>roadblocks</small></div>
                <div><b>{g.tutorial ? '∞' : '5:00'}</b><small>clock</small></div>
              </div>
              <div className="job-seal"><LockIcon /> Gold and roadblocks sealed onchain</div>
            </div>

            <div className="phone-tasks" style={{ animationDelay: `${cardAt + 0.25}s` }}>
              <div className="tasks-top"><span>Tasks</span><em>{done}/{tasks.length}</em></div>
              <div className="tasks-bar"><i style={{ width: `${(done / tasks.length) * 100}%` }} /></div>
              {tasks.map(t => (
                <div key={t.t} className={`task ${t.ok ? 'ok' : ''}`}><i>{t.ok ? '✓' : ''}</i><span><b>{t.t}</b><em>{t.d}</em></span></div>
              ))}
            </div>
          </div>

          <nav className="phone-dock" aria-label="Phone apps">
            <button onClick={app(() => doAction('KeyQ'))}>
              <span className="app-ico scan"><svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="2" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" /></svg></span>
              Scanner
            </button>
            <button onClick={app(() => g.openPlan())}>
              <span className="app-ico plan"><svg viewBox="0 0 24 24" aria-hidden><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 10h16M10 4v16M14 14l3 3" /></svg></span>
              Planner
            </button>
            <button onClick={app(() => g.set({ howOpen: true }))}>
              <span className="app-ico guide"><svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17.5v.01" /></svg></span>
              Guide
            </button>
            <button className="on" aria-current="page">
              <span className="app-ico chat"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" /></svg></span>
              Messages
            </button>
          </nav>
          <button className="phone-close" onClick={g.closePhone}>Put phone away <kbd>Enter</kbd></button>
        </div>
      </div>
    </div>
  );
}
