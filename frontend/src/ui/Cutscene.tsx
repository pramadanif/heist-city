import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { VAULTS } from '../game/world';

/** Letterbox bars and captions over the heist cutscene. */
export function CutsceneOverlay() {
  const show = useGame(s => s.phase === 'reveal' && s.camMode === 'heist');
  const rev = useGame(s => s.revealed);
  const kicker = useRef<HTMLElement>(null), title = useRef<HTMLElement>(null), sub = useRef<HTMLParagraphElement>(null), box = useRef<HTMLDivElement>(null);
  // world-space labels (pings, informants) would float over the shots
  useEffect(() => { document.body.classList.toggle('cutscene-on', show); return () => document.body.classList.remove('cutscene-on'); }, [show]);
  useEffect(() => {
    if (!show || !rev) return;
    const gold = rev.target === rev.gold, v = VAULTS[rev.target];
    const beats: [number, string, string, string][] = [
      [0.2, v.name, 'Cracking the door', 'Your encrypted plan picked this target. The lock opens for you alone.'],
      [2.4, gold ? 'Jackpot' : 'Nothing here', gold ? 'Gold secured' : 'Nothing in the safe', gold ? 'Eight bars into the boot. Now get out of the city.' : 'The gold was somewhere else. Get out before the police close in.'],
      [5.3, 'Getaway', 'Drive', 'The city now checks your encrypted route against the sealed roadblocks.'],
    ];
    let raf = 0, last = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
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
      <i className="bar top" /><i className="bar bottom" />
      <div className="cut-caption" ref={box}>
        <small ref={kicker} /><b ref={title} /><p ref={sub} />
      </div>
    </div>
  );
}
