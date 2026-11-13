// The casebook: the detective work in one place. Every target as a card that says whether it is still a suspect
// and which clue ruled it out, every clue with what it told you, and the informants you have not visited yet.
import { useGame } from '../game/store';
import { INFORMANT_NAMES, vaultStatus } from '../game/clues';
import { EXITS, INFORMANTS, VAULTS, cname } from '../game/world';
import { LockIcon } from './icons';
import { LOCK } from '../game/lock';
import { short } from '../web3/heistClient';
import { txUrl } from '../web3/realClient';

/** What each public transaction gives away, in the police's eyes. */
const SEEN: [RegExp, string][] = [
  [/^startSolo/, 'a round began · gold and roadblocks: encrypted'],
  [/^scan/, 'you scanned · where and the answer: encrypted'],
  [/^askInformant/, 'you paid an informant · the answer: encrypted'],
  [/^reportSighting/, 'a patrol saw you'],
  [/^trySafe/, 'you tried this safe · your guess and how close: encrypted'],
  [/^commitPlan/, 'a plan is in · target and route: encrypted'],
];

const SAYS = { NEAR: 'gold within 3 blocks', FAR: 'gold 4 or more blocks away' } as const;

/** The eight suspects as a strip under the objective: lit while possible, struck through once ruled out. */
export function SuspectStrip() {
  const pings = useGame(s => s.pings), intel = useGame(s => s.intel), target = useGame(s => s.target);
  const st = VAULTS.map((_, i) => vaultStatus(i, pings, intel));
  const left = st.filter(x => x.possible).length;
  return (
    <div className="suspects" aria-label={`${left} of 8 targets still possible`}>
      {VAULTS.map((v, i) => (
        <span key={v.short} className={`sus ${st[i].possible ? (left === 1 ? 'last' : 'live') : 'dead'} ${target === i ? 'picked' : ''}`} title={`${v.name}: ${st[i].reason}`}>
          <i style={{ background: v.neon }} />{v.short}
        </span>
      ))}
      <kbd>C</kbd>
    </div>
  );
}

export function Casebook() {
  const g = useGame();
  if (!g.casebookOpen) return null;
  const st = VAULTS.map((_, i) => vaultStatus(i, g.pings, g.intel));
  const left = st.filter(x => x.possible).length;
  const clues = [
    ...g.pings.map((p, k) => ({ key: `p${k}`, who: `Scan ${k + 1} at ${cname(p.r, p.c)}`, what: `${p.result}: ${SAYS[p.result]}`, tone: p.result })),
    ...g.intel.map((it, k) => ({
      key: `i${k}`, who: `${INFORMANT_NAMES[it.kind]}'s tip`,
      what: it.kind === 'bartender' ? `The gold is on the ${it.answer ? 'east' : 'west'} side`
        : it.kind === 'cabbie' ? (it.answer ? 'A roadblock sits in the north half' : 'The north half is clear of roadblocks')
        : (it.answer ? `A roadblock waits by the ${EXITS[it.exit].name}` : `The ${EXITS[it.exit].name} looks clear`),
      tone: it.answer ? 'YES' : 'NO',
    })),
  ];
  const unvisited = INFORMANTS.filter(i => !g.askedInformants.includes(i.id));
  const close = () => g.set({ casebookOpen: false });
  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet casebook" role="dialog" aria-labelledby="cb-title">
        <header><h2 id="cb-title">Casebook</h2><button className="xbtn" onClick={close}>Close · C</button></header>
        <div className="cb-body">
          <section>
            <h3>{left === 1 ? 'One suspect left' : `${left} of 8 targets could hold the gold`}</h3>
            <div className="cb-cards">
              {VAULTS.map((v, i) => (
                <article key={v.short} className={`cb-card ${st[i].possible ? (left === 1 ? 'last' : 'live') : 'dead'}`}>
                  <header><i style={{ background: v.neon }} /><b>{v.name}</b><small>{cname(v.r, v.c)}</small></header>
                  <p>{st[i].reason}</p>
                  <p className="cb-lock">{g.cracked.includes(i) ? 'Safe: open' : g.lockedOut.includes(i) ? 'Safe: locked for good' : g.lockTries[i]?.length ? `Safe: ${g.lockTries[i].length} of ${LOCK.tries} guesses used` : 'Safe: not tried'}</p>
                  {!st[i].possible && <span className="cb-stamp">Ruled out</span>}
                  {st[i].possible && left === 1 && <span className="cb-stamp gold">The gold is here</span>}
                </article>
              ))}
            </div>
          </section>
          <section className="cb-side">
            <h3>Clues <small>decrypted for you alone</small></h3>
            {clues.length ? (
              <ul className="cb-clues">{clues.map(c => <li key={c.key}><i className={`tone ${c.tone}`} /><b>{c.who}</b><span>{c.what}</span></li>)}</ul>
            ) : <p className="cb-empty">No clues yet. Scan with Q where you stand, or find an informant and press E.</p>}
            <h3>Still to visit</h3>
            <ul className="cb-who">
              {unvisited.map(i => <li key={i.id}><span className="avatar sm" style={{ background: i.color }}>{i.initial}</span><b>{i.name}</b><span>{i.question}</span></li>)}
              {!unvisited.length && <li className="cb-empty">You have heard from every informant.</li>}
            </ul>
            <h3>What the police see <small>public, on the chain</small></h3>
            <ul className="cb-police">
              {g.client.txs.filter(t => SEEN.some(([re]) => re.test(t.fn))).map(t => (
                <li key={t.hash}>
                  <b>{t.fn.replace(/\(.*/, '()')}</b>
                  <span>{SEEN.find(([re]) => re.test(t.fn))![1]}</span>
                  {g.mode === 'onchain' ? <a href={txUrl(t.hash)} target="_blank" rel="noreferrer">{short(t.hash)}</a> : <code>{short(t.hash)}</code>}
                </li>
              ))}
            </ul>
            <p className="cb-note"><LockIcon /> They see that you acted, so they add a roadblock. They never see where you scanned or what you learned.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
