import { create } from 'zustand';
import { MockHeistClient, type HeistClient, type Revealed, type Step } from '../web3/heistClient';
import { RealHeistClient } from '../web3/realClient';
import type { Player } from '../web3/wallet';
import { cellRisk, type Intel, type Ping } from './logic';
import { INFORMANT_NAMES, possibleVaults } from './clues';
import { LOCK, type Attempt, type Code } from './lock';
import { resetRuntime, rt } from './runtime';
import { idx } from './world';
import { TUTORIAL_CODE } from './tutorial';
import { sfx } from './sfx';

export type Phase = 'start' | 'explore' | 'resolving' | 'reveal' | 'done';
export type CamMode = 'orbit' | 'prologue' | 'switch' | 'phone' | 'follow' | 'top' | 'heist' | 'chase';
export type Quality = 'low' | 'medium' | 'high';
const savedQuality = (() => { try { return (localStorage.getItem('heist.quality') as Quality) || 'medium'; } catch { return 'medium'; } })();

export interface StepView { id?: number; title: string; steps: (Step & { state: 'todo' | 'active' | 'done' | 'error'; secs?: number })[] }
export type PlayMode = 'practice' | 'onchain';
export interface IntelEntry { id: number; title: string; value: string; tone: string; revealed: boolean }
/** The latest clue and what it changed, for the radar, the casebook and the informant's answer. */
export interface ClueNews { kind: 'scan' | 'tip'; title: string; ruledOut: number; left: number; risky: number; clear: number; at: number }

interface GameState {
  phase: Phase;
  /** practice keeps the secrets in the browser (MockHeistClient); onchain plays against HeistCity.sol on Sepolia */
  mode: PlayMode;
  player: Player | null;
  /** the last chain error, shown to the player with a retry */
  chainError: string | null;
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
  /** the first running job, for the HUD bits that only need to know something is happening */
  stepper: StepView | null;
  /** every running chain job: onchain, scans, tips and safe guesses can be in flight at the same time */
  jobs: StepView[];
  /** a scan is in flight (one at a time: the scanner is a single gadget) */
  scanning: boolean;
  toast: string | null;
  prompt: string | null;
  planOpen: boolean;
  /** the city map (M); `mapIntro` marks the first, explained opening right after the phone brief */
  mapOpen: boolean;
  mapIntro: boolean;
  dialog: string | null;
  /** safes: targets cracked (only these can be hit), guesses so far, safes locked by their alarm, and the open one */
  cracked: number[];
  lockTries: Record<number, Attempt[]>;
  lockedOut: number[];
  lockOpen: number | null;
  /** the casebook (C): every target with why it is still possible or ruled out, and every clue */
  casebookOpen: boolean;
  /** the clock ran out before any safe was open: the round ends empty-handed */
  timeUp: boolean;
  /** the How to play guide (title menu, H, or the phone) */
  howOpen: boolean;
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
  /** try startSolo again after a chain error (the city is not sealed yet) */
  retrySeal: () => Promise<void>;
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

/** Wallet and RPC errors in words a player understands. */
function chainMessage(e: unknown): string {
  const m = String((e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? e);
  if (/insufficient funds/i.test(m)) return useGame.getState().player?.kind === 'burner' ? 'Out of getaway fuel. Start a new round to refuel, or play Practice.' : 'Out of test ETH. Top up your wallet and try again.';
  if (/user rejected|denied/i.test(m)) return 'You cancelled in your wallet. Nothing was sent.';
  if (/RoundExpired/i.test(m)) return 'This round ran out of time onchain. Start a new one.';
  if (/WrongPhase/i.test(m)) return 'The chain is a step behind this round. Try again in a moment.';
  if (/NoScansLeft|NoTipsLeft|AlreadyAsked|SafeLocked/i.test(m)) return 'The contract says that move is used up.';
  if (/network|fetch|timeout|ECONN/i.test(m)) return 'Sepolia is not answering. Check your connection and try again.';
  return 'The transaction did not go through. Try again.';
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const countPossible = (pings: Ping[], intel: Intel[]) => possibleVaults(pings, intel).filter(Boolean).length;
const countRisk = (intel: Intel[], kind: 'risky' | 'safe') => { let n = 0; for (let i = 0; i < 64; i++) if (cellRisk(i >> 3, i & 7, intel) === kind) n++; return n; };
let stepQueue: Promise<void> = Promise.resolve();
let jobId = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let logId = 0;
let mapShown = false;
let prologueSeen = false;
let spottedUntil = 0; // the briefing plays once per session; replays go straight to the city
let sightings = 0; // the contract stops counting patrol sightings at 5 a round
const MAX_SIGHTINGS = 5;

export const useGame = create<GameState>((set, get) => {
  /** Show a job: replace it in the list of running ones (by id) and keep `stepper` pointing at the first. */
  const showJob = (view: StepView | null, id: number) => set(s => {
    const jobs = s.jobs.filter(j => j.id !== id);
    if (view) jobs.push({ ...view, id });
    jobs.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
    return { jobs, stepper: jobs[0] ?? null };
  });

  const runSteps = (title: string, steps: Step[]) => {
    // practice steps are a short animation and stay in order; real chain jobs run side by side
    const real = steps.some(s => s.wait);
    const id = ++jobId;
    const job = (real ? Promise.resolve() : stepQueue).then(async () => {
      const view: StepView = { title, steps: steps.map(s => ({ ...s, state: 'todo' as const })) };
      const set = (p: { stepper: StepView | null }) => showJob(p.stepper, id);
      set({ stepper: view });
      for (let i = 0; i < steps.length; i++) {
        view.steps = view.steps.map((s, j) => ({ ...s, state: j < i ? 'done' : j === i ? 'active' : 'todo' }));
        set({ stepper: { ...view } });
        const work = steps[i].wait;
        if (work) {
          // real chain work: count the seconds on the line and stop the game clock until it settles
          const t0 = performance.now();
          const tick = setInterval(() => {
            view.steps = view.steps.map((s, j) => (j === i ? { ...s, secs: Math.round((performance.now() - t0) / 1000) } : s));
            set({ stepper: { ...view } });
          }, 1000);
          rt.chainBusy++;
          try { await work(); } catch (e) {
            view.steps = view.steps.map((s, j) => (j === i ? { ...s, state: 'error' } : s));
            set({ stepper: { ...view } });
            await sleep(1600);
            set({ stepper: null });
            throw e;
          } finally { clearInterval(tick); rt.chainBusy--; }
        } else await sleep(steps[i].ms ?? 650);
        sfx.step();
      }
      view.steps = view.steps.map(s => ({ ...s, state: 'done' as const }));
      set({ stepper: { ...view } });
      await sleep(550);
      set({ stepper: null });
    });
    // one failed job must not jam every later one
    if (!real) stepQueue = job.catch(() => {});
    return job;
  };

  /** Run a chain action; on failure undo the busy flag, tell the player in plain words and return null. */
  const guard = async <T,>(fn: () => Promise<T>, undo?: Partial<GameState>): Promise<T | null> => {
    try { return await fn(); } catch (e) {
      const err = e as { shortMessage?: string; message?: string; code?: string };
      console.error(`chain action failed: ${err.code ?? ''} ${err.shortMessage ?? err.message ?? e}`);
      const msg = chainMessage(e);
      set({ busy: false, chainError: msg, ...undo });
      get().showToast(msg, 5200);
      return null;
    }
  };

  const addLog = async (title: string, value: string, tone: string) => {
    const entry: IntelEntry = { id: ++logId, title, value, tone, revealed: false };
    set(s => ({ log: [entry, ...s.log] }));
    await sleep(450);
    sfx.decrypt();
    set(s => ({ log: s.log.map(e => (e.id === entry.id ? { ...e, revealed: true } : e)) }));
  };

  /** startSolo on the client; on failure the city stays open and the HUD offers a retry. */
  const seal = async () => {
    const ok = await guard(async () => { await get().client.startSolo(runSteps); return true; });
    if (ok) set({ sealed: true, chainError: null });
  };

  return {
    retrySeal: async () => { if (!get().sealed && get().phase === 'explore') { set({ chainError: null }); await seal(); } },
    phase: 'start', camMode: 'orbit', client: new MockHeistClient(), mode: 'practice', player: null, chainError: null,
    cash: 1500, heat: 0, roadblocks: 3, startedAt: 0,
    pings: [], intel: [], log: [], askedInformants: [],
    target: null, route: [], sealed: false,
    stepper: null, jobs: [], scanning: false, toast: null, prompt: null, planOpen: false, mapOpen: false, mapIntro: false, dialog: null, casebookOpen: false, timeUp: false, howOpen: false, lastClue: null, timeAtCommit: 0,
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
      rt.timeLeft = 300; rt.revealT = -1; sightings = 0;
      // tutorial: the gold is in the bank next to the spawn and the Bridge is clear, so following the guide wins
      const { mode, player } = get();
      const client: HeistClient = !opts.tutorial && mode === 'onchain' && player
        ? new RealHeistClient(player.signer, player.address, player.fuel)
        : new MockHeistClient(opts.tutorial ? { gold: 0, code: [...TUTORIAL_CODE], roadblocks: [idx(1, 6), idx(6, 6), idx(0, 3)] } : undefined);
      const brief = !opts.tutorial && !prologueSeen;
      prologueSeen = prologueSeen || brief;
      set({
        client, phase: 'explore', camMode: brief ? 'prologue' : 'switch', cash: 1500, heat: 0, roadblocks: 3, startedAt: performance.now(),
        pings: [], intel: [], log: [], askedInformants: [], target: null, route: [], sealed: false,
        revealed: null, resultOpen: false, planOpen: false, mapOpen: false, mapIntro: false, dialog: null, phoneOpen: false, casebookOpen: false, timeUp: false, howOpen: false, lastClue: null, timeAtCommit: 0,
        cracked: [], lockTries: {}, lockedOut: [], lockOpen: null,
        tutorial: !!opts.tutorial, tutStep: 0,
      });
      if (brief) return; // the city is sealed when the briefing ends
      await seal();
    },

    endPrologue: async () => {
      const s = get();
      if (s.camMode !== 'prologue') return;
      set({ camMode: 'switch' });
      await seal();
    },

    ping: async (r, c) => {
      const s = get();
      if (s.phase !== 'explore' || s.pings.length >= 3 || s.scanning || !s.sealed) return;
      // the same block gives the same answer, so don't spend a scan (and a roadblock) on it
      if (s.pings.some(p => p.r === r && p.c === c)) { get().showToast('You already scanned this block. Move to another one first.'); return; }
      set({ scanning: true, heat: s.heat + 1 });
      sfx.ping();
      window.dispatchEvent(new CustomEvent('heist:ping-start', { detail: { r, c } }));
      const result = await guard(() => s.client.ping(r, c, runSteps), { heat: s.heat, scanning: false });
      if (!result) return;
      const st0 = get(), before = countPossible(st0.pings, st0.intel);
      set(st => ({ pings: [...st.pings, { r, c, result }], scanning: false, roadblocks: s.client.handles.roadblocks.length }));
      const after = countPossible(get().pings, get().intel);
      set({ lastClue: { kind: 'scan', title: `Scan ${get().pings.length}: ${result}`, ruledOut: before - after, left: after, risky: 0, clear: 0, at: performance.now() } });
      window.dispatchEvent(new CustomEvent('heist:ping-result', { detail: result }));
      // no toast: the radar card already says near or far and what it ruled out
      await addLog(`Scan #${get().pings.length}`, result, result);
    },

    ask: async (kind, exit) => {
      const s = get();
      if (!s.sealed || s.askedInformants.includes(kind) || s.askedInformants.length >= 2 || s.cash < 500) return null;
      set({ cash: s.cash - 500, heat: s.heat + 1, askedInformants: [...s.askedInformants, kind] });
      const answer = await guard(() => s.client.askInformant(kind, exit, runSteps), { cash: s.cash, heat: s.heat, askedInformants: s.askedInformants });
      if (answer === null) return null;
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
      if (vault === null || !s.sealed || s.busy || s.cracked.includes(vault) || s.lockedOut.includes(vault)) return;
      set({ busy: true });
      const f = await guard(() => s.client.tryLock(vault, guess, runSteps));
      if (!f) return;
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
      if (s.phase !== 'explore' || s.tutorial || !s.sealed || performance.now() < spottedUntil || sightings >= MAX_SIGHTINGS) return;
      spottedUntil = performance.now() + 15000; // one report per patrol encounter, not one per frame
      sightings++;
      set({ heat: s.heat + 1 });
      sfx.siren();
      get().showToast(`Spotted by a patrol: ${why}. The police seal another roadblock.`, 3600);
      await guard(() => s.client.spotted(runSteps));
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
      // a scan or guess still in flight would land after the plan and be refused onchain
      if (s.jobs.some(j => j.steps.some(st => st.wait))) { get().showToast('Wait for your answers to come in, then pull the heist.', 3600); return; }
      set({ planOpen: false, casebookOpen: false, phase: 'resolving', heat: s.heat + 1, timeAtCommit: s.tutorial ? 300 : rt.timeLeft });
      const revealed = await guard(() => s.client.commitAndResolve(s.target!, s.route, runSteps), { phase: 'explore' });
      if (!revealed) return;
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
      set({ resultOpen: false, timeUp: false });
      get().startSolo();  // a replay after the tutorial is a real round
    },
  };
});
