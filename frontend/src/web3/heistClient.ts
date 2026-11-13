// The game talks to the chain only through HeistClient. MockHeistClient keeps the secrets in a
// closure, exactly like ciphertexts the UI cannot read, and only hands them over at finalize.
// The real client (wagmi + @zama-fhe/react-sdk + HeistCity.sol) will implement the same interface.
import { informantAnswer, pingResult, resolveOutcome, type Heat, type Intel, type Outcome } from '../game/logic';
import { VAULTS, cellOf, cname, EXITS } from '../game/world';
import { LOCK, lockFeedback, type Code, type Feedback } from '../game/lock';

export interface Step { l: string; d?: string; ms?: number }
export type StepRunner = (title: string, steps: Step[]) => Promise<void>;
export interface Tx { fn: string; hash: string; note: string }

export interface Revealed {
  gold: number; roadblocks: number[]; target: number; route: number[];
  caughtAt: number; outcome: Outcome; handles: { gold: string; roadblocks: string[] };
}

export interface HeistClient {
  readonly txs: Tx[];
  readonly handles: { gold: string; roadblocks: string[] };
  startSolo(run: StepRunner): Promise<void>;
  ping(r: number, c: number, run: StepRunner): Promise<Heat>;
  askInformant(kind: Intel['kind'], exit: number, run: StepRunner): Promise<boolean>;
  /** a patrol saw something: the police seal one more roadblock (a public transaction, an encrypted cell) */
  spotted(run: StepRunner): Promise<void>;
  /** one guess at a target's vault lock: exact and near counts, computed on ciphertext, decrypted for the player */
  tryLock(vault: number, guess: Code, run: StepRunner): Promise<Feedback>;
  /** the lock's tries ran out: it seals and the police add roadblocks */
  lockAlarm(vault: number, run: StepRunner): Promise<void>;
  commitAndResolve(target: number, route: number[], run: StepRunner): Promise<Revealed>;
}

const hex = (n: number) => '0x' + Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
export const short = (h: string) => h.slice(0, 6) + '…' + h.slice(-4);

export class MockHeistClient implements HeistClient {
  readonly txs: Tx[] = [];
  readonly handles = { gold: hex(32), roadblocks: [hex(32), hex(32), hex(32)] };
  /** Every scan and tip is a public transaction, so the police react to it: one more sealed roadblock each. */
  static readonly START_ROADBLOCKS = 3;
  #gold = 0;
  #roadblocks: number[] = [];
  /** The tutorial passes known secrets so the walkthrough always ends in a clean getaway. */
  constructor(private readonly fixed?: { gold: number; roadblocks: number[] }) {}

  #tx(fn: string, note: string) { const hash = hex(32); this.txs.push({ fn, hash, note }); return hash; }

  /** Stand-in for one more FHE.randEuint8(64) roadblock. The guided tutorial keeps its fixed, beatable layout. */
  #reinforce() {
    if (this.fixed) return false;
    const taken = new Set([...this.#roadblocks, ...VAULTS.map(v => v.r * 8 + v.c)]);
    const free = Array.from({ length: 64 }, (_, i) => i).filter(i => !taken.has(i));
    this.#roadblocks.push(free[crypto.getRandomValues(new Uint32Array(1))[0] % free.length]);
    this.handles.roadblocks.push(hex(32));
    return true;
  }

  /** Stand-in for LOCK.digits × FHE.randEuint8(8) per target, drawn the first time someone tries that lock. */
  #codes = new Map<number, Code>();
  #code(vault: number) {
    let c = this.#codes.get(vault);
    if (!c) { c = Array.from(crypto.getRandomValues(new Uint8Array(LOCK.digits)), b => (b & 7) + 1); this.#codes.set(vault, c); }
    return c;
  }

  async tryLock(vault: number, guess: Code, run: StepRunner) {
    const h = this.#tx(`tryLock(${VAULTS[vault].short}, encGuess)`, `${LOCK.digits} × externalEuint8`);
    await run('Trying the safe code', [
      { l: 'Encrypting your guess in the browser', d: `${LOCK.digits} × externalEuint8 + input proof`, ms: 320 },
      { l: 'Checked against the secret code, still encrypted', d: `${short(h)} · eq · min(counts) · sum`, ms: 420 },
      { l: 'Decrypted for you alone', d: 'nobody else learns how close you are', ms: 300 },
    ]);
    return lockFeedback(guess, this.#code(vault));
  }

  async lockAlarm(vault: number, run: StepRunner) {
    let added = 0;
    for (let k = 0; k < LOCK.alarmRoadblocks; k++) if (this.#reinforce()) added++;
    const h = this.#tx(`lockAlarm(${VAULTS[vault].short})`, `the safe locked for good, ${added} more roadblocks`);
    await run('Alarm', [
      { l: `The safe at ${VAULTS[vault].name} locked for good`, d: short(h) },
      { l: `The police seal ${added} more roadblocks`, d: `${added} × randEuint8(64)` },
    ]);
  }

  async spotted(run: StepRunner) {
    if (!this.#reinforce()) return;
    const h = this.#tx('reportSighting()', 'a patrol saw you: randEuint8(64) seals another roadblock');
    await run('Spotted by a patrol', [
      { l: 'The police log the sighting', d: short(h) },
      { l: 'One more roadblock, placed at random', d: 'randEuint8(64), sealed: nobody can read where' },
    ]);
  }

  async startSolo(run: StepRunner) {
    // Stand-in for FHE.randEuint8(8) and 3 × FHE.randEuint8(64) inside startSolo().
    if (this.fixed) { this.#gold = this.fixed.gold; this.#roadblocks = [...this.fixed.roadblocks]; }
    else this.#gold = crypto.getRandomValues(new Uint8Array(1))[0] & 7;
    const pool = Array.from({ length: 64 }, (_, i) => i).filter(i => VAULTS.every(v => v.r * 8 + v.c !== i));
    while (this.#roadblocks.length < 3) {
      const c = pool[crypto.getRandomValues(new Uint8Array(1))[0] % pool.length];
      if (!this.#roadblocks.includes(c)) this.#roadblocks.push(c);
    }
    const h = this.#tx('startSolo()', 'randEuint8(8) gold target, 3 × randEuint8(64) roadblocks');
    await run('Sealing the city', [
      { l: 'startSolo() confirmed on Sepolia', d: short(h) },
      { l: 'randEuint8(8) picks the gold target', d: 'handle ' + short(this.handles.gold) },
      { l: '3 × randEuint8(64) place the roadblocks', d: 'unbiased, because 8 and 64 are powers of 2' },
      { l: 'ACL: nobody can decrypt these yet', d: 'not you, not the deployer' },
      { l: 'Signed once so only you can read your hints', d: 'EIP-712 permit, cached for this session', ms: 900 },
    ]);
  }

  async ping(r: number, c: number, run: StepRunner) {
    const h = this.#tx('ping(encCell)', cname(r, c));
    await run('Scanner ping', [
      { l: `Encrypting your cell (${cname(r, c)}) in the browser`, d: 'externalEuint8 + input proof' },
      { l: 'ping() sent', d: short(h) },
      { l: 'Distance to the gold, computed on ciphertext', d: '|x − gx| + |y − gy| · select · le' },
      { l: 'Decrypting the answer just for you', d: 'user decryption, the cop sees nothing' },
      ...(this.#reinforce() ? [{ l: 'The police saw the transaction', d: 'randEuint8(64): one more sealed roadblock' }] : []),
    ]);
    return pingResult(r, c, this.#gold);
  }

  async askInformant(kind: Intel['kind'], exit: number, run: StepRunner) {
    const h = this.#tx(`askInformant(${kind})`, kind === 'kid' ? `exit ${EXITS[exit].name}` : 'fixed question');
    const op = kind === 'bartender' ? 'ge(goldX, 4)' : kind === 'cabbie' ? 'or over lt(rb, 32) for every roadblock' : 'or over every roadblock near the exit';
    await run('Informant is checking', [
      { l: 'askInformant() sent', d: short(h) },
      { l: 'Answer computed on ciphertext', d: op },
      { l: 'Decrypting just for you', d: 'FHE.allow(answer, you)' },
    ]);
    // the answer describes the roadblocks as they are now; the police react to the tip afterwards
    const answer = informantAnswer(kind, this.#gold, this.#roadblocks, exit);
    if (this.#reinforce()) await run('The police noticed', [{ l: 'One more sealed roadblock', d: 'randEuint8(64), placed after your tip' }]);
    return answer;
  }

  async commitAndResolve(target: number, route: number[], run: StepRunner): Promise<Revealed> {
    const h1 = this.#tx('commitPlan(target, route[8])', `${route.length} real cells + ${8 - route.length} padding`);
    this.#tx('resolve()', '8 × isIn, eq, select');
    const h3 = this.#tx('finalize(cleartexts, proof)', 'FHE.checkSignatures');
    await run('Pulling the heist', [
      { l: 'Encrypting target + route in your browser', d: '9 × externalEuint8, 1 input proof' },
      { l: 'commitPlan() confirmed', d: short(h1) },
      { l: 'resolve(): computing on ciphertext', d: '8 × isIn(cell, roadblocks) · eq(target, gold) · select' },
      { l: 'Outcome and all secrets marked publicly decryptable', d: 'makePubliclyDecryptable × 14' },
      { l: 'Zama KMS decrypting', d: 'about 20 s on Sepolia, shortened here', ms: 1700 },
      { l: 'finalize(): KMS signatures verified onchain', d: short(h3) },
    ]);
    const r = resolveOutcome(target, route, this.#gold, this.#roadblocks);
    return { gold: this.#gold, roadblocks: [...this.#roadblocks], target, route: [...route], caughtAt: r.caughtAt, outcome: r.outcome, handles: this.handles };
  }
}

export const describeCell = (i: number) => { const { r, c } = cellOf(i); return cname(r, c); };
