import { create } from 'zustand';
import { MockHeistClient, type HeistClient, type Revealed, type Step } from '../web3/heistClient';
import { cellRisk, type Intel, type Ping } from './logic';
import { INFORMANT_NAMES, possibleVaults } from './clues';
import { LOCK, type Attempt, type Code } from './lock';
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
  /** how many roadblocks the police have sealed: public (anyone can count the transactions), their cells are not */
  roadblocks: number;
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
  /** vault locks: targets cracked (only these can be hit), guesses so far, locks sealed by their alarm, and the open one */
  cracked: number[];
  lockTries: Record<number, Attempt[]>;
  lockedOut: number[];
  lockOpen: number | null;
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
  openLock: (vault: number) => void;
  tryLock: (guess: Code) => Promise<void>;
  /** a patrol saw the player speeding or loitering: one more sealed roadblock */
  spotted: (why: string) => Promise<void>;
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
let prologueSeen = false;
let spottedUntil = 0; // the briefing plays once per session; replays go straight to the city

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
    cash: 1500, heat: 0, roadblocks: 3, startedAt: 0,
    pings: [], intel: [], log: [], askedInformants: [],
    target: null, route: [], sealed: false,
    stepper: null, toast: null, prompt: null, planOpen: false, mapOpen: false, mapIntro: false, dialog: null, casebookOpen: false, lastClue: null, timeAtCommit: 0,
    cracked: [], lockTries: {}, lockedOut: [], lockOpen: null,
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
        client, phase: 'explore', camMode: brief ? 'prologue' : 'switch', cash: 1500, heat: 0, roadblocks: 3, startedAt: performance.now(),
        pings: [], intel: [], log: [], askedInformants: [], target: null, route: [], sealed: false,
        revealed: null, resultOpen: false, planOpen: false, mapOpen: false, mapIntro: false, dialog: null, phoneOpen: false, casebookOpen: false, lastClue: null, timeAtCommit: 0,
        // the tutorial's bank lock is already open, so the walkthrough stays short
        cracked: opts.tutorial ? [0] : [], lockTries: {}, lockedOut: [], lockOpen: null,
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
      set(st => ({ pings: [...st.pings, { r, c, result }], busy: false, roadblocks: s.client.handles.roadblocks.length }));
      const after = countPossible(get().pings, get().intel);
      set({ lastClue: { kind: 'scan', title: `Scan ${get().pings.length}: ${result}`, ruledOut: before - after, left: after, risky: 0, clear: 0, at: performance.now() } });
      window.dispatchEvent(new CustomEvent('heist:ping-result', { detail: result }));
      const msg = { NEAR: 'Near. The gold is within 3 blocks.', FAR: 'Far. The gold is 4 or more blocks away.' }[result];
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
      set(st => ({ intel: [...st.intel, item], roadblocks: s.client.handles.roadblocks.length }));
      const st1 = get(), after = countPossible(st1.pings, st1.intel);
      set({ lastClue: { kind: 'tip', title: `${INFORMANT_NAMES[kind]}'s tip`, ruledOut: before - after, left: after, risky: countRisk(st1.intel, 'risky') - risky0, clear: countRisk(st1.intel, 'safe') - clear0, at: performance.now() } });
      addLog(`${INFORMANT_NAMES[kind]}'s tip`, answer ? 'YES' : 'NO', answer ? 'YES' : 'NO');
      return answer;
    },

    openLock: vault => {
      const s = get();
      if (s.phase !== 'explore' || s.planOpen || s.dialog) return;
      set({ lockOpen: vault });
    },

    tryLock: async guess => {
      const s = get(), vault = s.lockOpen;
      if (vault === null || s.busy || s.cracked.includes(vault) || s.lockedOut.includes(vault)) return;
      set({ busy: true });
      const f = await s.client.tryLock(vault, guess, runSteps);
      const tries = [...(get().lockTries[vault] ?? []), { guess, ...f }];
      set(st => ({ busy: false, lockTries: { ...st.lockTries, [vault]: tries } }));
      if (f.exact === LOCK.digits) {
        sfx.vault();
        set(st => ({ cracked: [...st.cracked, vault] }));
        get().showToast(`Safe open in ${tries.length} ${tries.length === 1 ? 'guess' : 'guesses'}. You can now pick this target in your plan.`, 3600);
      } else if (tries.length >= LOCK.tries) {
        // out of tries: the lock seals itself and the alarm brings more police
        sfx.siren();
        set(st => ({ lockedOut: [...st.lockedOut, vault] }));
        get().showToast('Alarm! The safe locked for good and the police added roadblocks.', 4200);
      } else sfx.lock();
      // the last try adds alarm slots onchain either way
      set({ roadblocks: s.client.handles.roadblocks.length });
    },

    spotted: async why => {
      const s = get();
      if (s.phase !== 'explore' || s.tutorial || !s.sealed || performance.now() < spottedUntil) return;
      spottedUntil = performance.now() + 15000; // one report per patrol encounter, not one per frame
      set({ heat: s.heat + 1 });
      sfx.siren();
      get().showToast(`Spotted by a patrol: ${why}. The police seal another roadblock.`, 3600);
      await s.client.spotted(runSteps);
      set({ roadblocks: s.client.handles.roadblocks.length });
    },

    setPlan: (target, route) => set({ target, route }),
    openPlan: () => { if (get().phase === 'explore') set({ planOpen: true, mapOpen: false, mapIntro: false, dialog: null }); },
    openMap: () => { if (get().phase === 'explore') set({ mapOpen: true, mapIntro: false, planOpen: false, dialog: null }); },
    closeMap: () => set({ mapOpen: false, mapIntro: false }),
    closeOverlays: () => set({ planOpen: false, mapOpen: false, mapIntro: false, dialog: null, casebookOpen: false, lockOpen: null }),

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
