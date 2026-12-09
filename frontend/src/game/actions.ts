// One place that turns key presses and touch buttons into game actions.
import { useGame } from './store';
import { focus, rt } from './runtime';
import { CELL, INFORMANTS, N } from './world';
import { sfx } from './sfx';
import { prologue } from './prologue';

export const near = { car: false, npc: null as string | null, vault: null as number | null };
export const camShake = { v: 0 };

export function currentCell() {
  const f = focus();
  const clamp = (v: number) => Math.max(0, Math.min(N - 1, v));
  return { r: clamp(Math.floor(f.z / CELL)), c: clamp(Math.floor(f.x / CELL)) };
}

export function doAction(code: string) {
  const g = useGame.getState();
  // skip the briefing (ignoring the very keypress that pressed Play)
  if (g.camMode === 'prologue') { if ((code === 'Enter' || code === 'Space' || code === 'Escape') && prologue.t > 0.8) void g.endPrologue(); return; }
  if (g.howOpen) return; // the guide takes its own keys
  if (g.phoneOpen) { if (code === 'Escape' || code === 'Enter' || code === 'Backspace' || code === 'KeyP') g.closePhone(); return; }
  // the getaway cinematics can be skipped straight to the result
  if (g.phase === 'reveal') { if (code === 'Enter' || code === 'Escape' || code === 'Space') g.skipReveal(); return; }
  // on the result screen, R (or Enter) plays again
  if (g.resultOpen) { if (code === 'KeyR' || code === 'Enter') g.playAgain(); return; }
  if (g.timeUp) { if (code === 'KeyR' || code === 'Enter') g.playAgain(); return; }
  if (g.lockOpen !== null) { if (code === 'Escape') g.set({ lockOpen: null }); return; } // the lock panel takes its own keys
  if (g.casebookOpen) { if (code === 'KeyC' || code === 'Escape' || code === 'Enter') g.set({ casebookOpen: false }); return; }
  if (code === 'Escape') { g.closeOverlays(); return; }
  if (g.mapOpen) { if (code === 'KeyM' || code === 'Tab' || code === 'Escape' || code === 'Enter') g.closeMap(); return; }
  if (g.phase !== 'explore' || g.planOpen || g.dialog) return;
  switch (code) {
    case 'KeyQ': { const { r, c } = currentCell(); g.ping(r, c); break; }
    case 'KeyE':
      if (near.npc && rt.mode === 'walk') g.set({ dialog: near.npc });
      else if (near.vault !== null && rt.mode === 'walk') g.openLock(near.vault);
      break;
    case 'KeyF': toggleCar(); break;
    case 'KeyM': case 'Tab': g.openMap(); break;
    case 'KeyP': g.openPhone(); break;
    case 'KeyH': g.set({ howOpen: true }); break;
    case 'KeyC': g.set({ casebookOpen: true }); break;
  }
}

function toggleCar() {
  if (rt.mode === 'drive') {
    if (Math.abs(rt.cv) > 4) { useGame.getState().showToast('Slow down before you get out.'); return; }
    rt.mode = 'walk'; rt.cv = 0;
    // step out on the driver's side
    rt.px = rt.cx + Math.cos(rt.ch) * 1.7; rt.pz = rt.cz - Math.sin(rt.ch) * 1.7; rt.ph = rt.ch;
    sfx.door();
  } else if (near.car) {
    rt.mode = 'drive'; rt.camYaw = rt.ch; sfx.door(); sfx.engine();
  }
}

export const informantById = (id: string | null) => INFORMANTS.find(i => i.id === id) ?? null;
