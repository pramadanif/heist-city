import { create } from 'zustand';
import { MockHeistClient, type HeistClient, type Revealed, type Step } from '../web3/heistClient';
import type { Intel, Ping } from './logic';
import { resetRuntime, rt } from './runtime';
import { sfx } from './sfx';

export type Phase = 'start' | 'explore' | 'resolving' | 'reveal' | 'done';
export type CamMode = 'orbit' | 'switch' | 'follow' | 'top';
export type Quality = 'low' | 'medium' | 'high';
const savedQuality = (() => { try { return (localStorage.getItem('heist.quality') as Quality) || 'medium'; } catch { return 'medium'; } })();

export interface StepView { title: string; steps: (Step & { state: 'todo' | 'active' | 'done' })[] }
export interface IntelEntry { id: number; title: string; value: string; tone: string; revealed: boolean }

interface GameState {
  phase: Phase;
  camMode: CamMode;
  client: HeistClient;
  cash: number;
  heat: number;
  startedAt: number;
  pings: Ping[];
  intel: Intel[];
  log: IntelEntry[];
  askedInformants: string[];
  target: number | null;
  route: number[];
  sealed: boolean;
  stepper: StepView | null;
  toast: string | null;
  prompt: string | null;
  planOpen: boolean;
  dialog: string | null;
  revealed: Revealed | null;
  resultOpen: boolean;
  muted: boolean;
  busy: boolean;
  quality: Quality;
  setQuality: (q: Quality) => void;

  startSolo: () => Promise<void>;
  ping: (r: number, c: number) => Promise<void>;
  ask: (kind: Intel['kind'], exit: number) => Promise<boolean | null>;
  commit: () => Promise<void>;
  finishReveal: () => void;
  playAgain: () => void;
  setPlan: (target: number | null, route: number[]) => void;
  openPlan: () => void;
  closeOverlays: () => void;
  showToast: (msg: string, ms?: number) => void;
  set: (p: Partial<GameState>) => void;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let stepQueue: Promise<void> = Promise.resolve();
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let logId = 0;

export const useGame = create<GameState>((set, get) => {
  const runSteps = (title: string, steps: Step[]) => {
    stepQueue = stepQueue.then(async () => {
      const view: StepView = { title, steps: steps.map(s => ({ ...s, state: 'todo' as const })) };
      set({ stepper: view });
      for (let i = 0; i < steps.length; i++) {
        view.steps = view.steps.map((s, j) => ({ ...s, state: j < i ? 'done' : j === i ? 'active' : 'todo' }));
        set({ stepper: { ...view } });
        await sleep(steps[i].ms ?? 650);
        sfx.step();
      }
      view.steps = view.steps.map(s => ({ ...s, state: 'done' as const }));
      set({ stepper: { ...view } });
      await sleep(550);
      set({ stepper: null });
    });
    return stepQueue;
  };

  const addLog = async (title: string, value: string, tone: string) => {
    const entry: IntelEntry = { id: ++logId, title, value, tone, revealed: false };
    set(s => ({ log: [entry, ...s.log] }));
    await sleep(450);
    sfx.decrypt();
    set(s => ({ log: s.log.map(e => (e.id === entry.id ? { ...e, revealed: true } : e)) }));
  };

  return {
    phase: 'start', camMode: 'orbit', client: new MockHeistClient(),
    cash: 1500, heat: 0, startedAt: 0,
    pings: [], intel: [], log: [], askedInformants: [],
    target: null, route: [], sealed: false,
    stepper: null, toast: null, prompt: null, planOpen: false, dialog: null,
    revealed: null, resultOpen: false, muted: false, busy: false, quality: savedQuality,
    setQuality: q => { try { localStorage.setItem('heist.quality', q); } catch { /* storage unavailable */ } set({ quality: q }); },

    set: p => set(p),
    showToast: (msg, ms = 2800) => {
      clearTimeout(toastTimer);
      set({ toast: msg });
      toastTimer = setTimeout(() => set({ toast: null }), ms);
    },

    startSolo: async () => {
      sfx.unlock();
      rt.timeLeft = 300; rt.revealT = -1;
      const client = new MockHeistClient();
      set({
        client, phase: 'explore', camMode: 'switch', cash: 1500, heat: 0, startedAt: performance.now(),
        pings: [], intel: [], log: [], askedInformants: [], target: null, route: [], sealed: false,
        revealed: null, resultOpen: false, planOpen: false, dialog: null,
      });
      await client.startSolo(runSteps);
      set({ sealed: true });
      get().showToast('Walk or drive around. Ping to feel how close the gold is, or find an informant.', 4500);
    },

    ping: async (r, c) => {
      const s = get();
      if (s.phase !== 'explore' || s.pings.length >= 3 || s.busy) return;
      set({ busy: true, heat: s.heat + 1 });
      sfx.ping();
      window.dispatchEvent(new CustomEvent('heist:ping-start'));
      const result = await s.client.ping(r, c, runSteps);
      set(st => ({ pings: [...st.pings, { r, c, result }], busy: false }));
      window.dispatchEvent(new CustomEvent('heist:ping-result', { detail: result }));
      const msg = { HOT: 'Hot. The gold is within 2 blocks.', WARM: 'Warm. The gold is 3 to 4 blocks away.', COLD: 'Cold. The gold is 5 or more blocks away.' }[result];
      get().showToast(msg);
      await addLog(`Ping #${get().pings.length}`, result, result);
    },

    ask: async (kind, exit) => {
      const s = get();
      if (s.askedInformants.includes(kind) || s.askedInformants.length >= 2 || s.cash < 500) return null;
      set({ cash: s.cash - 500, heat: s.heat + 1, askedInformants: [...s.askedInformants, kind] });
      const answer = await s.client.askInformant(kind, exit, runSteps);
      const item: Intel = kind === 'kid' ? { kind, answer, exit } : { kind, answer };
      set(st => ({ intel: [...st.intel, item] }));
      const names = { bartender: 'Margot', cabbie: 'Didier', kid: 'Pip' };
      addLog(`${names[kind]}'s tip`, answer ? 'YES' : 'NO', answer ? 'YES' : 'NO');
      return answer;
    },

    setPlan: (target, route) => set({ target, route }),
    openPlan: () => { if (get().phase === 'explore') set({ planOpen: true, dialog: null }); },
    closeOverlays: () => set({ planOpen: false, dialog: null }),

    commit: async () => {
      const s = get();
      if (s.target === null) return;
      set({ planOpen: false, phase: 'resolving', heat: s.heat + 1 });
      const revealed = await s.client.commitAndResolve(s.target, s.route, runSteps);
      set({ revealed, phase: 'reveal', camMode: 'top' });
    },

    finishReveal: () => set({ phase: 'done', resultOpen: true }),

    playAgain: () => {
      resetRuntime();
      window.dispatchEvent(new Event('heist:reset'));
      set({ resultOpen: false });
      get().startSolo();
    },
  };
});
