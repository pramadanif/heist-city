// The safe: three digit wheels, a keypad, and every try so far with its pegs (● right digit in the right
// place, ○ right digit in the wrong place). The code stays encrypted; each answer is decrypted for the player only.
// The clock keeps running while you think.
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { CoachInline } from './Tutorial';
import { LOCK, codesLeft, type Attempt } from '../game/lock';
import { VAULTS } from '../game/world';
import { LockIcon } from './icons';

const NO_TRIES: Attempt[] = [];

function Pegs({ a }: { a: Attempt }) {
  const pegs = [...Array(a.exact).fill('exact'), ...Array(a.near).fill('near')];
  while (pegs.length < LOCK.digits) pegs.push('none');
  return <span className="pegs" aria-label={`${a.exact} right place, ${a.near} wrong place`}>{pegs.map((p, i) => <i key={i} className={p} style={{ animationDelay: `${i * 0.12}s` }} />)}</span>;
}

export function LockCracker() {
  const vault = useGame(s => s.lockOpen);
  const tries = useGame(s => (s.lockOpen === null ? NO_TRIES : s.lockTries[s.lockOpen] ?? NO_TRIES));
  const cracked = useGame(s => s.lockOpen !== null && s.cracked.includes(s.lockOpen));
  const sealed = useGame(s => s.lockOpen !== null && s.lockedOut.includes(s.lockOpen));
  const busy = useGame(s => s.busy);
  const tryLock = useGame(s => s.tryLock), set = useGame(s => s.set);
  const [digits, setDigits] = useState<number[]>([]);
  useEffect(() => setDigits([]), [vault, tries.length]);

  const done = cracked || sealed;
  const ready = digits.length === LOCK.digits && !busy && !done;
  const add = (d: number) => { if (!done && !busy) setDigits(x => (x.length < LOCK.digits ? [...x, d] : x)); };
  const back = () => setDigits(x => x.slice(0, -1));
  const submit = () => { if (ready) void tryLock(digits); };

  useEffect(() => {
    if (vault === null) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= LOCK.symbols) { e.preventDefault(); add(n); }
      else if (e.key === 'Backspace') { e.preventDefault(); back(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (done) set({ lockOpen: null }); else submit(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  if (vault === null) return null;
  const v = VAULTS[vault], left = LOCK.tries - tries.length, possible = codesLeft(tries);
  const close = () => set({ lockOpen: null });

  return (
    <div className="overlay lock-overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className={`sheet lock ${cracked ? 'open' : sealed ? 'sealed' : ''}`} role="dialog" aria-labelledby="lock-title">
        <header><h2 id="lock-title">Open the safe · {v.name}</h2><button className="xbtn" onClick={close}>Leave · Esc</button></header>
        <div className="lock-body">
          <div className="lock-main">
            <div className="lock-dial" aria-live="polite">
              {Array.from({ length: LOCK.digits }, (_, i) => (
                <span key={i} className={`wheel ${digits[i] ? 'set' : ''} ${i === digits.length && !done ? 'cur' : ''}`}>{cracked ? '✓' : sealed ? '✕' : digits[i] ?? '·'}</span>
              ))}
            </div>
            {cracked ? <p className="lock-state ok"><LockIcon open /> The safe is open. You can now pick {v.short} in your plan.</p>
              : sealed ? <p className="lock-state bad">Locked for good. The alarm went off and the police added {LOCK.alarmRoadblocks} roadblocks.</p>
              : busy ? <p className="lock-state">Checking your code against the secret one, while it stays encrypted…</p>
              : <p className="lock-state">Guess the {LOCK.digits}-digit code. Digits 1 to {LOCK.symbols}, repeats allowed.</p>}
            <div className="keypad">
              {Array.from({ length: LOCK.symbols }, (_, i) => <button key={i} disabled={done || busy || digits.length >= LOCK.digits} onClick={() => add(i + 1)}>{i + 1}</button>)}
              <button className="wide" disabled={!digits.length || done} onClick={back}>⌫</button>
              <button className="wide go" disabled={!ready} onClick={submit}>Try <kbd>Enter</kbd></button>
            </div>
            <div className="lock-meta">
              <span className="tries" aria-label={`${left} tries left`}>{Array.from({ length: LOCK.tries }, (_, i) => <i key={i} className={i < tries.length ? 'used' : ''} />)}<b>{done ? '' : `${left} ${left === 1 ? 'try' : 'tries'} left`}</b></span>
              {!done && <span className="possible"><b>{possible}</b> of {8 ** LOCK.digits} codes still fit</span>}
            </div>
          </div>
          <aside className="lock-side">
            <CoachInline />
            <h3>Your guesses</h3>
            {tries.length ? (
              <ol className="lock-log">{tries.map((a, i) => <li key={i}><span className="g">{a.guess.join(' ')}</span><Pegs a={a} /></li>)}</ol>
            ) : <p className="cb-empty">No guesses yet.</p>}
            <p className="lock-help"><i className="exact" /> right digit, right place<br /><i className="near" /> right digit, wrong place</p>
            <p className="cb-note"><LockIcon /> The code is secret and encrypted onchain. Only you see how close each guess is. Miss {LOCK.tries} times and the alarm locks this safe for good.</p>
          </aside>
        </div>
      </div>
    </div>
  );
}
