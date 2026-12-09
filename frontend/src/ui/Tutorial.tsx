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
  // an open panel shows the step itself (CoachInline), so the card never covers what it points at
  const panel = useGame(s => s.planOpen || s.mapOpen || s.lockOpen !== null || s.dialog !== null || s.casebookOpen);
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
  if (!tutorial || phase === 'start' || cutscene || panel) return null;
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

/** The current training step, inside an open panel. */
export function CoachInline() {
  const tutorial = useGame(s => s.tutorial);
  const step = useGame(s => s.tutStep);
  const cur = TUTORIAL[step];
  if (!tutorial || !cur) return null;
  return (
    <div className="coach-inline" key={step}>
      <small>Training · step {step + 1} of {TUTORIAL.length} · {cur.title}</small>
      <p>{cur.text}</p>
    </div>
  );
}
