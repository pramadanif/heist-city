// The game talks to the chain only through HeistClient. MockHeistClient keeps the secrets in a
// closure, exactly like ciphertexts the UI cannot read, and only hands them over at finalize.
// The real client (wagmi + @zama-fhe/react-sdk + HeistCity.sol) will implement the same interface.
import { informantAnswer, pingResult, resolveOutcome, type Heat, type Intel, type Outcome } from '../game/logic';
import { VAULTS, cellOf, cname, EXITS } from '../game/world';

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
  commitAndResolve(target: number, route: number[], run: StepRunner): Promise<Revealed>;
}

const hex = (n: number) => '0x' + Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
export const short = (h: string) => h.slice(0, 6) + '…' + h.slice(-4);

export class MockHeistClient implements HeistClient {
  readonly txs: Tx[] = [];
  readonly handles = { gold: hex(32), roadblocks: [hex(32), hex(32), hex(32)] };
  #gold = 0;
  #roadblocks: number[] = [];
  /** The tutorial passes known secrets so the walkthrough always ends in a clean getaway. */
  constructor(private readonly fixed?: { gold: number; roadblocks: number[] }) {}

  #tx(fn: string, note: string) { const hash = hex(32); this.txs.push({ fn, hash, note }); return hash; }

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
    ]);
    return pingResult(r, c, this.#gold);
  }

  async askInformant(kind: Intel['kind'], exit: number, run: StepRunner) {
    const h = this.#tx(`askInformant(${kind})`, kind === 'kid' ? `exit ${EXITS[exit].name}` : 'fixed question');
    const op = kind === 'bartender' ? 'ge(goldX, 4)' : kind === 'cabbie' ? 'or(lt(rb0, 32), lt(rb1, 32), lt(rb2, 32))' : 'or over 3 roadblocks near the exit';
    await run('Informant is checking', [
      { l: 'askInformant() sent', d: short(h) },
      { l: 'Answer computed on ciphertext', d: op },
      { l: 'Decrypting just for you', d: 'FHE.allow(answer, you)' },
    ]);
    return informantAnswer(kind, this.#gold, this.#roadblocks, exit);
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
