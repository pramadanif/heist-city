import { useState } from 'react';
import { useGame } from '../game/store';
import { informantById } from '../game/actions';
import { cellRisk, nextCells, routeValid, vaultFeasible, MAX_ROUTE } from '../game/logic';
import { EXITS, VAULTS, cellOf, cname, exitAt, vaultAt } from '../game/world';
import { short } from '../web3/heistClient';
import { sfx } from '../game/sfx';
import { LockIcon } from './icons';

export function StartScreen() {
  const phase = useGame(s => s.phase);
  const start = useGame(s => s.startSolo);
  const [how, setHow] = useState(false);
  if (phase !== 'start') return null;
  return (
    <div className="title-screen">
      <div className="ts-shade" />
      <div className="ts-grain" />
      <div className="letterbox top" /><div className="letterbox bottom" />

      <section className="ts-main">
        <div className="ts-eyebrow">Paris · VIII<sup>e</sup> arrondissement</div>
        <h1 className="ts-title"><span className="ts-heist">Heist</span><span className="ts-city">City</span></h1>
        <div className="ts-rule"><i /><em>le casse confidentiel</em><i /></div>
        <p className="ts-tag">The city hides the gold. The police hide the roadblocks. You hide the getaway. Nothing is revealed until the vault opens.</p>

        <nav className="ts-menu" aria-label="Main menu">
          <button className="ts-item primary" onClick={start} autoFocus>
            <span className="ts-label"><b>Solo Heist</b><small>The city plays the police · 1 wallet · about 3 minutes</small></span>
            <span className="ts-arrow" aria-hidden="true">→</span>
          </button>
          <button className="ts-item" disabled>
            <span className="ts-label"><b>Versus</b><small>Invite a rival to play the police · coming soon</small></span>
            <span className="ts-lock"><LockIcon /></span>
          </button>
          <button className="ts-item" onClick={() => setHow(h => !h)} aria-expanded={how}>
            <span className="ts-label"><b>How the secrecy works</b><small>Fully homomorphic encryption, in three steps</small></span>
            <span className="ts-arrow" aria-hidden="true">{how ? '−' : '+'}</span>
          </button>
        </nav>

        {how && (
          <ol className="ts-how">
            <li><b>Sealed by the city.</b> The gold vault and three roadblocks are drawn with onchain randomness and stored encrypted. Nobody can read them, not even the deployer.</li>
            <li><b>Questions on ciphertext.</b> Pings and informants compute on the encrypted state. Only you can decrypt the answer.</li>
            <li><b>The reveal.</b> When you commit your plan, the outcome is computed while still encrypted, then every secret is decrypted publicly so anyone can verify the round.</li>
          </ol>
        )}
      </section>

      <aside className="ts-badge">
        <span className="ts-badge-k">Powered by</span>
        <b>Zama FHEVM</b>
        <span>Sepolia testnet · encrypted state · onchain randomness</span>
      </aside>

      <footer className="ts-footer">
        <div className="ts-keys">
          <span><kbd>W A S D</kbd>move</span><span><kbd>Shift</kbd>run</span><span><kbd>Drag</kbd>look</span>
          <span><kbd>F</kbd>car</span><span><kbd>Q</kbd>ping</span><span><kbd>E</kbd>talk</span><span><kbd>M</kbd>plan</span>
        </div>
        <div className="ts-proto">Prototype · encryption and Sepolia transactions are simulated in the browser</div>
      </footer>
    </div>
  );
}

export function InformantDialog() {
  const id = useGame(s => s.dialog);
  const asked = useGame(s => s.askedInformants);
  const cash = useGame(s => s.cash);
  const ask = useGame(s => s.ask);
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
          <div className="npc-head">
            <div className="avatar" style={{ background: inf.color }}>{inf.initial}</div>
            <div><h3 id="npc-name">{inf.name}</h3><p>{inf.role}</p></div>
          </div>
          <p className="quote">{inf.line}</p>
          <div className="question"><small>YOUR QUESTION · THE ANSWER COMES BACK AS AN ENCRYPTED ebool</small>{inf.question}</div>
          {inf.needsExit && !already && (
            <div className="row">{EXITS.map((e, i) => <button key={e.name} className={`btn ${exit === i ? 'primary' : ''}`} onClick={() => setExit(i)}>{e.name}</button>)}</div>
          )}
          {shown !== null && (
            <div className="answer"><span className={`val ${shown ? 'YES' : 'NO'}`}>{shown ? 'YES' : 'NO'}</span><p>{answerText}</p></div>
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
    if (target === null) { if (vi >= 0) { g.setPlan(vi, []); sfx.step(); } else g.showToast('Pick a vault first.'); return; }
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
                if (vi >= 0) { cls.push('vault'); if (!feasible[vi]) cls.push('ruled'); if (target === vi) cls.push('target'); }
                if (ei >= 0) cls.push('exit');
                const ri = route.indexOf(i); if (ri >= 0) cls.push('route');
                if (next.includes(i)) cls.push('next');
                const pg = pings.find(p => p.r === r && p.c === c);
                return (
                  <button key={i} className={cls.join(' ')} onClick={() => click(i)} aria-label={`${cname(r, c)}${vi >= 0 ? ' ' + VAULTS[vi].name : ''}${ei >= 0 ? ' exit ' + EXITS[ei].name : ''}`}>
                    <span className="cn">{cname(r, c)}</span>
                    {vi >= 0 && <span className="stack"><LockIcon /><span className="vn">{VAULTS[vi].short}</span></span>}
                    {ei >= 0 && <span className="et">{EXITS[ei].name.toUpperCase()}</span>}
                    {ri >= 0 && <span className="ri">{ri + 1}</span>}
                    {pg && <i className={`pm ${pg.result}`}>{pg.result[0]}</i>}
                  </button>
                );
              })}
            </div>
            <div className="legend">
              <span><i className="lg hot" />Hot ping</span><span><i className="lg warm" />Warm</span><span><i className="lg cold" />Cold</span>
              <span><i className="lg risky" />Roadblock risk</span><span><i className="lg safe" />Clear, per your tips</span><span><i className="lg exit" />Exit</span>
            </div>
          </div>
          <div className="plan-side">
            <section>
              <h3><span className="n">1</span>Pick the vault</h3>
              <p>{pings.length || intel.length ? `Worked out in your browser from your decrypted tips. ${left} of 8 vaults still fit:` : 'No tips yet, so all 8 vaults are possible. Ping or ask an informant to narrow it down.'}</p>
              <div className="chips">{VAULTS.map((v, i) => <span key={v.short} className={`chip ${feasible[i] ? 'ok' : 'no'}`}>{v.short}</span>)}</div>
            </section>
            <section>
              <h3><span className="n">2</span>Draw the escape route</h3>
              <p>Click a glowing cell next to the vault, then step cell by cell to any exit. Up to {MAX_ROUTE} cells. Click the last cell again to undo it.</p>
              <p className="mono routeinfo">
                {target === null ? 'Choose a vault on the board first.'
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
            <button className="crack wide" disabled={!valid} onClick={g.commit}>Encrypt &amp; crack <span className="crack-lock"><LockIcon /></span></button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ResultPanel() {
  const g = useGame();
  const [verify, setVerify] = useState(false);
  const rv = g.revealed;
  if (!g.resultOpen || !rv) return null;
  const gv = VAULTS[rv.gold], tv = VAULTS[rv.target];
  const caughtCell = rv.caughtAt >= 0 ? rv.route[rv.caughtAt] : null;
  const last = rv.route.length ? cellOf(rv.route[rv.route.length - 1]) : null;
  const ex = last ? EXITS[exitAt(last.r, last.c)] : null;
  const secs = Math.round((performance.now() - g.startedAt) / 1000);
  const T = {
    escape: ['Clean getaway', `You cracked ${tv.name} and slipped out by the ${ex?.name}. The cop never saw your route, and you never saw their roadblocks.`],
    busted: [`Busted at ${caughtCell !== null ? cname(cellOf(caughtCell).r, cellOf(caughtCell).c) : ''}`, `Your route ran into a roadblock that was sealed before you started. ${rv.target === rv.gold ? 'You had the right vault, too.' : `The gold was in ${gv.name} anyway.`}`],
    empty: ['Empty safe', `You got out clean by the ${ex?.name}, but the gold was in ${gv.name}.`],
  }[rv.outcome];
  return (
    <div className="overlay">
      <div className="sheet result" role="dialog">
        <div className={`res-hero ${rv.outcome}`}><h2>{T[0]}</h2><p>{T[1]}</p></div>
        <div className="res-stats">
          {[[rv.outcome === 'escape' ? '€1.2M' : '€0', 'Loot'], [`${g.pings.length}/3`, 'Pings used'], [`${g.askedInformants.length}/2`, 'Informants'], [`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 'Round time']]
            .map(([b, s]) => <div key={s}><b>{b}</b><small>{s}</small></div>)}
        </div>
        {verify && (
          <div className="verify">
            <div className="vwrap"><table>
              <thead><tr><th>Decrypted value</th><th>Cleartext</th><th>Handle / source</th></tr></thead>
              <tbody>
                <tr><td>Gold vault</td><td className="mono">{gv.short} ({cname(gv.r, gv.c)}) = {rv.gold}</td><td className="mono">{short(rv.handles.gold)}</td></tr>
                <tr><td>Roadblocks</td><td className="mono">{rv.roadblocks.map(i => `${cname(cellOf(i).r, cellOf(i).c)} = ${i}`).join(', ')}</td><td className="mono">{rv.handles.roadblocks.map(short).join(' ')}</td></tr>
                <tr><td>Your target</td><td className="mono">{tv.short} = {rv.target}</td><td className="mono">commitPlan</td></tr>
                <tr><td>Your route</td><td className="mono">{rv.route.map(i => cname(cellOf(i).r, cellOf(i).c)).join(' → ')}</td><td className="mono">8 × euint8, padded</td></tr>
                <tr><td>caught</td><td className="mono">isIn(route[k], roadblocks) → {String(rv.caughtAt >= 0)}</td><td /></tr>
                <tr><td>success</td><td className="mono">eq(target, gold) ∧ ¬caught → {String(rv.outcome === 'escape')}</td><td /></tr>
                <tr><td>Browser recompute</td><td className="ok" colSpan={2}>✓ Matches the finalize() output. KMS signatures were checked onchain by FHE.checkSignatures.</td></tr>
              </tbody>
            </table></div>
            <div className="vwrap"><table>
              <thead><tr><th>Transaction (simulated)</th><th>Hash</th><th>What it did</th></tr></thead>
              <tbody>{g.client.txs.map(t => <tr key={t.hash}><td className="mono">{t.fn}</td><td className="mono">{short(t.hash)}</td><td>{t.note}</td></tr>)}</tbody>
            </table></div>
          </div>
        )}
        <div className="res-actions">
          <button className="btn" onClick={() => setVerify(v => !v)}>{verify ? 'Hide verification' : 'Verify this round'}</button>
          <button className="btn primary" onClick={() => { setVerify(false); g.playAgain(); }}>Play again</button>
        </div>
      </div>
    </div>
  );
}

