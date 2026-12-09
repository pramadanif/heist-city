import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { CoachInline } from './Tutorial';
import { informantById } from '../game/actions';
import { cellRisk, nextCells, resolveOutcome, routeValid, vaultFeasible, MAX_ROUTE } from '../game/logic';
import { EXITS, VAULTS, cellOf, cname, exitAt, vaultAt } from '../game/world';
import { short } from '../web3/heistClient';
import { GAME_ADDRESS, EXPLORER, loadFhevm, txUrl } from '../web3/realClient';
import { LOW_BALANCE, balance, burner, connectWallet, eth, fund, type Player } from '../web3/wallet';
import { rpc } from '../web3/rpc';
import { sfx } from '../game/sfx';
import { LockIcon } from './icons';
import { FAST_LEFT, bestScore, recordScore, scoreRound } from '../game/clues';

type Page = 'main' | 'play' | 'how' | 'settings' | 'credits';
interface Item { label: string; action?: () => void; locked?: boolean; value?: string }

export function StartScreen() {
  const phase = useGame(s => s.phase);
  const start = useGame(s => s.startSolo);
  const quality = useGame(s => s.quality);
  const setQuality = useGame(s => s.setQuality);
  const muted = useGame(s => s.muted);
  const set = useGame(s => s.set);
  const ready = useGame(s => s.ready);
  const [page, setPage] = useState<Page>('main');
  const [sel, setSel] = useState(0);
  const [wallet, setWallet] = useState<{ msg: string; busy: boolean; bad?: boolean } | null>(null);

  /** Onchain: get a signer, make sure it has gas, warm up the FHE keys, then play against HeistCity.sol. */
  const playOnchain = async (kind: Player['kind']) => {
    if (wallet?.busy) return;
    loadFhevm().catch(() => {}); // usually already loaded on the title screen; otherwise it loads meanwhile
    try {
      setWallet({ msg: 'Finding a Sepolia node that answers…', busy: true });
      await rpc();
      setWallet({ msg: kind === 'burner' ? 'Making your burner wallet…' : 'Waiting for your wallet…', busy: true });
      const player = kind === 'burner' ? burner() : await connectWallet();
      const bal = await balance(player.address);
      if (bal < LOW_BALANCE) {
        if (kind === 'wallet' && bal === 0n) throw new Error('This wallet has no Sepolia ETH. Use the burner, it gets topped up for you.');
        if (kind === 'burner') {
          // the top-up takes a block: let it land while the briefing plays; the first transaction waits for it
          let fueling: Promise<bigint> | null = null;
          player.fuel = () => (fueling ??= fund(player.address).catch(e => { fueling = null; throw e; }));
          player.fuel().catch(() => {});
        }
      }
      setWallet({ msg: `${short(player.address)} · ${bal < LOW_BALANCE && kind === 'burner' ? 'fuelling up' : `${eth(bal)} ETH`} · loading the encryption keys…`, busy: true });
      await loadFhevm();
      set({ mode: 'onchain', player });
      setWallet(null);
      start();
    } catch (e) {
      setWallet({ msg: (e as Error).message || 'Could not get a wallet ready.', busy: false, bad: true });
    }
  };

  const cycleQuality = () => setQuality(quality === 'low' ? 'medium' : quality === 'medium' ? 'high' : 'low');
  const toggleSound = () => { sfx.setMuted(!muted); set({ muted: !muted }); };
  const go = (p: Page) => { setPage(p); setSel(0); sfx.step(); };
  const items: Item[] = page === 'main' ? [
    // onchain is the game; practice is the fallback, so judges meet the encryption first
    { label: 'Play onchain', value: 'no wallet needed', action: () => { go('play'); void playOnchain('burner'); } },
    { label: 'Tutorial', value: 'first time? start here', action: () => start({ tutorial: true }) },
    { label: 'Practice', value: 'offline', action: () => { set({ mode: 'practice', player: null }); start(); } },
    { label: 'How to play', action: () => go('how') },
    { label: 'Settings', action: () => go('settings') },
    { label: 'Credits', action: () => go('credits') },
  ] : page === 'play' ? [
    { label: 'Play onchain', value: 'no wallet needed', action: () => playOnchain('burner') },
    { label: 'Use my wallet', value: 'Sepolia', action: () => playOnchain('wallet') },
    { label: 'Practice', value: 'offline', action: () => { set({ mode: 'practice', player: null }); start(); } },
    { label: 'Back', action: () => go('main') },
  ] : page === 'settings' ? [
    { label: 'Graphics', value: quality, action: cycleQuality },
    { label: 'Sound', value: muted ? 'off' : 'on', action: toggleSound },
    { label: 'Back', action: () => go('main') },
  ] : [{ label: 'Back', action: () => go('main') }];

  // once the city has loaded, fetch the encryption keys in the background, so Play onchain doesn't wait for them
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { loadFhevm().catch(() => {}); }, 1500);
    return () => clearTimeout(t);
  }, [ready]);

  useEffect(() => {
    if (phase !== 'start' || !ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); setSel(i => (i + 1) % items.length); sfx.step(); }
      if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); setSel(i => (i - 1 + items.length) % items.length); sfx.step(); }
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); const it = items[sel]; if (it && !it.locked) it.action?.(); }
      if (e.code === 'Escape' && page !== 'main') go('main');
    };
    const unlock = () => sfx.unlock();
    addEventListener('keydown', onKey); addEventListener('pointerdown', unlock, { once: true });
    return () => { removeEventListener('keydown', onKey); removeEventListener('pointerdown', unlock); };
  });
  if (phase !== 'start' || !ready) return null;

  return (
    <div className="title">
      <div className="title-shade" />
      <div className="title-col">
        <h1 className="title-logo">Heist City</h1>
        {page === 'how' && (
          <div className="title-page">
            <h2>How to play</h2>
            <p>The gold is in one of eight targets and three police roadblocks are hidden in the streets. The city sealed both onchain, encrypted. Nobody can read them, not even the game's creator.</p>
            <p>Walk or drive around. Scan to learn whether the gold is near (within 3 blocks) or far, and pay informants for tips. Careful: the police see every scan and tip on the public chain, and seal one more roadblock each time. Only you can decrypt the answers.</p>
            <p>Open the safe: at a target's door press E and guess its 3-digit code (digits 1 to 8). Each guess tells you how many digits are right, and you get 7 tries. Only a target whose safe you opened can be robbed.</p>
            <p>Open the map, pick that target, draw your getaway route to an exit and pull the heist. The outcome is computed while still encrypted, then every secret is revealed.</p>
            <dl className="title-keys">
              <dt>W A S D</dt><dd>Move</dd><dt>Shift</dt><dd>Run</dd><dt>F</dt><dd>Car</dd>
              <dt>Q</dt><dd>Scan</dd><dt>E</dt><dd>Talk, open a safe</dd><dt>M</dt><dd>City map and heist planner</dd>
            </dl>
          </div>
        )}
        {page === 'play' && (
          <div className="title-page">
            <h2>Play</h2>
            <p>Onchain, every scan, tip and safe guess is a real transaction to the Heist City contract on Sepolia, and each answer is decrypted for you alone. A wallet is made for you in this browser and topped up with test ETH, so you can just play.</p>
            <p>Zama computes on encrypted data, which takes a little while: the clock stops while you wait. Practice keeps the same rules in your browser, with no waiting.</p>
            {wallet && <p className={`title-wallet ${wallet.bad ? 'bad' : ''}`} role="status">{wallet.busy && <span className="spin" />}{wallet.msg}</p>}
            <p className="title-contract">Contract <a href={`${EXPLORER}/address/${GAME_ADDRESS}`} target="_blank" rel="noreferrer">{short(GAME_ADDRESS)}</a></p>
          </div>
        )}
        {page === 'credits' && (
          <div className="title-page">
            <h2>Credits</h2>
            <p>Landmarks: Tour Eiffel, Arc de Triomphe, Palais Garnier, Panthéon, Sacré-Cœur and Notre-Dame by Codriver / 9570-6198 Québec inc., CC BY 4.0. Map data © OpenStreetMap contributors.</p>
            <p>Cars by Daniel Zhabotinsky and SANYABEAST, CC BY 4.0. "Gourami - Luxury Saloon" by ministephen, CC BY 4.0 (edited). "Boeing737" by manilov.ap and "MD '84 Armored" by Daniel Zhabotinsky, CC BY 4.0 (edited). Characters: Microsoft Rocketbox, MIT.</p>
            <p>Sky, trees and textures: Poly Haven, CC0. Built on the Zama Protocol.</p>
            <p>Music: "Spy Glass", "Ethernight Club", "Night on the Docks" and "Hitman" (edited) by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 License, creativecommons.org/licenses/by/4.0. "Smooth Guitar Fanfare" (trimmed) by OwlishMedia, CC BY 4.0. "Dark Stinger 1" by Kresiek The Furry, CC0.</p>
            <p>Voices: briefing dialogue and the Zama advert generated with ElevenLabs (elevenlabs.io), voices "George", "Liam" and "Sarah".</p>
            <p>Sounds: "Radar Bleep" by dklon and "Car tire squeal skid loop" by qubodup, CC BY 3.0 (both edited). Interface, RPG and sci-fi sounds by Kenney (kenney.nl), CC0. More CC0 sounds by Fantozzi, qubodup, looneybits, ggbotnet, bmaczero, rubberduck, ignasd and fupi via OpenGameArt.</p>
          </div>
        )}
        <ul className="title-menu" role="menu">
          {items.map((it, i) => (
            <li key={it.label} role="none">
              <button role="menuitem" className={`${i === sel ? 'on' : ''} ${it.locked ? 'locked' : ''}`}
                onMouseEnter={() => { if (i !== sel) setSel(i); }}
                onClick={() => { if (!it.locked) it.action?.(); }} aria-disabled={it.locked}>
                <span>{it.label}</span>
                {it.value && <em>{it.value}</em>}
                {it.locked && <LockIcon />}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="title-foot">
        <span>v0.1 · Sepolia testnet · built on the Zama Protocol</span>
        <span className="title-disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</span>
      </div>
    </div>
  );
}

/** Text that types itself out, the way the informant says it. */
function Typed({ text, cps = 48 }: { text: string; cps?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const t0 = performance.now(); let raf = 0;
    const step = () => { const k = Math.min(text.length, Math.floor(((performance.now() - t0) / 1000) * cps)); setN(k); if (k < text.length) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, cps]);
  return <>{text.slice(0, n)}<span className="typed-rest" aria-hidden>{text.slice(n)}</span></>;
}

export function InformantDialog() {
  const id = useGame(s => s.dialog);
  const asked = useGame(s => s.askedInformants);
  const cash = useGame(s => s.cash);
  const ask = useGame(s => s.ask);
  const news = useGame(s => s.lastClue);
  const set = useGame(s => s.set);
  const [exit, setExit] = useState<number | null>(null);
  const [answer, setAnswer] = useState<{ id: string; value: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const inf = informantById(id);
  if (!inf) return null;
  const already = asked.includes(inf.id);
  const noBudget = !already && (asked.length >= 2 || cash < 500);
  const shown = answer && answer.id === inf.id ? answer.value : null;
  const close = () => { set({ dialog: null }); setExit(null); };
  const onAsk = async () => {
    if (inf.needsExit && exit === null) return;
    setPending(true);
    const v = await ask(inf.id, exit ?? 0);
    setPending(false);
    if (v !== null) { sfx.decrypt(); setAnswer({ id: inf.id, value: v }); }
  };
  const answerText = shown === null ? '' : inf.id === 'bartender'
    ? (shown ? 'The gold is on the east side.' : 'The gold is on the west side.')
    : inf.id === 'cabbie' ? (shown ? 'At least one roadblock sits in the north half.' : 'The north half is clear of roadblocks.')
    : (shown ? `There is a roadblock next to the ${EXITS[exit ?? 0].name}.` : `The ${EXITS[exit ?? 0].name} looks clear.`);
  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet npc" role="dialog" aria-labelledby="npc-name">
        <header><h2>Informant</h2><button className="xbtn" onClick={close}>Leave · Esc</button></header>
        <div className="npc-body">
          <CoachInline />
          <div className="npc-head">
            <div className="avatar" style={{ background: inf.color }}>{inf.initial}</div>
            <div><h3 id="npc-name">{inf.name}</h3><p>{inf.role}</p></div>
          </div>
          <p className="quote"><Typed text={inf.line} /></p>
          <div className="question"><small>YOUR QUESTION · THE ANSWER COMES BACK AS AN ENCRYPTED ebool</small>{inf.question}</div>
          {inf.needsExit && !already && (
            <div className="row">{EXITS.map((e, i) => <button key={e.name} className={`btn ${exit === i ? 'primary' : ''}`} onClick={() => setExit(i)}>{e.name}</button>)}</div>
          )}
          {shown !== null && (
            <div className="answer stamped">
              <span className={`val ${shown ? 'YES' : 'NO'}`}>{shown ? 'YES' : 'NO'}</span>
              <div>
                <p><Typed text={answerText} /></p>
                {news && news.kind === 'tip' && (
                  // what the tip changed: suspects crossed off, or streets marked on your map
                  <em className="answer-effect">
                    {inf.id === 'bartender'
                      ? (news.ruledOut ? `Ruled out ${news.ruledOut} target${news.ruledOut === 1 ? '' : 's'} · ${news.left} of 8 left` : `No target ruled out · ${news.left} of 8 left`)
                      : `${news.risky ? `${news.risky} street block${news.risky === 1 ? '' : 's'} marked risky` : 'No new risky streets'}${news.clear ? ` · ${news.clear} marked clear` : ''} on your map`}
                  </em>
                )}
                <small className="answer-note">Decrypted for you alone · see it in your casebook (C)</small>
              </div>
            </div>
          )}
          <div className="row">
            <button className="btn primary" disabled={already || noBudget || pending || (inf.needsExit && exit === null)} onClick={onAsk}>
              {pending ? 'Computing on ciphertext…' : already ? 'Already asked' : noBudget ? 'No budget left' : inf.needsExit && exit === null ? 'Pick an exit first' : 'Pay €500 and ask'}
            </button>
            <button className="btn" onClick={close}>Leave</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PlanBoard() {
  const g = useGame();
  if (!g.planOpen) return null;
  const { target, route, pings, intel } = g;
  const next = nextCells(target, route);
  const valid = routeValid(target, route);
  const feasible = VAULTS.map((_, i) => vaultFeasible(i, pings, intel));
  const left = feasible.filter(Boolean).length;

  const click = (i: number) => {
    const { r, c } = cellOf(i); const vi = vaultAt(r, c);
    const notOpen = (v: number) => !g.cracked.includes(v);
    const lockMsg = (v: number) => g.lockedOut.includes(v) ? `The safe at ${VAULTS[v].name} is locked for good. Pick another target.` : `Open the safe at ${VAULTS[v].name} first: walk to its door and press E.`;
    if (vi >= 0 && notOpen(vi) && (target === null || route.length === 0)) { g.showToast(lockMsg(vi), 3400); return; }
    if (target === null) { if (vi >= 0) { g.setPlan(vi, []); sfx.step(); } else g.showToast('Pick a target first.'); return; }
    if (vi === target && route.length === 0) { g.setPlan(null, []); return; }
    if (route.length && route[route.length - 1] === i) { g.setPlan(target, route.slice(0, -1)); return; }
    if (next.includes(i)) { g.setPlan(target, [...route, i]); sfx.step(); return; }
    if (vi >= 0 && route.length === 0) { g.setPlan(vi, []); return; }
    g.showToast('Pick a glowing cell next to the end of your route.');
  };

  const L = route.length;
  const lastExit = valid ? EXITS[exitAt(cellOf(route[L - 1]).r, cellOf(route[L - 1]).c)] : null;
  return (
    <div className="overlay">
      <div className="sheet plan" role="dialog" aria-labelledby="plan-title">
        <header><h2 id="plan-title">Plan the heist</h2><button className="xbtn" onClick={g.closeOverlays}>Back to the street · Esc</button></header>
        <div className="plan-body">
          <div>
            <div className="board">
              {Array.from({ length: 64 }, (_, i) => {
                const { r, c } = cellOf(i); const vi = vaultAt(r, c), ei = exitAt(r, c);
                const cls = ['cell', cellRisk(r, c, intel)];
                if (g.tutorial && ((g.tutStep === 6 && i === 5 * 8) || (g.tutStep === 7 && i === 4 * 8))) cls.push('tut');
                if (vi >= 0) { cls.push('vault'); if (!feasible[vi]) cls.push('ruled'); if (target === vi) cls.push('target'); cls.push(g.cracked.includes(vi) ? 'opened' : g.lockedOut.includes(vi) ? 'sealedv' : 'shut'); }
                if (ei >= 0) cls.push('exit');
                const ri = route.indexOf(i); if (ri >= 0) cls.push('route');
                if (next.includes(i)) cls.push('next');
                const pg = pings.find(p => p.r === r && p.c === c);
                return (
                  <button key={i} className={cls.join(' ')} onClick={() => click(i)} aria-label={`${cname(r, c)}${vi >= 0 ? ' ' + VAULTS[vi].name : ''}${ei >= 0 ? ' exit ' + EXITS[ei].name : ''}`}>
                    <span className="cn">{cname(r, c)}</span>
                    {vi >= 0 && <span className="stack"><LockIcon open={g.cracked.includes(vi)} /><span className="vn">{VAULTS[vi].short}</span></span>}
                    {ei >= 0 && <span className="et">{EXITS[ei].name.toUpperCase()}</span>}
                    {ri >= 0 && <span className="ri">{ri + 1}</span>}
                    {pg && <i className={`pm ${pg.result}`}>{pg.result[0]}</i>}
                  </button>
                );
              })}
            </div>
            <div className="legend">
              <span><i className="lg hot" />Near scan</span><span><i className="lg cold" />Far scan</span>
              <span><i className="lg risky" />Roadblock risk</span><span><i className="lg safe" />Clear, per your tips</span><span><i className="lg exit" />Exit</span>
            </div>
          </div>
          <div className="plan-side">
            <CoachInline />
            <section>
              <h3><span className="n">1</span>Pick the target</h3>
              <p>{pings.length || intel.length ? `Worked out in your browser from your decrypted tips. ${left} of 8 targets still fit:` : 'No tips yet, so all 8 targets are possible. Scan or ask an informant to narrow it down.'}</p>
              <div className="chips">{VAULTS.map((v, i) => <button key={v.short} className={`chip ${feasible[i] ? 'ok' : 'no'} ${g.cracked.includes(i) ? 'opened' : ''} ${target === i ? 'picked' : ''}`} onClick={() => click(v.r * 8 + v.c)}>{g.cracked.includes(i) ? '🔓 ' : ''}{v.short}</button>)}</div>
              <p className="plan-warn">{g.cracked.length ? `Safes open: ${g.cracked.map(i => VAULTS[i].short).join(', ')}. Only these can be hit.` : 'No safe open yet. Walk to a target\'s door and press E to guess its code.'}</p>
            </section>
            <section>
              <h3><span className="n">2</span>Draw the escape route</h3>
              <p>Click a glowing cell next to the target, then step cell by cell to any exit. Up to {MAX_ROUTE} cells. Click the last cell again to undo it.</p>
              <p className="plan-warn">The police have sealed <b>{g.roadblocks}</b> roadblocks somewhere on this grid. Steer around the streets your tips marked risky: one wrong cell and you are caught.</p>
              <p className="mono routeinfo">
                {target === null ? (g.cracked.length ? 'Choose an opened target on the board first.' : 'Open a safe first: walk to a target\'s door and press E.')
                  : !L ? `Start next to ${VAULTS[target].short} (${cname(VAULTS[target].r, VAULTS[target].c)}).`
                  : `${route.map(i => cname(cellOf(i).r, cellOf(i).c)).join(' → ')}  (${L}/${MAX_ROUTE})${lastExit ? `  ✓ out by the ${lastExit.name}` : ''}`}
              </p>
              <div className="row">
                <button className="btn" onClick={() => (L ? g.setPlan(target, route.slice(0, -1)) : g.setPlan(null, []))}>Undo step</button>
                <button className="btn" onClick={() => g.setPlan(target, [])}>Clear route</button>
              </div>
            </section>
            <section>
              <h3><span className="n">3</span>Encrypt and commit</h3>
              <pre className="encbox">{`commitPlan(target, route[8], proof)
target   euint8   ${target === null ? '—' : VAULTS[target].short} → 0x••••
route    8 × euint8   ${L} real + ${MAX_ROUTE - L} padding
Padding hides how long your route is.
All 9 values are encrypted in this tab before they leave it.`}</pre>
            </section>
            <button className="crack wide" disabled={!valid} onClick={g.commit}>Encrypt &amp; go <span className="crack-lock"><LockIcon /></span></button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A number that counts up from zero, for the score. */
function CountUp({ to, ms = 1400 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now(); let raf = 0;
    const step = () => { const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - k) ** 3; setV(Math.round(to * e)); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>€{v.toLocaleString('en-US')}</>;
}

/** The clock ran out before any safe was open: no heist to pull, so the night ends here, with a way back in. */
export function TimeUp() {
  const g = useGame();
  if (!g.timeUp || g.phase !== 'explore') return null;
  return (
    <div className="overlay">
      <div className="sheet timeup" role="dialog" aria-labelledby="timeup-title">
        <header><h2 id="timeup-title">Time's up</h2></header>
        <div className="timeup-body">
          <p>The police closed the quarter before you opened a safe. No safe, no heist: you walk away empty-handed.</p>
          <p className="timeup-tip">Next time: scan to narrow the targets, then walk to the right target's door, press <kbd>E</kbd> and crack its 3-digit code. Only a target whose safe you opened can be hit.</p>
          <div className="row"><button className="btn primary big" onClick={() => g.playAgain()}>Play again</button></div>
        </div>
      </div>
    </div>
  );
}

export function ResultPanel() {
  const g = useGame();
  const [verify, setVerify] = useState(false);
  const [record, setRecord] = useState<{ best: number; isNew: boolean } | null>(null);
  const rv = g.revealed;
  const score = rv ? scoreRound(rv.outcome, g.tutorial ? 0 : g.timeAtCommit, g.cash) : null;
  // the personal best is checked once per round, when the result first opens
  useEffect(() => {
    if (!g.resultOpen || !score || g.tutorial) { setRecord(null); return; }
    const prev = bestScore(), isNew = recordScore(score.total);
    setRecord({ best: isNew ? score.total : prev, isNew });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.resultOpen, rv]);
  if (!g.resultOpen || !rv || !score) return null;
  // recompute the outcome here from the revealed secrets, so the player does not have to trust finalize()
  const local = resolveOutcome(rv.target, rv.route, rv.gold, rv.roadblocks, rv.opened);
  const agrees = local.outcome === rv.outcome && local.caughtAt === rv.caughtAt;
  const gv = VAULTS[rv.gold], tv = VAULTS[rv.target];
  const caughtCell = rv.caughtAt >= 0 ? rv.route[rv.caughtAt] : null;
  const last = rv.route.length ? cellOf(rv.route[rv.route.length - 1]) : null;
  const ex = last ? EXITS[exitAt(last.r, last.c)] : null;
  // time on the round's clock up to the commit (the cinematics don't count); the tutorial has no clock
  const secs = g.tutorial ? Math.round((performance.now() - g.startedAt) / 1000) : Math.round(300 - g.timeAtCommit);
  const T = {
    escape: ['Clean getaway', `You cracked ${tv.name} and slipped out by the ${ex?.name}. The cop never saw your route, and you never saw their roadblocks.`],
    busted: [`Busted at ${caughtCell !== null ? cname(cellOf(caughtCell).r, cellOf(caughtCell).c) : ''}`, `Your route ran into a roadblock that was sealed before you started. ${rv.target === rv.gold ? 'You had the right target, too.' : `The gold was in ${gv.name} anyway.`}`],
    empty: rv.target === rv.gold
      ? ['Safe still shut', `The gold was right there in ${gv.name}, but its safe was never opened. You got out clean by the ${ex?.name} with nothing.`]
      : ['Empty safe', `You got out clean by the ${ex?.name}, but the gold was in ${gv.name}.`],
  }[rv.outcome];
  return (
    <div className="overlay">
      <div className="sheet result" role="dialog">
        <div className={`res-hero ${rv.outcome}`}>
          <div className="res-stars" aria-label={`${score.stars} of 3 stars`}>
            {[0, 1, 2].map(i => <span key={i} className={i < score.stars ? 'on' : ''} style={{ animationDelay: `${0.25 + i * 0.28}s` }}>★</span>)}
          </div>
          <small className="res-rank">{score.rank}</small>
          <h2>{T[0]}</h2><p>{T[1]}</p>
        </div>
        <div className="res-score">
          <div className="res-total"><small>Score</small><b><CountUp to={score.total} /></b>
            {record && <em className={record.isNew ? 'new' : ''}>{record.isNew ? 'New personal best' : `Best: €${record.best.toLocaleString('en-US')}`}</em>}
          </div>
          <ul className="res-parts">
            {score.parts.map(p => <li key={p.label} className={p.value ? '' : 'zero'}><span>{p.label}</span><b>€{p.value.toLocaleString('en-US')}</b></li>)}
          </ul>
          <ul className="res-goals">
            <li className={rv.outcome !== 'busted' ? 'ok' : ''}>Get out without being caught</li>
            <li className={rv.outcome === 'escape' ? 'ok' : ''}>Take the target that holds the gold</li>
            <li className={rv.outcome === 'escape' && g.timeAtCommit >= FAST_LEFT ? 'ok' : ''}>Commit with 2:00 or more on the clock</li>
          </ul>
        </div>
        <div className="res-stats">
          {[[`${g.pings.length}/3`, 'Scans used'], [`${g.askedInformants.length}/2`, 'Informants'], [`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 'Round time'], [`€${g.cash.toLocaleString('en-US')}`, 'Cash kept']]
            .map(([b, s]) => <div key={s}><b>{b}</b><small>{s}</small></div>)}
        </div>
        {/* the haul is the one secret the reveal keeps: an ERC-7984 amount only this player can decrypt */}
        <div className={`res-loot ${rv.haul ? 'won' : ''}`}>
          <LockIcon open={!!rv.haul} />
          <div>
            <b>{rv.haul ? `${rv.haul} gold bars carried off` : 'No gold bars this time'}</b>
            <small>{g.mode === 'onchain' && rv.bars !== null
              ? `Paid in HeistGold, a confidential token (ERC-7984). Your balance: ${rv.bars} bars. Everyone can see you got away; only you can see how much.`
              : 'Onchain, a getaway pays this haul in HeistGold, a confidential token: everyone sees that you got away, only you see how much.'}</small>
          </div>
        </div>
        {verify && (
          <div className="verify">
            <div className="vwrap"><table>
              <thead><tr><th>Decrypted value</th><th>Cleartext</th><th>Handle / source</th></tr></thead>
              <tbody>
                <tr><td>Gold target</td><td className="mono">{gv.short} ({cname(gv.r, gv.c)}) = {rv.gold}</td><td className="mono">{short(rv.handles.gold)}</td></tr>
                <tr><td>Roadblocks</td><td className="mono">{rv.roadblocks.filter(i => i < 64).map(i => `${cname(cellOf(i).r, cellOf(i).c)} = ${i}`).join(', ')}</td><td className="mono">{rv.handles.roadblocks.map(short).join(' ')}</td></tr>
                <tr><td>Your target</td><td className="mono">{tv.short} = {rv.target}</td><td className="mono">commitPlan</td></tr>
                <tr><td>Its safe</td><td className="mono">{rv.opened ? 'open' : 'shut'}</td><td className="mono">trySafe, revealed at resolve</td></tr>
                <tr><td>Your route</td><td className="mono">{rv.route.map(i => cname(cellOf(i).r, cellOf(i).c)).join(' → ')}</td><td className="mono">8 × euint8, padded</td></tr>
                <tr><td>caught</td><td className="mono">eq(route[k], roadblock) for every pair → {String(rv.caughtAt >= 0)}</td><td /></tr>
                <tr><td>success</td><td className="mono">eq(target, gold) ∧ safe open ∧ ¬caught → {String(rv.outcome === 'escape')}</td><td /></tr>
                <tr><td>Browser recompute</td>{agrees
                  ? <td className="ok" colSpan={2}>✓ Your browser got the same result from the revealed secrets. {g.mode === 'onchain' ? 'KMS signatures were checked onchain by FHE.checkSignatures.' : 'Practice round: nothing was sent onchain.'}</td>
                  : <td className="bad" colSpan={2}>✕ Your browser got {local.outcome}, finalize() said {rv.outcome}.</td>}</tr>
              </tbody>
            </table></div>
            <div className="vwrap"><table>
              <thead><tr><th>{g.mode === 'onchain' ? 'Transaction on Sepolia' : 'Transaction (practice, simulated)'}</th><th>Hash</th><th>What it did</th></tr></thead>
              <tbody>{g.client.txs.map(t => <tr key={t.hash}><td className="mono">{t.fn}</td><td className="mono">{g.mode === 'onchain' ? <a href={txUrl(t.hash)} target="_blank" rel="noreferrer">{short(t.hash)}</a> : short(t.hash)}</td><td>{t.note}</td></tr>)}</tbody>
            </table></div>
          </div>
        )}
        <div className="res-actions">
          <button className="btn" onClick={() => setVerify(v => !v)}>{verify ? 'Hide verification' : 'Verify this round'}</button>
          <button className="btn primary big" onClick={() => { setVerify(false); g.playAgain(); }}>Play again <kbd>R</kbd></button>
        </div>
      </div>
    </div>
  );
}

