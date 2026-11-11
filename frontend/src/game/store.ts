import { create } from 'zustand';
import { MockHeistClient, type HeistClient, type Revealed, type Step } from '../web3/heistClient';
import { cellRisk, type Intel, type Ping } from './logic';
import { INFORMANT_NAMES, possibleVaults } from './clues';
import { resetRuntime, rt } from './runtime';
import { idx } from './world';
import { sfx } from './sfx';

export type Phase = 'start' | 'explore' | 'resolving' | 'reveal' | 'done';
export type CamMode = 'orbit' | 'prologue' | 'switch' | 'phone' | 'follow' | 'top' | 'heist' | 'chase';
export type Quality = 'low' | 'medium' | 'high';
const savedQuality = (() => { try { return (localStorage.getItem('heist.quality') as Quality) || 'medium'; } catch { return 'medium'; } })();

export interface StepView { title: string; steps: (Step & { state: 'todo' | 'active' | 'done' })[] }
export interface IntelEntry { id: number; title: string; value: string; tone: string; revealed: boolean }
/** The latest clue and what it changed, for the radar, the casebook and the informant's answer. */
export interface ClueNews { kind: 'scan' | 'tip'; title: string; ruledOut: number; left: number; risky: number; clear: number; at: number }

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
  /** the city map (M); `mapIntro` marks the first, explained opening right after the phone brief */
  mapOpen: boolean;
  mapIntro: boolean;
  dialog: string | null;
  /** the casebook (C): every target with why it is still possible or ruled out, and every clue */
  casebookOpen: boolean;
  lastClue: ClueNews | null;
  /** seconds left on the clock when the plan was committed (scored at the end) */
  timeAtCommit: number;
  revealed: Revealed | null;
  resultOpen: boolean;
  muted: boolean;
  busy: boolean;
  quality: Quality;
  ready: boolean;
  phoneOpen: boolean;
  tutorial: boolean;
  tutStep: number;
  openPhone: () => void;
  closePhone: () => void;
  setQuality: (q: Quality) => void;

  startSolo: (opts?: { tutorial?: boolean }) => Promise<void>;
  /** ends (or skips) the bridge briefing and starts the round */
  endPrologue: () => Promise<void>;
  ping: (r: number, c: number) => Promise<void>;
  ask: (kind: Intel['kind'], exit: number) => Promise<boolean | null>;
  commit: () => Promise<void>;
  finishReveal: () => void;
  /** jump past the getaway cinematics straight to the result */
  skipReveal: () => void;
  playAgain: () => void;
  setPlan: (target: number | null, route: number[]) => void;
  openPlan: () => void;
  openMap: () => void;
  closeMap: () => void;
  closeOverlays: () => void;
  showToast: (msg: string, ms?: number) => void;
  set: (p: Partial<GameState>) => void;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const countPossible = (pings: Ping[], intel: Intel[]) => possibleVaults(pings, intel).filter(Boolean).length;
const countRisk = (intel: Intel[], kind: 'risky' | 'safe') => { let n = 0; for (let i = 0; i < 64; i++) if (cellRisk(i >> 3, i & 7, intel) === kind) n++; return n; };
let stepQueue: Promise<void> = Promise.resolve();
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let logId = 0;
let mapShown = false;
let prologueSeen = false; // the briefing plays once per session; replays go straight to the city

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
    stepper: null, toast: null, prompt: null, planOpen: false, mapOpen: false, mapIntro: false, dialog: null, casebookOpen: false, lastClue: null, timeAtCommit: 0,
    revealed: null, resultOpen: false, muted: false, busy: false, quality: savedQuality, ready: false, phoneOpen: false, tutorial: false, tutStep: 0,
    openPhone: () => { const s = get(); if (s.phase === 'explore' && !s.planOpen && !s.dialog && s.camMode === 'follow') set({ phoneOpen: true, camMode: 'phone' }); },
    closePhone: () => {
      const s = get(); if (!s.phoneOpen) return;
      // the first time the brief is closed, show the city before the player starts walking
      const first = !mapShown; mapShown = true;
      set({ phoneOpen: false, camMode: 'follow', ...(first ? { mapOpen: true, mapIntro: true } : {}) });
    },
    setQuality: q => { try { localStorage.setItem('heist.quality', q); } catch { /* storage unavailable */ } set({ quality: q }); },

    set: p => set(p),
    showToast: (msg, ms = 2800) => {
      clearTimeout(toastTimer);
      set({ toast: msg });
      toastTimer = setTimeout(() => set({ toast: null }), ms);
    },

    startSolo: async (opts = {}) => {
      sfx.unlock();
      mapShown = false;
      rt.timeLeft = 300; rt.revealT = -1;
      // tutorial: the gold is in the bank next to the spawn and the Bridge is clear, so following the guide wins
      const client = new MockHeistClient(opts.tutorial ? { gold: 0, roadblocks: [idx(1, 6), idx(6, 6), idx(0, 3)] } : undefined);
      const brief = !opts.tutorial && !prologueSeen;
      prologueSeen = prologueSeen || brief;
      set({
        client, phase: 'explore', camMode: brief ? 'prologue' : 'switch', cash: 1500, heat: 0, startedAt: performance.now(),
        pings: [], intel: [], log: [], askedInformants: [], target: null, route: [], sealed: false,
        revealed: null, resultOpen: false, planOpen: false, mapOpen: false, mapIntro: false, dialog: null, phoneOpen: false, casebookOpen: false, lastClue: null, timeAtCommit: 0,
        tutorial: !!opts.tutorial, tutStep: 0,
      });
      if (brief) return; // the city is sealed when the briefing ends
      await client.startSolo(runSteps);
      set({ sealed: true });
    },

    endPrologue: async () => {
      const s = get();
      if (s.camMode !== 'prologue') return;
      set({ camMode: 'switch' });
      await s.client.startSolo(runSteps);
      set({ sealed: true });
    },

    ping: async (r, c) => {
      const s = get();
      if (s.phase !== 'explore' || s.pings.length >= 3 || s.busy) return;
      set({ busy: true, heat: s.heat + 1 });
      sfx.ping();
      window.dispatchEvent(new CustomEvent('heist:ping-start', { detail: { r, c } }));
      const result = await s.client.ping(r, c, runSteps);
      const before = countPossible(s.pings, s.intel);
      set(st => ({ pings: [...st.pings, { r, c, result }], busy: false }));
      const after = countPossible(get().pings, get().intel);
      set({ lastClue: { kind: 'scan', title: `Scan ${get().pings.length}: ${result}`, ruledOut: before - after, left: after, risky: 0, clear: 0, at: performance.now() } });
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
      const st0 = get(), before = countPossible(st0.pings, st0.intel), risky0 = countRisk(st0.intel, 'risky'), clear0 = countRisk(st0.intel, 'safe');
      set(st => ({ intel: [...st.intel, item] }));
      const st1 = get(), after = countPossible(st1.pings, st1.intel);
      set({ lastClue: { kind: 'tip', title: `${INFORMANT_NAMES[kind]}'s tip`, ruledOut: before - after, left: after, risky: countRisk(st1.intel, 'risky') - risky0, clear: countRisk(st1.intel, 'safe') - clear0, at: performance.now() } });
      addLog(`${INFORMANT_NAMES[kind]}'s tip`, answer ? 'YES' : 'NO', answer ? 'YES' : 'NO');
      return answer;
    },

    setPlan: (target, route) => set({ target, route }),
    openPlan: () => { if (get().phase === 'explore') set({ planOpen: true, mapOpen: false, mapIntro: false, dialog: null }); },
    openMap: () => { if (get().phase === 'explore') set({ mapOpen: true, mapIntro: false, planOpen: false, dialog: null }); },
    closeMap: () => set({ mapOpen: false, mapIntro: false }),
    closeOverlays: () => set({ planOpen: false, mapOpen: false, mapIntro: false, dialog: null, casebookOpen: false }),

    commit: async () => {
      const s = get();
      if (s.target === null) return;
      set({ planOpen: false, casebookOpen: false, phase: 'resolving', heat: s.heat + 1, timeAtCommit: s.tutorial ? 300 : rt.timeLeft });
      const revealed = await s.client.commitAndResolve(s.target, s.route, runSteps);
      set({ revealed, phase: 'reveal', camMode: 'heist' });
    },

    finishReveal: () => set({ phase: 'done', resultOpen: true }),
    skipReveal: () => {
      const s = get();
      if (s.phase !== 'reveal' || !s.revealed) return;
      // the reveal's own end sounds never play on a skip: give the result its sting here
      if (s.revealed.outcome === 'escape') sfx.win(); else sfx.lose();
      set({ phase: 'done', resultOpen: true, camMode: 'top' });
    },

    playAgain: () => {
      resetRuntime();
      window.dispatchEvent(new Event('heist:reset'));
      set({ resultOpen: false });
      get().startSolo();  // a replay after the tutorial is a real round
    },
  };
});
