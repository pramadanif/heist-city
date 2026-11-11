import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { LINES, VOICE, lineAt, prologue } from '../game/prologue';
import { duckMusic, play } from '../game/audio';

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
      speak(i);
      box.current.className = `pro-line ${l.who ? 'speech' : 'card'}`;
      who.current.textContent = l.who ?? '';
      text.current.textContent = l.text;
      box.current.style.animation = 'none'; void box.current.offsetWidth; box.current.style.animation = '';
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [show]);
  useEffect(() => () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); }, [show]); // stop talking when skipped
  if (!show) return null;
  return (
    <div className="cutscene prologue" aria-live="polite">
      <i className="bar top" /><i className="bar bottom" />
      <div ref={box} className="pro-line"><b ref={who} /><p ref={text} /></div>
      <button className="pro-skip" onClick={() => void endPrologue()}>Skip <kbd>Enter</kbd></button>
    </div>
  );
}

/**
 * Speaks a dialogue line: the recorded ElevenLabs clip when it exists, otherwise the browser's own voices, a
 * different one (and pitch) for each speaker. Music dips under speech.
 */
function speak(i: number) {
  const l = LINES[i];
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) speechSynthesis.cancel();
  if (!l?.who) { duckMusic(1, 0.8); return; }
  duckMusic(0.35, 0.3);
  setTimeout(() => duckMusic(1, 0.8), l.dur * 1000);
  if (VOICE[i] && play(`line-${i}`, { vol: 1 })) return;
  if (!('speechSynthesis' in window)) return;
  const en = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  const rank = (v: SpeechSynthesisVoice) => (/natural|neural|premium|enhanced/i.test(v.name) ? 0 : /google|online/i.test(v.name) ? 1 : 2);
  const sorted = en.sort((a, b) => rank(a) - rank(b));
  const male = sorted.filter(v => /daniel|arthur|aaron|alex|fred|evan|nathan|tom|guy|ryan|davis|brian|george|male/i.test(v.name));
  const pool = male.length >= 2 ? male : sorted;
  const voice = l.who === 'THE BOSS' ? pool[0] : pool[1] ?? pool[0];
  const u = new SpeechSynthesisUtterance(l.text);
  if (voice) { u.voice = voice; u.lang = voice.lang; }
  // the Boss: lower and slower; the thief: lighter and quicker
  u.pitch = l.who === 'THE BOSS' ? 0.72 : 1.08; u.rate = l.who === 'THE BOSS' ? 0.92 : 1.05;
  speechSynthesis.speak(u);
}
