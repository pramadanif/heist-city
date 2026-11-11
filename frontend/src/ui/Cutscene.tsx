import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { VAULTS } from '../game/world';
import { REVEAL, cine } from '../game/reveal';
import { chasePlan, sampleAt } from '../game/chase';

/** Letterbox bars and captions over the heist cutscene. */
export function CutsceneOverlay() {
  const show = useGame(s => s.phase === 'reveal' && (s.camMode === 'heist' || s.camMode === 'chase'));
  const rev = useGame(s => s.revealed);
  const fx = useRef<HTMLDivElement>(null);
  const kicker = useRef<HTMLElement>(null), title = useRef<HTMLElement>(null), sub = useRef<HTMLParagraphElement>(null), box = useRef<HTMLDivElement>(null);
  // world-space labels (pings, informants) would float over the shots
  useEffect(() => { document.body.classList.toggle('cutscene-on', show); return () => document.body.classList.remove('cutscene-on'); }, [show]);
  useEffect(() => {
    if (!show || !rev) return;
    const gold = rev.target === rev.gold, v = VAULTS[rev.target], plan = chasePlan(rev);
    const beats: [number, string, string, string][] = [
      [0.2, v.name, 'Cracking the door', 'Your encrypted plan picked this target. The lock opens for you alone.'],
      [1.5, 'Alarm', 'The alarm is ringing', 'The whole quarter heard that. Grab what you can.'],
      [2.4, gold ? 'Jackpot' : 'Nothing here', gold ? 'Gold secured' : 'Nothing in the safe', gold ? 'Eight bars into the boot. Now get out of the city.' : 'The gold was somewhere else. Get out before the police close in.'],
      [5.3, 'Getaway', 'Floor it', 'The police are already coming. The city now checks your encrypted route against the sealed roadblocks.'],
      [REVEAL.heist + 0.4, 'Police', 'They’re on your tail', 'Sirens behind you. Only your encrypted route can get you out.'],
      [REVEAL.heist + Math.max(1.5, plan.arcAt - 0.6), 'The Étoile', 'Around the Arc', 'Sideways around the Arc de Triomphe, three cruisers in the mirror.'],
      [REVEAL.heist + plan.arcEndAt + 0.3, 'Your route', 'Run the plan', 'Out of the Étoile and onto the route you sealed onchain.'],
      rev.outcome === 'busted'
        ? [REVEAL.heist + REVEAL.chase - 2.6, 'Roadblock', 'Busted', 'Your route ran straight into a roadblock the police sealed before you started.']
        : [REVEAL.heist + (plan.gate ? sampleAt(plan, plan.gate.s).t : REVEAL.chase - 2.6), 'Clear road', 'You lost them', 'No roadblock on your route. The police stop at the city limit.'],
    ];
    let raf = 0, last = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      // speed lines and the slow-motion grade follow the chase cameras
      fx.current?.style.setProperty('--lines', cine.lines.toFixed(2));
      fx.current?.style.setProperty('--slow', (1 - cine.slow).toFixed(2));
      const i = beats.reduce((a, b, k) => (rt.revealT >= b[0] ? k : a), -1);
      if (i === last) return;
      last = i;
      if (!box.current || !kicker.current || !title.current || !sub.current) return;
      box.current.classList.toggle('on', i >= 0);
      box.current.classList.toggle('gold', i === 1 && gold);
      if (i < 0) return;
      kicker.current.textContent = beats[i][1]; title.current.textContent = beats[i][2]; sub.current.textContent = beats[i][3];
      box.current.style.animation = 'none'; void box.current.offsetWidth; box.current.style.animation = '';
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [show, rev]);
  if (!show) return null;
  return (
    <div className="cutscene" aria-live="polite">
      <div className="cut-fx" ref={fx}><i className="speedlines" /><i className="slowmo" /></div>
      <i className="bar top" /><i className="bar bottom" />
      <div className="cut-caption" ref={box}>
        <small ref={kicker} /><b ref={title} /><p ref={sub} />
      </div>
    </div>
  );
}

/** During the getaway cinematics and the reveal: skip straight to the result. */
export function SkipReveal() {
  const show = useGame(s => s.phase === 'reveal');
  const skip = useGame(s => s.skipReveal);
  if (!show) return null;
  return <button className="skip-reveal" onClick={skip}>Skip to result <kbd>Enter</kbd></button>;
}
