// The real client: every move is a transaction to HeistCity.sol on Sepolia, every answer is decrypted for this
// player through the Zama relayer. Same HeistClient interface as the mock, so the game itself does not change.
// Waiting steps carry a `wait` promise; the stepper shows them live and the game clock stops while they run.
import { Contract, Wallet, type Signer, type TransactionReceipt } from 'ethers';
import { dropRpc, rpc, rpcNow, rpcUrl } from './rpc';
import type { ZamaSDK } from '@zama-fhe/sdk';
import deployment from './deployment.json';
import { heistStepsLeft, short, type HeistClient, type Revealed, type Step, type StepRunner, type Tx } from './heistClient';
import { resolveOutcome, type Heat, type Intel, type Outcome } from '../game/logic';
import { EXITS, VAULTS, cname } from '../game/world';
import { LOCK, type Code, type Feedback } from '../game/lock';

export const GAME_ADDRESS = deployment.address;
/** HeistGold, the ERC-7984 loot token the game mints on a getaway. */
export const LOOT_ADDRESS = deployment.loot.address;
export const EXPLORER = 'https://sepolia.etherscan.io';
/** Sepolia's base fee sits near zero; a small fixed price keeps a whole round under 0.002 ETH. */
const GAS_PRICE = 50_000_000n;
const PAD = 255;
const NO_ROADBLOCK = 254;
/** Zama's KMSVerifier on Sepolia (@fhevm/solidity ZamaConfig): checks the KMS signatures on publicly decrypted values. */
const KMS_VERIFIER = '0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A';
const KIND = { bartender: 0, cabbie: 1, kid: 2 } as const;

/** The Zama SDK's browser pieces, loaded once per page (code-split: Practice never downloads them). */
type ZamaLib = {
  ZamaSDK: typeof import('@zama-fhe/sdk').ZamaSDK;
  web: typeof import('@zama-fhe/sdk/web').web;
  createConfig: typeof import('@zama-fhe/sdk/ethers').createConfig;
  sepolia: typeof import('@zama-fhe/sdk/chains').sepolia;
};
let lib: Promise<ZamaLib> | null = null;
/** Seconds the SDK may take to set up (protocol keys, WASM) before the client blames the RPC and tries the next one. */
const SETUP_DEADLINE = 40_000;

/** A Zama SDK bound to a signer, reading the chain through the RPC in use. */
async function zamaFor(signer: Signer): Promise<ZamaSDK> {
  return withZama(await loadFhevm(), signer);
}

/**
 * Load the Zama SDK and warm up its decryption backend (protocol context and WASM) once per page. The title screen
 * starts this in the background once the city has loaded, so "Play onchain" usually finds it done.
 */
export function loadFhevm(): Promise<ZamaLib> {
  lib ??= (async () => {
    const [core, web, ethers, chains] = await Promise.all([
      import('@zama-fhe/sdk'), import('@zama-fhe/sdk/web'), import('@zama-fhe/sdk/ethers'), import('@zama-fhe/sdk/chains'),
    ]);
    const z: ZamaLib = { ZamaSDK: core.ZamaSDK, web: web.web, createConfig: ethers.createConfig, sepolia: chains.sepolia };
    // a stalled RPC can hold the setup for minutes: give each try a deadline, and move to another RPC when one fails
    for (let i = 0; ; i++) {
      try {
        // a throwaway key, never funded or used to sign: it only lets the SDK read the chain while it sets up
        const warm = await withZama(z, Wallet.createRandom().connect(await rpc()));
        await Promise.race([
          warm.permits.hasPermit([GAME_ADDRESS as `0x${string}`]), // initializes the backend without asking for a signature
          sleep(SETUP_DEADLINE).then(() => { throw new Error('the Zama SDK setup took too long'); }),
        ]);
        warm.terminate();
        return z;
      } catch (e) {
        if (i >= 4) throw e;
        await dropRpc();
      }
    }
  })();
  lib.catch(() => { lib = null; });
  return lib;
}

async function withZama(z: ZamaLib, signer: Signer): Promise<ZamaSDK> {
  const chain = { ...z.sepolia, network: await rpcUrl() };
  return new z.ZamaSDK(z.createConfig({ chains: [chain], relayers: { [chain.id]: z.web() }, signer: signer as never }));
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
  readonly lootReader: Contract;
  #auth: Promise<void> | null = null;
  #zama: Promise<ZamaSDK> | null = null;
  /** This player's Zama SDK: encryption, their decryption permit and decryption. */
  #sdk() {
    this.#zama ??= zamaFor(this.signer);
    this.#zama.catch(() => { this.#zama = null; });
    return this.#zama;
  }
  #sightings = 0;

  private readonly signer: Signer;

  constructor(signer: Signer, private readonly player: string, private readonly fuel?: () => Promise<unknown>) {
    this.signer = signer;
    // a burner's nonces are ours to count; a browser wallet counts its own
    this.#ownNonce = signer instanceof Wallet;
    this.game = new Contract(GAME_ADDRESS, deployment.abi, this.signer);
    this.reader = new Contract(GAME_ADDRESS, deployment.abi, rpcNow());
    this.lootReader = new Contract(LOOT_ADDRESS, deployment.loot.abi, rpcNow());
  }

  // ------------------------------------------------------------ plumbing

  #ownNonce: boolean;
  #nonce: number | null = null;
  #sending: Promise<unknown> = Promise.resolve();

  /** Our next nonce: never below what the chain has seen pending, never reused once a transaction went out. */
  async #nextNonce(after?: number) {
    const pending = await retry(() => this.reader.runner!.provider!.getTransactionCount(this.player, 'pending'));
    return Math.max(pending, after ?? 0);
  }

  async #send(fn: string, note: string, call: (o: { gasPrice: bigint; nonce?: number }) => Promise<{ hash: string; wait(): Promise<TransactionReceipt | null> }>) {
    // Scans, tips and guesses run side by side, but they go out one at a time: each takes the next nonce only once
    // the one before it was accepted, so a failed simulation never burns a nonce and two never share one.
    const broadcast = this.#sending.then(async () => {
      const gasPrice = await this.#gasPrice();
      for (let i = 0; ; i++) {
        const o: { gasPrice: bigint; nonce?: number } = { gasPrice };
        if (this.#ownNonce) o.nonce = this.#nonce ??= await this.#nextNonce();
        try {
          const tx = await call(o);
          if (this.#ownNonce) this.#nonce = o.nonce! + 1;
          return tx;
        } catch (e) {
          const err = e as { code?: string; message?: string };
          if (i >= 5) throw this.#named(e);
          // a public RPC node a block behind can refuse the simulation with a phase error: nothing was sent, ask again
          if (err.code === 'CALL_EXCEPTION') { await sleep(2500); continue; }
          // that nonce is taken (a transaction from an earlier visit, or a node that lagged): move past it
          if (this.#ownNonce && (err.code === 'NONCE_EXPIRED' || err.code === 'REPLACEMENT_UNDERPRICED' || /nonce too low/i.test(err.message ?? ''))) {
            this.#nonce = await this.#nextNonce(o.nonce! + 1);
            continue;
          }
          throw this.#named(e);
        }
      }
    });
    this.#sending = broadcast.catch(() => {});
    const tx = await broadcast;
    this.txs.push({ fn, hash: tx.hash, note });
    // a transaction that never gets mined must not leave the player watching a spinner with the clock stopped
    const receipt = await Promise.race([tx.wait(), sleep(240_000).then(() => { throw new Error(`timeout: ${fn} is still waiting to be mined`); })]);
    if (!receipt || receipt.status !== 1) throw new Error(`${fn} failed`);
    return receipt;
  }

  /** The fixed low price Sepolia usually takes, or a little over the network's price when gas is busy (else nothing gets mined). */
  #gasAt = 0;
  #gas = GAS_PRICE;
  async #gasPrice() {
    if (Date.now() - this.#gasAt < 30_000) return this.#gas;
    const fee = await this.reader.runner!.provider!.getFeeData().catch(() => null);
    this.#gasAt = Date.now();
    this.#gas = fee?.gasPrice && (fee.gasPrice * 12n) / 10n > GAS_PRICE ? (fee.gasPrice * 12n) / 10n : GAS_PRICE;
    return this.#gas;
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
      const zama = await this.#sdk();
      const handles = [...(await retry(async () => {
        const h = await this.reader.outcomeHandles(this.player) as string[];
        if (h.some(x => /^0x0+$/.test(x))) throw new Error('not resolved yet on this node');
        return h;
      }))];
      const res = await retry(() => zama.decryption.decryptPublicValues(handles as `0x${string}`[]));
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
    const zama = await this.#sdk();
    // the input proof comes from the relayer, which drops a connection now and then
    const r = await retry(() => zama.encrypt({
      values: values.map(v => ({ type: 'euint8' as const, value: BigInt(v) })),
      contractAddress: GAME_ADDRESS as `0x${string}`, userAddress: this.player as `0x${string}`,
    }), 5, 3000);
    return { handles: [...r.encryptedValues] as string[], inputProof: r.inputProof };
  }

  /** One EIP-712 signature per session lets the relayer decrypt this player's answers and gold, for these contracts only. */
  #permit() {
    this.#auth ??= (async () => {
      const zama = await this.#sdk();
      await zama.permits.grantPermit([GAME_ADDRESS, LOOT_ADDRESS] as `0x${string}`[]);
    })();
    this.#auth.catch(() => { this.#auth = null; });
    return this.#auth;
  }

  async #decrypt(handles: string[], contractAddress = GAME_ADDRESS): Promise<Record<string, bigint | boolean | string>> {
    const zama = await this.#sdk();
    await this.#permit();
    // the ACL grant reaches the gateway a few blocks after the transaction; until then the relayer says no
    return retry(() => zama.decryption.decryptValues(
      handles.map(h => ({ encryptedValue: h as `0x${string}`, contractAddress: contractAddress as `0x${string}` })),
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
      ...(this.fuel ? [{ l: 'Fuelling your burner with test ETH', d: 'a little Sepolia ETH for gas, one block', wait: this.fuel }] : []),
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
      `Encrypting your cell (${cname(r, c)}) and sending it to Sepolia`,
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
      'Sending your question to Sepolia',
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
      `Encrypting your guess (${LOCK.digits} digits) and sending it to Sepolia`,
      `trySafe(${VAULTS[vault].short}, encGuess)`, `${LOCK.digits} × externalEuint8`,
      async o => { const e = await this.#encrypt(guess); return this.game.trySafe(vault, e.handles[0], e.handles[1], e.handles[2], e.inputProof, o); },
      async (block, receipt) => {
        const i = this.#index(receipt, 'SafeTried', 'tryIndex');
        const [exact, near] = await this.#read<string[]>('safeFeedback', [this.player, vault, i], block);
        const out = await this.#decrypt([exact, near]);
        f = { exact: Number(out[exact]), near: Number(out[near]) };
      },
      'Checked against the secret code, still encrypted',
      // the contract adds no roadblock for a guess; only the seventh miss sets off the alarm
      { l: 'The police saw a guess, never its score', d: `no roadblock for a guess; a ${LOCK.tries}th miss sets off the alarm` },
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
    let haul = 0, bars = 0;
    const padded = [...route, ...Array(8 - route.length).fill(PAD)];
    // where this round already stands onchain: a retry after a half-finished attempt (the plan committed, then the
    // relayer or RPC failed) picks up from there instead of sending commitPlan again, which the contract refuses
    const left = heistStepsLeft(Number(await retry(() => this.reader.phaseOf(this.player) as Promise<bigint>)));
    const latest = () => retry(() => this.reader.runner!.provider!.getBlockNumber());
    await run('Pulling the heist', [
      { l: 'Encrypting target + route in your browser', d: '9 × externalEuint8, 1 input proof', wait: () => loadFhevm() },
      { l: 'commitPlan() on Sepolia', d: `${route.length} real cells + ${8 - route.length} padding`, wait: async () => {
        if (!left.commit) return;
        const e = await this.#encrypt([target, ...padded]);
        await this.#send('commitPlan(target, route[8])', `${route.length} real cells + ${8 - route.length} padding`,
          o => this.game.commitPlan(e.handles[0], e.handles.slice(1, 9), e.inputProof, o));
      } },
      { l: 'resolve(): computing on ciphertext', d: 'eq(route[k], roadblock) · eq(target, gold) · select', wait: async () => {
        block = !left.resolve ? await latest()
          : (await this.#send('resolve(player)', 'route × roadblocks, target × gold, all on ciphertext', o => this.game.resolve(this.player, o))).blockNumber;
      } },
      { l: 'Zama KMS decrypting the outcome', d: 'public decryption, signed by the KMS', wait: async () => {
        if (left.finalize) {
          const zama = await this.#sdk();
          const handles = [...(await this.#read<string[]>('outcomeHandles', [this.player], block))];
          const res = await retry(() => zama.decryption.decryptPublicValues(handles as `0x${string}`[]));
          block = (await this.#send('finalize(cleartexts, proof)', 'FHE.checkSignatures', o => this.game.finalize(this.player, res.abiEncodedClearValues, res.decryptionProof, o))).blockNumber;
        }
        const [success, caught, caughtAt, gold] = await this.#read<[boolean, boolean, bigint, bigint]>('finalOutcome', [this.player], block);
        out = { success, caught, caughtAt: Number(caughtAt), gold: Number(gold) };
      } },
      { l: 'finalize(): KMS signatures verified onchain', d: 'anyone can check this round now', wait: async () => {
        await this.#syncRoadblocks(block);
      } },
      { l: 'Your share in HeistGold, decrypted for you alone', d: 'ERC-7984: nobody else sees how much you carried', wait: async () => {
        const payout = await this.#read<string>('payoutHandle', [this.player], block);
        const balance = await retry(() => this.lootReader.confidentialBalanceOf(this.player, { blockTag: block }) as Promise<string>);
        haul = Number((await this.#decrypt([payout]))[payout] ?? 0);
        bars = /^0x0+$/.test(balance) ? 0 : Number((await this.#decrypt([balance], LOOT_ADDRESS))[balance] ?? 0);
      } },
    ]);
    const o = out!;
    // every secret that decided the round is public now. Re-check the result from what the chain holds, not from
    // this browser's memory: decrypt the committed plan, the roadblocks and the safe, and check the KMS signatures on
    // those values against Zama's KMSVerifier (the same check finalize() ran with FHE.checkSignatures)
    const zama = await this.#sdk();
    const [targetH, routeH, , openedH] = await this.#read<[string, string[], string, string]>('planHandles', [this.player], block);
    const handles = [targetH, ...routeH, openedH, ...this.handles.roadblocks] as `0x${string}`[];
    const res = await retry(() => zama.decryption.decryptPublicValues(handles));
    const clear = (h: string) => res.clearValues[h as `0x${string}`];
    const kms = new Contract(KMS_VERIFIER, ['function verifyDecryptionEIP712KMSSignatures(bytes32[],bytes,bytes) returns (bool)'], this.reader.runner);
    const signed = await retry(() => kms.verifyDecryptionEIP712KMSSignatures.staticCall(handles, res.abiEncodedClearValues, res.decryptionProof) as Promise<boolean>).catch(() => false);
    const roadblocks = this.handles.roadblocks.map(h => Number(clear(h))).filter(b => b !== NO_ROADBLOCK);
    const opened = clear(openedH) === true;
    const sentTarget = Number(clear(targetH)), sentRoute = routeH.map(h => Number(clear(h))).filter(c => c !== PAD);
    const outcome: Outcome = o.success ? 'escape' : o.caught ? 'busted' : 'empty';
    // the contract reports NOT_CAUGHT (255) or ILLEGAL_ROUTE (254); the game counts an illegal route as caught at once
    const caughtAt = o.caught ? (o.caughtAt >= 254 ? 0 : o.caughtAt) : -1;
    // the browser recomputes the result from the revealed secrets; a mismatch would mean a bug, never a choice
    const local = resolveOutcome(sentTarget, sentRoute, o.gold, roadblocks, opened);
    if (local.caughtAt !== caughtAt || (local.outcome === 'escape') !== o.success) console.warn('onchain result differs from the browser check', { local, o });
    if (sentTarget !== target || sentRoute.join() !== route.join()) console.warn('the plan onchain differs from this browser\'s', { sentTarget, sentRoute, target, route });
    return { gold: o.gold, roadblocks, target: sentTarget, route: sentRoute, caughtAt, outcome, handles: this.handles, haul, bars, opened, kmsChecked: signed, revealed: handles.length };
  }

  /** The three beats every question has: encrypt and send, wait for the coprocessor, decrypt for this player. */
  #askSteps(
    encLabel: string, fn: string, note: string,
    call: (o: { gasPrice: bigint }) => Promise<{ hash: string; wait(): Promise<TransactionReceipt | null> }>,
    answer: (block: number, receipt: TransactionReceipt) => Promise<void>,
    computeLabel: string,
    police: Step = { l: 'The police saw the transaction', d: 'randEuint8(64): one more sealed roadblock (up to 16)' },
  ): Step[] {
    let receipt: TransactionReceipt;
    return [
      { l: encLabel, d: `${fn} · externalEuint8 + input proof`, wait: async () => {
        receipt = await this.#send(fn, note, call);
        await this.#syncRoadblocks(receipt.blockNumber);
      } },
      { l: computeLabel, d: 'Zama coprocessor, then decrypted for you alone', wait: () => answer(receipt.blockNumber, receipt) },
      police,
    ];
  }
}

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const describeTx = (t: Tx) => `${t.fn} ${short(t.hash)}`;
