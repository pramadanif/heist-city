// One place that turns key presses and touch buttons into game actions.
import { useGame } from './store';
import { focus, rt } from './runtime';
import { CELL, INFORMANTS, N } from './world';
import { sfx } from './sfx';

export const near = { car: false, npc: null as string | null };
export const camShake = { v: 0 };

export function currentCell() {
  const f = focus();
  const clamp = (v: number) => Math.max(0, Math.min(N - 1, v));
  return { r: clamp(Math.floor(f.z / CELL)), c: clamp(Math.floor(f.x / CELL)) };
}

export function doAction(code: string) {
  const g = useGame.getState();
  if (code === 'Escape') { g.closeOverlays(); return; }
  if (g.phase !== 'explore' || g.planOpen || g.dialog) return;
  switch (code) {
    case 'KeyQ': { const { r, c } = currentCell(); g.ping(r, c); break; }
    case 'KeyE': if (near.npc && rt.mode === 'walk') g.set({ dialog: near.npc }); break;
    case 'KeyF': toggleCar(); break;
    case 'KeyM': case 'Tab': g.openPlan(); break;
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
