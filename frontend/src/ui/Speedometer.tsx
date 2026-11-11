import { useEffect, useRef } from 'react';
import { rt } from '../game/runtime';

const MAX = 140; // km/h at the end of the dial

/** Analog dial with a digital readout, shown only while driving. Updated straight from the runtime, no React renders. */
export function Speedometer() {
  const root = useRef<HTMLDivElement>(null), needle = useRef<SVGLineElement>(null), num = useRef<HTMLSpanElement>(null), arc = useRef<SVGPathElement>(null), gear = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, shown = false, kmh = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const drive = rt.mode === 'drive';
      if (drive !== shown && root.current) { root.current.classList.toggle('on', drive); shown = drive; }
      if (!drive) return;
      kmh += (Math.abs(rt.cv) * 3.6 - kmh) * 0.25;
      const k = Math.min(1, kmh / MAX), a = -135 + k * 270;
      needle.current?.setAttribute('transform', `rotate(${a} 60 60)`);
      if (num.current) num.current.textContent = String(Math.round(kmh));
      if (gear.current) gear.current.textContent = rt.cv < -0.3 ? 'R' : kmh < 1 ? 'N' : 'D';
      if (arc.current) arc.current.style.strokeDashoffset = String(283 * 0.75 * (1 - k));
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  const ticks = Array.from({ length: 15 }, (_, i) => -135 + i * (270 / 14));
  return (
    <div className="speedo" ref={root} aria-hidden>
      <svg viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="45" className="speedo-track" strokeDasharray="212 283" transform="rotate(135 60 60)" />
        <path ref={arc} d="M60 15 a45 45 0 1 1 -0.01 0" className="speedo-fill" strokeDasharray="212 283" transform="rotate(-135 60 60)" />
        {ticks.map((t, i) => (
          <line key={i} x1="60" y1={i % 2 ? 22 : 19} x2="60" y2="26" className="speedo-tick" transform={`rotate(${t} 60 60)`} />
        ))}
        {[0, 20, 40, 60, 80, 100, 120, 140].map(v => {
          const t = (-135 + (v / MAX) * 270) * Math.PI / 180;
          return <text key={v} x={60 + Math.sin(t) * 31} y={60 - Math.cos(t) * 31 + 3} className="speedo-num">{v}</text>;
        })}
        <line ref={needle} x1="60" y1="60" x2="60" y2="20" className="speedo-needle" transform="rotate(-135 60 60)" />
        <circle cx="60" cy="60" r="4" className="speedo-hub" />
      </svg>
      <div className="speedo-read"><span ref={num}>0</span><small>km/h</small><span className="speedo-gear" ref={gear}>N</span></div>
    </div>
  );
}
