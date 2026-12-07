// The real client: every move is a transaction to HeistCity.sol on Sepolia, every answer is decrypted for this
// player through the Zama relayer. Same HeistClient interface as the mock, so the game itself does not change.
// Waiting steps carry a `wait` promise; the stepper shows them live and the game clock stops while they run.
import { Contract, JsonRpcProvider, NonceManager, Wallet, type Signer, type TransactionReceipt } from 'ethers';
import type { FhevmInstance } from '@zama-fhe/relayer-sdk/web';
import deployment from './deployment.json';
import { short, type HeistClient, type Revealed, type Step, type StepRunner, type Tx } from './heistClient';
import { resolveOutcome, type Heat, type Intel, type Outcome } from '../game/logic';
import { EXITS, VAULTS, cname } from '../game/world';
import { LOCK, type Code, type Feedback } from '../game/lock';

export const RPC_URL = import.meta.env.VITE_SEPOLIA_RPC ?? 'https://ethereum-sepolia-rpc.publicnode.com';
export const GAME_ADDRESS = deployment.address;
export const EXPLORER = 'https://sepolia.etherscan.io';
/** Sepolia's base fee sits near zero; a small fixed price keeps a whole round under 0.002 ETH. */
const GAS_PRICE = 50_000_000n;
const PAD = 255;
const NO_ROADBLOCK = 254;
const KIND = { bartender: 0, cabbie: 1, kid: 2 } as const;

let sdk: Promise<FhevmInstance> | null = null;
/** Load the WASM and the network keys once per page, in the background as soon as the player picks onchain. */
export function loadFhevm(): Promise<FhevmInstance> {
  sdk ??= (async () => {
    const { initSDK, createInstance, SepoliaConfig } = await import('@zama-fhe/relayer-sdk/web');
    await initSDK();
    // relayer SDK 0.4.1 drops the key download now and then ("Impossible to fetch public key"): try again
    return retry(() => createInstance({ ...SepoliaConfig, network: RPC_URL }), 5, 3000);
  })();
  sdk.catch(() => { sdk = null; });
  return sdk;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** The relayer and the public RPC both lag a few blocks behind a fresh transaction: keep asking. */
async function retry<T>(fn: () => Promise<T>, tries = 90, ms = 4000): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= tries) throw e; await sleep(Math.min(ms, 1500 + i * 500)); }
  }
}

export class RealHeistClient implements HeistClient {
  readonly txs: Tx[] = [];
  readonly handles = { gold: '', roadblocks: [] as string[] };
  readonly game: Contract;
  readonly reader: Contract;
  #auth: Promise<{ publicKey: string; privateKey: string; signature: string; start: number; days: number }> | null = null;
  #sightings = 0;

  private readonly signer: Signer;

  constructor(signer: Signer, private readonly player: string) {
    // a burner sends scans, tips and guesses at the same time: hand out nonces locally so they never collide
    this.signer = signer instanceof Wallet ? new NonceManager(signer) : signer;
    this.game = new Contract(GAME_ADDRESS, deployment.abi, this.signer);
    this.reader = new Contract(GAME_ADDRESS, deployment.abi, new JsonRpcProvider(RPC_URL));
  }

  // ------------------------------------------------------------ plumbing

  async #send(fn: string, note: string, call: (o: { gasPrice: bigint }) => Promise<{ hash: string; wait(): Promise<TransactionReceipt | null> }>) {
    // ethers simulates the call first; a public RPC node a block behind our last transaction can refuse it with a
    // phase error. Nothing was sent yet, so ask again: a real revert keeps failing and is thrown after a few tries.
    let tx: Awaited<ReturnType<typeof call>> | undefined;
    for (let i = 0; !tx; i++) {
      try { tx = await call({ gasPrice: GAS_PRICE }); } catch (e) {
        if (i >= 5 || (e as { code?: string }).code !== 'CALL_EXCEPTION') throw this.#named(e);
        await sleep(2500);
      }
    }
    this.txs.push({ fn, hash: tx.hash, note });
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error(`${fn} failed`);
    return receipt;
  }

  /** Give a contract revert its name (WrongPhase, NoScansLeft…) so the player gets the right message. */
  #named(e: unknown) {
    const err = e as { data?: string; info?: { error?: { data?: string } }; message?: string };
    const data = err.data ?? err.info?.error?.data;
    try {
      const parsed = data ? this.game.interface.parseError(data) : null;
      if (parsed) return Object.assign(new Error(`${parsed.name}(${parsed.args.join(', ')})`), { code: 'CALL_EXCEPTION', reason: parsed.name });
    } catch { /* not one of ours */ }
    return e;
  }

  /** A round left half done (a plan committed, the page closed) blocks a new one: finish it, anyone may. */
  async #finishOpenRound() {
    const phase = Number(await retry(() => this.reader.phaseOf(this.player) as Promise<bigint>));
    if (phase === 2) await this.#send('resolve(player)', 'finishing your last round first', o => this.game.resolve(this.player, o));
    if (phase === 2 || phase === 3) {
      const fhe = await loadFhevm();
      const handles = [...(await retry(async () => {
        const h = await this.reader.outcomeHandles(this.player) as string[];
        if (h.some(x => /^0x0+$/.test(x))) throw new Error('not resolved yet on this node');
        return h;
      }))];
      const res = await retry(() => fhe.publicDecrypt(handles));
      await this.#send('finalize(cleartexts, proof)', 'your last round, checked and closed', o => this.game.finalize(this.player, res.abiEncodedClearValues, res.decryptionProof, o));
    }
  }

  /** The index an event of ours carries (which scan, tip or safe try this was): safe with actions in parallel. */
  #index(receipt: TransactionReceipt, event: string, arg: string): number {
    for (const log of receipt.logs) {
      try {
        const p = this.game.interface.parseLog(log);
        if (p?.name === event) return Number(p.args[arg]);
      } catch { /* a log of another contract */ }
    }
    throw new Error(`${event} missing from the receipt`);
  }

  /** Read at (or after) the block of our last transaction, so a lagging RPC node never answers from the past. */
  #read<T>(fn: string, args: unknown[], block: number): Promise<T> {
    return retry(() => this.reader[fn](...args, { blockTag: block }) as Promise<T>);
  }

  async #encrypt(values: number[]) {
    const fhe = await loadFhevm();
    // the input proof comes from the relayer, which drops a connection now and then
    return retry(() => {
      const input = fhe.createEncryptedInput(GAME_ADDRESS, this.player);
      for (const v of values) input.add8(v);
      return input.encrypt();
    }, 5, 3000);
  }

  /** One EIP-712 signature per session lets the relayer decrypt this player's answers, for this contract only. */
  #permit() {
    this.#auth ??= (async () => {
      const fhe = await loadFhevm();
      const { publicKey, privateKey } = fhe.generateKeypair();
      const start = Math.floor(Date.now() / 1000), days = 1;
      const eip = fhe.createEIP712(publicKey, [GAME_ADDRESS], start, days);
      const signature = await this.signer.signTypedData(
        eip.domain as never,
        { UserDecryptRequestVerification: eip.types.UserDecryptRequestVerification } as never,
        eip.message as never,
      );
      return { publicKey, privateKey, signature: signature.replace(/^0x/, ''), start, days };
    })();
    this.#auth.catch(() => { this.#auth = null; });
    return this.#auth;
  }

  async #decrypt(handles: string[]): Promise<Record<string, bigint | boolean | string>> {
    const fhe = await loadFhevm();
    const a = await this.#permit();
    // the ACL grant reaches the gateway a few blocks after the transaction; until then the relayer says no
    return retry(() => fhe.userDecrypt(
      handles.map(handle => ({ handle, contractAddress: GAME_ADDRESS })),
      a.privateKey, a.publicKey, a.signature, [GAME_ADDRESS], this.player, a.start, a.days,
    ) as Promise<Record<string, bigint | boolean | string>>);
  }

  async #syncRoadblocks(block: number) {
    this.handles.roadblocks = [...(await this.#read<string[]>('roadblocks', [this.player], block))];
  }

  // ------------------------------------------------------------ the round

  async startSolo(run: StepRunner) {
    let receipt: TransactionReceipt | null = null;
    await run('Sealing the city', [
      { l: 'Loading the encryption keys', d: 'Zama FHEVM, Sepolia', wait: () => loadFhevm() },
      { l: 'startSolo() on Sepolia', d: 'randEuint8(8) gold · 3 × randEuint8(64) roadblocks', wait: async () => { await this.#finishOpenRound(); receipt = await this.#send('startSolo()', 'randEuint8(8) gold target, 3 × randEuint8(64) roadblocks', o => this.game.startSolo(o)); } },
      { l: 'ACL: nobody can decrypt these yet', d: 'not you, not the deployer', wait: async () => {
        const block = receipt!.blockNumber;
        this.handles.gold = await this.#read<string>('goldHandle', [this.player], block);
        await this.#syncRoadblocks(block);
      } },
      { l: 'Signed once so only you can read your hints', d: 'EIP-712 permit for this session', wait: () => this.#permit() },
    ]);
  }

  async ping(r: number, c: number, run: StepRunner): Promise<Heat> {
    let near = false;
    await run('Scanner', this.#askSteps(
      `Encrypting your cell (${cname(r, c)}) in the browser`,
      'scan(encCell)', cname(r, c),
      async o => { const e = await this.#encrypt([r * 8 + c]); return this.game.scan(e.handles[0], e.inputProof, o); },
      async (block, receipt) => {
        const h = await this.#read<string>('scanAnswer', [this.player, this.#index(receipt, 'Scanned', 'index')], block);
        near = (await this.#decrypt([h]))[h] === true;
      },
      'Distance to the gold, computed on ciphertext',
    ));
    return near ? 'NEAR' : 'FAR';
  }

  async askInformant(kind: Intel['kind'], exit: number, run: StepRunner) {
    let answer = false;
    await run('Informant is checking', this.#askSteps(
      'Sending your question',
      `askInformant(${kind})`, kind === 'kid' ? `exit ${EXITS[exit].name}` : 'fixed question',
      o => this.game.askInformant(KIND[kind], exit, o),
      async (block, receipt) => {
        const h = await this.#read<string>('tipAnswer', [this.player, this.#index(receipt, 'TipBought', 'index')], block);
        answer = (await this.#decrypt([h]))[h] === true;
      },
      'Answer computed on ciphertext',
    ));
    return answer;
  }

  async tryLock(vault: number, guess: Code, run: StepRunner): Promise<Feedback> {
    let f: Feedback = { exact: 0, near: 0 };
    await run('Trying the safe code', this.#askSteps(
      `Encrypting your guess (${LOCK.digits} digits) in the browser`,
      `trySafe(${VAULTS[vault].short}, encGuess)`, `${LOCK.digits} × externalEuint8`,
      async o => { const e = await this.#encrypt(guess); return this.game.trySafe(vault, e.handles[0], e.handles[1], e.handles[2], e.inputProof, o); },
      async (block, receipt) => {
        const i = this.#index(receipt, 'SafeTried', 'tryIndex');
        const [exact, near] = await this.#read<string[]>('safeFeedback', [this.player, vault, i], block);
        const out = await this.#decrypt([exact, near]);
        f = { exact: Number(out[exact]), near: Number(out[near]) };
      },
      'Checked against the secret code, still encrypted',
    ));
    return f;
  }

  async spotted(run: StepRunner) {
    if (this.#sightings >= 5) return;
    this.#sightings++;
    await run('Spotted by a patrol', [
      { l: 'The police log the sighting', d: 'reportSighting()', wait: async () => {
        try {
          const receipt = await this.#send('reportSighting()', 'a patrol saw you: one more sealed roadblock', o => this.game.reportSighting(o));
          await this.#syncRoadblocks(receipt.blockNumber);
        } catch { /* cooldown or cap reached onchain: nothing to add */ }
      } },
    ]);
  }

  async commitAndResolve(target: number, route: number[], run: StepRunner): Promise<Revealed> {
    let block = 0;
    let out: { success: boolean; caught: boolean; caughtAt: number; gold: number } | null = null;
    const padded = [...route, ...Array(8 - route.length).fill(PAD)];
    await run('Pulling the heist', [
      { l: 'Encrypting target + route in your browser', d: '9 × externalEuint8, 1 input proof', wait: () => loadFhevm() },
      { l: 'commitPlan() on Sepolia', d: `${route.length} real cells + ${8 - route.length} padding`, wait: async () => {
        const e = await this.#encrypt([target, ...padded]);
        await this.#send('commitPlan(target, route[8])', `${route.length} real cells + ${8 - route.length} padding`,
          o => this.game.commitPlan(e.handles[0], e.handles.slice(1, 9), e.inputProof, o));
      } },
      { l: 'resolve(): computing on ciphertext', d: 'eq(route[k], roadblock) · eq(target, gold) · select', wait: async () => {
        block = (await this.#send('resolve(player)', 'route × roadblocks, target × gold, all on ciphertext', o => this.game.resolve(this.player, o))).blockNumber;
      } },
      { l: 'Zama KMS decrypting the outcome', d: 'public decryption, signed by the KMS', wait: async () => {
        const fhe = await loadFhevm();
        const handles = [...(await this.#read<string[]>('outcomeHandles', [this.player], block))];
        const res = await retry(() => fhe.publicDecrypt(handles));
        const rc = await this.#send('finalize(cleartexts, proof)', 'FHE.checkSignatures', o => this.game.finalize(this.player, res.abiEncodedClearValues, res.decryptionProof, o));
        const [success, caught, caughtAt, gold] = await this.#read<[boolean, boolean, bigint, bigint]>('finalOutcome', [this.player], rc.blockNumber);
        out = { success, caught, caughtAt: Number(caughtAt), gold: Number(gold) };
        block = rc.blockNumber;
      } },
      { l: 'finalize(): KMS signatures verified onchain', d: 'anyone can check this round now', wait: async () => {
        await this.#syncRoadblocks(block);
      } },
    ]);
    const o = out!;
    // every secret of the round is public now: read the roadblocks to show (and re-check) the result
    const fhe = await loadFhevm();
    const res = await retry(() => fhe.publicDecrypt(this.handles.roadblocks));
    const roadblocks = this.handles.roadblocks.map(h => Number(res.clearValues[h as `0x${string}`])).filter(b => b !== NO_ROADBLOCK);
    const outcome: Outcome = o.success ? 'escape' : o.caught ? 'busted' : 'empty';
    const caughtAt = o.caught ? (o.caughtAt === 255 ? 0 : o.caughtAt) : -1;
    // the browser recomputes the result from the revealed secrets; a mismatch would mean a bug, never a choice
    const local = resolveOutcome(target, route, o.gold, roadblocks);
    if (local.caughtAt !== caughtAt || (local.outcome === 'escape') !== o.success) console.warn('onchain result differs from the browser check', { local, o });
    return { gold: o.gold, roadblocks, target, route: [...route], caughtAt, outcome, handles: this.handles };
  }

  /** The three beats every question has: encrypt and send, wait for the coprocessor, decrypt for this player. */
  #askSteps(
    encLabel: string, fn: string, note: string,
    call: (o: { gasPrice: bigint }) => Promise<{ hash: string; wait(): Promise<TransactionReceipt | null> }>,
    answer: (block: number, receipt: TransactionReceipt) => Promise<void>,
    computeLabel: string,
  ): Step[] {
    let receipt: TransactionReceipt;
    return [
      { l: encLabel, d: `${fn} · externalEuint8 + input proof`, wait: async () => {
        receipt = await this.#send(fn, note, call);
        await this.#syncRoadblocks(receipt.blockNumber);
      } },
      { l: computeLabel, d: 'Zama coprocessor, then decrypted for you alone', wait: () => answer(receipt.blockNumber, receipt) },
      { l: 'The police saw the transaction', d: 'randEuint8(64): one more sealed roadblock' },
    ];
  }
}

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const describeTx = (t: Tx) => `${t.fn} ${short(t.hash)}`;
