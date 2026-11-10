import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { LINES, lineAt, prologue } from '../game/prologue';

/** Letterbox, title cards and subtitles for the bridge briefing, with a skip button. */
export function PrologueOverlay() {
  const show = useGame(s => s.camMode === 'prologue');
  const endPrologue = useGame(s => s.endPrologue);
  const box = useRef<HTMLDivElement>(null), who = useRef<HTMLElement>(null), text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!show) return;
    let raf = 0, last = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const i = lineAt(prologue.t);
      if (i === last || !box.current || !who.current || !text.current) return;
      last = i;
      const l = LINES[i];
      box.current.className = `pro-line ${l.who ? 'speech' : 'card'}`;
      who.current.textContent = l.who ?? '';
      text.current.textContent = l.text;
      box.current.style.animation = 'none'; void box.current.offsetWidth; box.current.style.animation = '';
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [show]);
  if (!show) return null;
  return (
    <div className="cutscene prologue" aria-live="polite">
      <i className="bar top" /><i className="bar bottom" />
      <div ref={box} className="pro-line"><b ref={who} /><p ref={text} /></div>
      <button className="pro-skip" onClick={() => void endPrologue()}>Skip <kbd>Enter</kbd></button>
    </div>
  );
}
