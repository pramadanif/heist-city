import { useEffect } from 'react';
import { useGame } from '../game/store';
import { TUTORIAL } from '../game/tutorial';
import { sfx } from '../game/sfx';

/** The objective card for the guided heist; advances itself as each step's condition comes true. */
export function TutorialCoach() {
  const tutorial = useGame(s => s.tutorial);
  const step = useGame(s => s.tutStep);
  const phase = useGame(s => s.phase);
  const cutscene = useGame(s => (s.camMode === 'heist' || s.camMode === 'chase'));
  useEffect(() => {
    if (!tutorial) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = useGame.getState(), cur = TUTORIAL[s.tutStep];
      if (cur && cur.done(s)) { s.set({ tutStep: s.tutStep + 1 }); sfx.decrypt(); }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [tutorial]);
  if (!tutorial || phase === 'start' || cutscene) return null;
  const cur = TUTORIAL[step];
  if (!cur) return (
    <div className="coach done">
      <small>Training complete</small>
      <b>You pulled it off</b>
      <p>That is the whole loop: sealed secrets, private questions, an encrypted plan and a public reveal. A real heist puts the gold and the roadblocks anywhere.</p>
    </div>
  );
  return (
    <div className="coach" key={step}>
      <small>Training · step {step + 1} of {TUTORIAL.length}</small>
      <b>{cur.title}</b>
      <p>{cur.text}</p>
      {cur.keys && <span className="coach-key">{cur.keys}</span>}
    </div>
  );
}
