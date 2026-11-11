// Decides what is heard: which music plays for the current scene, the city and river beds, the car engine
// pitched to speed, footsteps, tyre squeal, the title-screen sirens, and the UI/phone blips.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGame } from '../game/store';
import { rt } from '../game/runtime';
import { Loop, SynthEngine, music } from '../game/audio';
import { sfx } from '../game/sfx';
import { tyres } from './Tyres';
import { cine } from '../game/reveal';
import { BRIDGE_Z } from './Landscape';
import { LINES, lineAt, prologue } from '../game/prologue';

export function AudioDirector() {
  const loops = useMemo(() => ({
    city: new Loop('city_night_ambience_loop', 'amb'), river: new Loop('river_water_loop', 'amb'),
    engine: new SynthEngine(), skid: new Loop('tire_skid', 'sfx'), siren: new Loop('police_siren_loop', 'sfx'),
  }), []);
  const step = useRef(0), tick = useRef(0), squeal = useRef(0);

  // UI: hover and click blips on every button; phone sounds when it slides up
  useEffect(() => {
    let last: Element | null = null;
    const over = (e: PointerEvent) => { const b = (e.target as Element).closest?.('button'); if (b && b !== last && !(b as HTMLButtonElement).disabled) sfx.hover(); last = b; };
    const click = (e: MouseEvent) => { if ((e.target as Element).closest?.('button')) sfx.click(); };
    addEventListener('pointerover', over); addEventListener('click', click, true);
    const unsub = useGame.subscribe((s, p) => {
      if (s.phoneOpen && !p.phoneOpen) { sfx.phoneOpen(); [0.35, 0.9, 1.45].forEach(t => setTimeout(sfx.message, t * 1000)); }
      if ((s.mapOpen && !p.mapOpen) || (s.planOpen && !p.planOpen)) sfx.whoosh();
    });
    return () => { removeEventListener('pointerover', over); removeEventListener('click', click, true); unsub(); };
  }, []);

  useFrame((_, dt) => {
    const g = useGame.getState();
    // music follows the scene; re-checked a few times a second so a track starts as soon as it has decoded
    tick.current -= dt;
    if (tick.current <= 0) {
      tick.current = 0.3;
      const calm = g.phoneOpen || g.mapOpen || g.planOpen || !!g.dialog || !!g.stepper;
      if (!g.ready) music(null);
      else if (g.phase === 'start') music('title_theme', 0.8);
      else if (g.camMode === 'prologue') music('briefing', 1);
      else if (g.camMode === 'heist' || g.phase === 'reveal') music('heist_action', 0.9);
      else if (g.phase === 'done') music(null);
      else music('explore_loop', calm ? 0.35 : 0.6);
    }
    const playing = g.phase === 'explore' && (g.camMode === 'follow' || g.camMode === 'phone');
    // beds: the river near the Seine and in the briefing, the city everywhere else
    const nearRiver = g.camMode === 'prologue' || (playing && rt.px < -30 && Math.abs(rt.pz - BRIDGE_Z) < 80);
    loops.river.set(nearRiver ? 0.7 : 0, 1, 1.5);
    loops.city.set(g.ready && g.phase !== 'done' ? (g.camMode === 'top' ? 0.25 : 0.6) : 0, 1, 1.5);
    // the chase on the title screen
    const convoy = g.camMode === 'prologue' && LINES[lineAt(prologue.t)]?.shot === 'convoy';
    loops.siren.set(convoy ? 0.4 : g.camMode === 'chase' ? 0.42 : g.camMode === 'heist' && rt.revealT > 6 ? 0.32 : g.phase === 'start' && g.ready ? 0.12 : 0, 1, 0.8);
    // engine pitched with speed; tyres squeal in hard, fast turns
    const drive = playing && rt.mode === 'drive', v = Math.abs(rt.cv);
    // the cinematics drive the tyre squeal from their sliding wheels (see Tyres)
    if (g.camMode === 'chase' || g.camMode === 'heist') {
      // no synth engine here: its low hum turned into a buzz under the music; the tyres and sirens carry the scene
      loops.engine.set(0, 1, 0.2);
      // the squeal follows the slide slowly (a level that flickers frame to frame is heard as a rattle), and its
      // pitch only moves for slow motion, in a single smooth step
      squeal.current += (tyres.squeal - squeal.current) * Math.min(1, dt * 3);
      const level = Math.round(squeal.current * 20) / 20; // coarse steps: no fresh automation every frame
      loops.skid.set(level * 0.4, cine.slow < 0.7 ? 0.8 : 1, 0.35); return;
    }
    if (convoy) { loops.engine.set(0.25, 1.0, 0.3); loops.skid.set(0, 1, 0.1); return; }
    loops.engine.set(drive ? 0.22 + Math.min(1, v / 25) * 0.35 : 0, 0.75 + Math.min(1.6, v / 20), 0.12);
    loops.skid.set(drive && v > 13 && Math.abs(rt.steer) > 0.7 ? 0.35 : 0, 1, 0.1);
    // footsteps paced by walking speed
    if (playing && rt.mode === 'walk' && rt.pSpeed > 0.4) {
      step.current -= dt * rt.pSpeed;
      if (step.current <= 0) { step.current = rt.pSpeed > 4 ? 1.35 : 1.0; sfx.footstep(rt.pSpeed > 4); }
    } else step.current = 0;
  });
  return null;
}
