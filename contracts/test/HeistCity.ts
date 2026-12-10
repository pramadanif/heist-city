import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { HeistCity, HeistCity__factory, HeistGold, HeistGold__factory } from "../types";

// The board, as in frontend/src/game/world.ts. Cells are row * 8 + column.
const TARGET_CELLS = [40, 13, 19, 9, 38, 16, 51, 62];
const EXIT_CELLS = [0, 31, 58, 32];
const PAD = 255;
const NO_ROADBLOCK = 254;
const ILLEGAL_ROUTE = 254; // caughtAt for a route that broke the rules
const MAX_ROUTE = 8;
const HCU_TX = 20_000_000;
const HCU_DEPTH = 5_000_000;

const rc = (cell: number) => [cell >> 3, cell & 7];
const manhattan = (a: number, b: number) => {
  const [ar, ac] = rc(a),
    [br, bc] = rc(b);
  return Math.abs(ar - br) + Math.abs(ac - bc);
};
const around = (cell: number) => [...Array(64).keys()].filter((x) => manhattan(x, cell) <= 1);

/** Same as lockFeedback in frontend/src/game/lock.ts. */
function lockFeedback(guess: number[], code: number[]) {
  let exact = 0;
  const g = new Array(9).fill(0),
    c = new Array(9).fill(0);
  for (let i = 0; i < code.length; i++) {
    if (guess[i] === code[i]) exact++;
    else {
      g[guess[i]]++;
      c[code[i]]++;
    }
  }
  let near = 0;
  for (let s = 1; s <= 8; s++) near += Math.min(g[s], c[s]);
  return { exact, near };
}

/** Shortest walk from beside `from` to a cell that passes `goal`, avoiding `blocked`. */
function walk(from: number, goal: (c: number) => boolean, blocked = new Set<number>()): number[] | null {
  const prev = new Map<number, number>();
  const queue: number[] = [];
  for (const n of around(from))
    if (n !== from && !blocked.has(n)) {
      prev.set(n, -1);
      queue.push(n);
    }
  while (queue.length) {
    const x = queue.shift()!;
    if (goal(x)) {
      const path = [x];
      while (prev.get(path[0])! !== -1) path.unshift(prev.get(path[0])!);
      return path;
    }
    for (const n of around(x))
      if (n !== x && !blocked.has(n) && !prev.has(n)) {
        prev.set(n, x);
        queue.push(n);
      }
  }
  return null;
}

/** Shortest route from beside `from` to an exit, avoiding `blocked`; null if none fits in 8 cells. */
function findRoute(from: number, blocked = new Set<number>()): number[] | null {
  const path = walk(from, (c) => EXIT_CELLS.includes(c), blocked);
  return path && path.length <= MAX_ROUTE ? path : null;
}

const pad = (route: number[]) => [...route, ...Array(MAX_ROUTE - route.length).fill(PAD)];

describe("HeistCity", function () {
  let deployer: HardhatEthersSigner, alice: HardhatEthersSigner, bob: HardhatEthersSigner;
  let game: HeistCity;
  let token: HeistGold;
  let goldAddr: string;
  let addr: string;
  const hcu: Record<string, { global: number; depth: number }> = {};

  before(async function () {
    [deployer, alice, bob] = await ethers.getSigners();
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    token = await ((await ethers.getContractFactory("HeistGold")) as HeistGold__factory).connect(deployer).deploy();
    goldAddr = await token.getAddress();
    game = await ((await ethers.getContractFactory("HeistCity")) as HeistCity__factory).deploy(goldAddr);
    addr = await game.getAddress();
    await token.connect(deployer).bind(addr);
  });

  after(function () {
    if (Object.keys(hcu).length) {
      console.log("\n    HCU per transaction (worst seen; limits 20M total, 5M depth)");
      for (const [k, v] of Object.entries(hcu))
        console.log(`      ${k.padEnd(22)} ${String(v.global).padStart(10)} ${String(v.depth).padStart(10)}`);
    }
  });

  // ------------------------------------------------------------ helpers

  async function measure(label: string, tx: Promise<{ wait(): Promise<unknown> }>) {
    const receipt = (await (await tx).wait()) as Parameters<typeof fhevm.computeTransactionHCU>[0];
    const info = fhevm.computeTransactionHCU(receipt);
    expect(info.globalHCU, `${label} total HCU`).to.be.lessThan(HCU_TX);
    expect(info.maxHCUDepth, `${label} HCU depth`).to.be.lessThan(HCU_DEPTH);
    const prev = hcu[label] ?? { global: 0, depth: 0 };
    hcu[label] = { global: Math.max(prev.global, info.globalHCU), depth: Math.max(prev.depth, info.maxHCUDepth) };
    return receipt;
  }

  const enc = async (who: HardhatEthersSigner, values: number[]) => {
    const input = fhevm.createEncryptedInput(addr, who.address);
    for (const v of values) input.add8(v);
    return input.encrypt();
  };
  const peek8 = async (handle: string) => Number(await fhevm.debugger.decryptEuint(FhevmType.euint8, handle));
  const mine8 = async (handle: string, who: HardhatEthersSigner) =>
    Number(await fhevm.userDecryptEuint(FhevmType.euint8, handle, addr, who));
  const mineBool = (handle: string, who: HardhatEthersSigner) => fhevm.userDecryptEbool(handle, addr, who);

  // one at a time: the mock coprocessor cannot serve decryptions in parallel
  const peekAll = async (handles: string[]) => {
    const out: number[] = [];
    for (const h of handles) out.push(await peek8(h));
    return out;
  };
  const gold = async (who = alice) => peek8(await game.goldHandle(who.address));
  const blocks = async (who = alice) => peekAll([...(await game.roadblocks(who.address))]);
  const code = async (target: number, who = alice) => peekAll([...(await game.safeCodeHandles(who.address, target))]);

  async function start(who = alice) {
    await measure("startSolo", game.connect(who).startSolo());
  }

  async function scanAt(cell: number, who = alice) {
    const e = await enc(who, [cell]);
    await measure("scan", game.connect(who).scan(e.handles[0], e.inputProof));
  }

  async function guess(target: number, digits: number[], who = alice) {
    const e = await enc(who, digits);
    await measure("trySafe", game.connect(who).trySafe(target, e.handles[0], e.handles[1], e.handles[2], e.inputProof));
    const i = Number(await game.safeTries(who.address, target)) - 1;
    const [exact, near] = await game.safeFeedback(who.address, target, i);
    return { exact: await mine8(exact, who), near: await mine8(near, who) };
  }

  /** Two tries: the first draws the code, the second enters it. */
  async function openSafe(target: number, who = alice) {
    await guess(target, [1, 1, 1], who);
    const f = await guess(target, await code(target, who), who);
    expect(f.exact).to.eq(3);
  }

  async function commit(target: number, route: number[], who = alice) {
    const e = await enc(who, [target, ...route]);
    await measure(
      "commitPlan",
      game.connect(who).commitPlan(e.handles[0], e.handles.slice(1, 9) as never, e.inputProof),
    );
  }

  async function resolveAndFinalize(who = alice) {
    await measure("resolve", game.connect(bob).resolve(who.address));
    const handles = await game.outcomeHandles(who.address);
    const res = await fhevm.publicDecrypt([...handles]);
    await game.connect(bob).finalize(who.address, res.abiEncodedClearValues, res.decryptionProof);
    const [success, caught, caughtAt, g] = await game.finalOutcome(who.address);
    return { success, caught, caughtAt: Number(caughtAt), gold: Number(g) };
  }

  /** Start rounds until one has a clean route from the gold. */
  async function startWinnable(who = alice) {
    for (let k = 0; k < 20; k++) {
      await start(who);
      const g = await gold(who);
      const route = findRoute(TARGET_CELLS[g], new Set(await blocks(who)));
      if (route) return { g, route };
    }
    throw new Error("no winnable round in 20 tries");
  }

  // ------------------------------------------------------------ starting a round

  describe("startSolo", function () {
    it("starts an active round with three sealed roadblocks", async function () {
      await start();
      const [phase, startedAt, scans, tips, sightings, n] = await game.publicState(alice.address);
      expect(phase).to.eq(1n);
      expect(startedAt).to.be.greaterThan(0n);
      expect([scans, tips, sightings, n]).to.deep.eq([0n, 0n, 0n, 3n]);
      expect(await game.roundNumber(alice.address)).to.eq(1n);
    });

    it("emits RoundStarted with the round number", async function () {
      await start();
      await expect(game.connect(alice).startSolo()).to.emit(game, "RoundStarted").withArgs(alice.address, 2n);
    });

    it("draws the gold among the eight targets and roadblocks on the board", async function () {
      await start();
      expect(await gold()).to.be.within(0, 7);
      for (const b of await blocks()) expect(b).to.be.within(0, 63);
    });

    it("draws different gold over many rounds", async function () {
      const seen = new Set<number>();
      for (let i = 0; i < 16; i++) {
        await start();
        seen.add(await gold());
      }
      expect(seen.size).to.be.greaterThanOrEqual(3);
    });

    it("keeps the gold secret from the player, other players and the deployer", async function () {
      await start();
      const h = await game.goldHandle(alice.address);
      for (const who of [alice, bob, deployer]) {
        await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, addr, who)).to.be.rejected;
      }
    });

    it("keeps the roadblocks secret", async function () {
      await start();
      const [h] = await game.roadblocks(alice.address);
      for (const who of [alice, bob, deployer]) {
        await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, addr, who)).to.be.rejected;
      }
    });

    it("lets a player walk away from an active round and start fresh", async function () {
      await start();
      await scanAt(0);
      await start();
      const [, , scans, , , n] = await game.publicState(alice.address);
      expect(scans).to.eq(0n);
      expect(n).to.eq(3n);
    });

    it("keeps rounds of different players apart", async function () {
      await start(alice);
      await start(bob);
      await scanAt(0, alice);
      expect((await game.publicState(bob.address))[2]).to.eq(0n);
      expect((await game.publicState(alice.address))[2]).to.eq(1n);
    });

    it("refuses actions before a round starts", async function () {
      const e = await enc(alice, [0]);
      await expect(game.connect(alice).scan(e.handles[0], e.inputProof)).to.be.revertedWithCustomError(
        game,
        "WrongPhase",
      );
      await expect(game.connect(alice).askInformant(0, 0)).to.be.revertedWithCustomError(game, "WrongPhase");
      await expect(game.connect(alice).reportSighting()).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("refuses actions once the round has run out of time", async function () {
      await start();
      await ethers.provider.send("evm_increaseTime", [30 * 60 + 1]);
      await ethers.provider.send("evm_mine", []);
      await expect(game.connect(alice).askInformant(0, 0)).to.be.revertedWithCustomError(game, "RoundExpired");
    });
  });

  // ------------------------------------------------------------ scans

  describe("scan", function () {
    it("answers NEAR or FAR exactly like the game rules, for the player alone", async function () {
      await start();
      const g = TARGET_CELLS[await gold()];
      const cells = [g, (g + 27) % 64, 63 - g];
      for (let i = 0; i < cells.length; i++) {
        await scanAt(cells[i]);
        const near = await mineBool(await game.scanAnswer(alice.address, i), alice);
        expect(near, `scan at ${cells[i]}, gold at ${g}`).to.eq(manhattan(cells[i], g) <= 3);
      }
    });

    it("is NEAR at exactly three blocks and FAR at four", async function () {
      await start();
      const g = TARGET_CELLS[await gold()];
      const at3 = [...Array(64).keys()].find((x) => manhattan(x, g) === 3)!;
      const at4 = [...Array(64).keys()].find((x) => manhattan(x, g) === 4)!;
      await scanAt(at3);
      await scanAt(at4);
      expect(await mineBool(await game.scanAnswer(alice.address, 0), alice)).to.eq(true);
      expect(await mineBool(await game.scanAnswer(alice.address, 1), alice)).to.eq(false);
    });

    it("hides the answer from everyone else", async function () {
      await start();
      await scanAt(0);
      const h = await game.scanAnswer(alice.address, 0);
      await expect(fhevm.userDecryptEbool(h, addr, bob)).to.be.rejected;
      await expect(fhevm.userDecryptEbool(h, addr, deployer)).to.be.rejected;
    });

    it("makes the police add a roadblock", async function () {
      await start();
      const e = await enc(alice, [10]);
      await expect(game.connect(alice).scan(e.handles[0], e.inputProof))
        .to.emit(game, "Reinforced")
        .withArgs(alice.address, 4);
      expect((await game.publicState(alice.address))[5]).to.eq(4n);
    });

    it("allows three scans per round", async function () {
      await start();
      for (let i = 0; i < 3; i++) await scanAt(i);
      const e = await enc(alice, [5]);
      await expect(game.connect(alice).scan(e.handles[0], e.inputProof)).to.be.revertedWithCustomError(
        game,
        "NoScansLeft",
      );
    });

    it("rejects an encrypted cell made for another player", async function () {
      await start();
      const e = await enc(bob, [10]);
      await expect(game.connect(alice).scan(e.handles[0], e.inputProof)).to.be.reverted;
    });
  });

  // ------------------------------------------------------------ informants

  describe("informants", function () {
    async function tip(kind: number, exit = 0) {
      await measure(`askInformant(${kind})`, game.connect(alice).askInformant(kind, exit));
      const i = Number((await game.publicState(alice.address))[3]) - 1;
      return mineBool(await game.tipAnswer(alice.address, i), alice);
    }

    it("the bartender says whether the gold is on the east side", async function () {
      for (let k = 0; k < 3; k++) {
        await start();
        const g = TARGET_CELLS[await gold()];
        expect(await tip(0)).to.eq((g & 7) >= 4);
      }
    });

    it("the cabbie says whether a roadblock sits in the north half, before the police react", async function () {
      await start();
      const before = await blocks();
      expect(await tip(1)).to.eq(before.some((b) => b < 32));
      expect(await blocks().then((b) => b.length)).to.eq(before.length + 1);
    });

    for (let exit = 0; exit < 4; exit++) {
      it(`the kid says whether a roadblock waits by exit ${exit}`, async function () {
        await start();
        const before = await blocks();
        const near = new Set(around(EXIT_CELLS[exit]));
        expect(await tip(2, exit)).to.eq(before.some((b) => near.has(b)));
      });
    }

    it("each informant answers once and two tips is the limit", async function () {
      await start();
      await tip(0);
      await expect(game.connect(alice).askInformant(0, 0)).to.be.revertedWithCustomError(game, "AlreadyAsked");
      await tip(1);
      await expect(game.connect(alice).askInformant(2, 0)).to.be.revertedWithCustomError(game, "NoTipsLeft");
    });

    it("rejects an unknown informant or exit", async function () {
      await start();
      await expect(game.connect(alice).askInformant(3, 0)).to.be.revertedWithCustomError(game, "BadInformant");
      await expect(game.connect(alice).askInformant(2, 4)).to.be.revertedWithCustomError(game, "BadExit");
    });

    it("keeps tips secret from other players", async function () {
      await start();
      await tip(0);
      await expect(fhevm.userDecryptEbool(await game.tipAnswer(alice.address, 0), addr, bob)).to.be.rejected;
    });
  });

  // ------------------------------------------------------------ patrols

  describe("reportSighting", function () {
    it("adds a roadblock, then waits out the cooldown", async function () {
      await start();
      await expect(game.connect(alice).reportSighting()).to.emit(game, "Spotted").withArgs(alice.address);
      expect((await game.publicState(alice.address))[5]).to.eq(4n);
      await expect(game.connect(alice).reportSighting()).to.be.revertedWithCustomError(game, "TooSoon");
    });

    it("stops after five sightings", async function () {
      await start();
      for (let i = 0; i < 5; i++) {
        await game.connect(alice).reportSighting();
        await ethers.provider.send("evm_increaseTime", [16]);
      }
      await expect(game.connect(alice).reportSighting()).to.be.revertedWithCustomError(game, "NoSightingsLeft");
    });
  });

  describe("roadblock cap", function () {
    it("never grows past sixteen roadblocks", async function () {
      await start();
      for (let i = 0; i < 3; i++) await scanAt(i);
      await game.connect(alice).askInformant(0, 0);
      await game.connect(alice).askInformant(1, 0);
      for (let i = 0; i < 5; i++) {
        await game.connect(alice).reportSighting();
        await ethers.provider.send("evm_increaseTime", [16]);
      }
      // 3 + 3 + 2 + 5 = 13; each safe's seventh try adds 2 more slots, the second safe only fits one
      for (let i = 0; i < 7; i++) await guess(1, [1, 2, 3]);
      for (let i = 0; i < 7; i++) await guess(2, [1, 2, 3]);
      expect((await game.publicState(alice.address))[5]).to.eq(16n);
    });

    it("once full, the police stop reacting: a scan or an alarm adds nothing", async function () {
      await start();
      for (let i = 0; i < 5; i++) {
        await game.connect(alice).reportSighting();
        await ethers.provider.send("evm_increaseTime", [16]);
      }
      // 3 + 5 = 8; four alarms bring it to the cap of 16
      for (const t of [1, 2, 3, 4]) for (let i = 0; i < 7; i++) await guess(t, [1, 2, 3]);
      expect((await game.publicState(alice.address))[5]).to.eq(16n);
      const cell = await enc(alice, [0]);
      await expect(game.connect(alice).scan(cell.handles[0], cell.inputProof)).not.to.emit(game, "Reinforced");
      for (let i = 0; i < 6; i++) await guess(5, [1, 2, 3]);
      const e = await enc(alice, [1, 2, 3]);
      await expect(game.connect(alice).trySafe(5, e.handles[0], e.handles[1], e.handles[2], e.inputProof)).not.to.emit(
        game,
        "Reinforced",
      );
      expect((await game.publicState(alice.address))[5]).to.eq(16n);
    });
  });

  // ------------------------------------------------------------ safes

  describe("trySafe", function () {
    it("scores guesses like the game's safe (right place / wrong place)", async function () {
      await start();
      const guesses = [
        [1, 2, 3],
        [4, 5, 6],
        [7, 8, 1],
        [2, 2, 2],
        [3, 1, 2],
      ];
      for (const g of guesses) {
        const f = await guess(4, g);
        expect(f, `guess ${g}`).to.deep.eq(lockFeedback(g, await code(4)));
      }
    });

    it("counts repeated digits once", async function () {
      await start();
      await guess(3, [1, 1, 1]);
      const c = await code(3);
      const repeat = [c[0], c[0], c[0]];
      expect(await guess(3, repeat)).to.deep.eq(lockFeedback(repeat, c));
    });

    it("draws each digit from 1 to 8", async function () {
      await start();
      for (let t = 0; t < 4; t++) {
        await guess(t, [1, 2, 3]);
        for (const d of await code(t)) expect(d).to.be.within(1, 8);
      }
    });

    it("opens the safe with the right code, for the player's eyes only", async function () {
      await start();
      await openSafe(5);
      const h = await game.safeOpened(alice.address, 5);
      expect(await mineBool(h, alice)).to.eq(true);
      await expect(fhevm.userDecryptEbool(h, addr, bob)).to.be.rejected;
    });

    it("keeps the code secret", async function () {
      await start();
      await guess(0, [1, 2, 3]);
      const [h] = await game.safeCodeHandles(alice.address, 0);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, addr, alice)).to.be.rejected;
    });

    it("on the seventh miss the alarm adds two live roadblocks and the safe locks", async function () {
      await start();
      await guess(6, [1, 2, 3]);
      const c = await code(6);
      const wrong = c.map((d) => (d % 8) + 1); // every digit off by one: never the code
      for (let i = 1; i < 6; i++) await guess(6, wrong);
      const n = (await blocks()).length;
      await guess(6, wrong);
      const after = await blocks();
      expect(after.length).to.eq(n + 2);
      for (const b of after.slice(-2)) expect(b).to.be.within(0, 63);
      expect(await mineBool(await game.safeOpened(alice.address, 6), alice)).to.eq(false);
      const e = await enc(alice, c);
      await expect(
        game.connect(alice).trySafe(6, e.handles[0], e.handles[1], e.handles[2], e.inputProof),
      ).to.be.revertedWithCustomError(game, "SafeLocked");
    });

    it("an opened safe's last try still adds two slots, but they block nothing", async function () {
      await start();
      await openSafe(7);
      for (let i = 2; i < 7; i++) await guess(7, [1, 1, 1]);
      const after = await blocks();
      expect(after.slice(-2)).to.deep.eq([NO_ROADBLOCK, NO_ROADBLOCK]);
    });

    it("a guess with a digit outside 1 to 8 scores nothing and still uses a try", async function () {
      await start();
      await guess(2, [1, 1, 1]);
      const c = await code(2);
      // a 0 would be a blank that matches nothing: "is the first digit c[0]?" would read the code one digit at a time
      for (const g of [
        [c[0], 0, 0],
        [c[0], c[1], 9],
        [0, 0, 0],
      ]) {
        expect(await guess(2, g), `guess ${g}`).to.deep.eq({ exact: 0, near: 0 });
      }
      expect(await game.safeTries(alice.address, 2)).to.eq(4n);
      expect(await mineBool(await game.safeOpened(alice.address, 2), alice)).to.eq(false);
    });

    it("rejects a target that does not exist", async function () {
      await start();
      const e = await enc(alice, [1, 2, 3]);
      await expect(
        game.connect(alice).trySafe(8, e.handles[0], e.handles[1], e.handles[2], e.inputProof),
      ).to.be.revertedWithCustomError(game, "BadTarget");
    });

    it("guessing does not make the police react", async function () {
      await start();
      await guess(0, [1, 2, 3]);
      expect((await game.publicState(alice.address))[5]).to.eq(3n);
    });
  });

  // ------------------------------------------------------------ the heist

  describe("commit, resolve and finalize", function () {
    it("a clean route from the opened gold target gets away", async function () {
      const { g, route } = await startWinnable();
      await openSafe(g);
      await commit(g, pad(route));
      const out = await resolveAndFinalize();
      expect(out).to.deep.eq({ success: true, caught: false, caughtAt: 255, gold: g });
      expect(await game.phaseOf(alice.address)).to.eq(4n);
    });

    it("the right target with its safe still shut gets nothing", async function () {
      const { g, route } = await startWinnable();
      await commit(g, pad(route));
      const out = await resolveAndFinalize();
      expect(out.success).to.eq(false);
      expect(out.caught).to.eq(false);
    });

    it("the wrong target gets nothing, even when opened", async function () {
      const { g, route } = await startWinnable();
      const wrong = (g + 1) % 8;
      await openSafe(wrong);
      // a clean route from the gold's target cell is not a valid route from the wrong one; build one for it
      const r = findRoute(TARGET_CELLS[wrong], new Set(await blocks())) ?? route; // invalid fallback is fine: still no gold
      await commit(wrong, pad(r));
      const out = await resolveAndFinalize();
      expect(out.success).to.eq(false);
    });

    it("a route through a roadblock is caught at that step", async function () {
      // target 0 (cell 40); look for a round whose roadblock sits on a short detour to an exit
      for (let k = 0; k < 30; k++) {
        await start();
        const b = await blocks();
        for (const cell of b) {
          const to = walk(40, (c) => c === cell);
          const rest = to && findRoute(cell);
          if (!to || !rest || to.length + rest.length > MAX_ROUTE) continue;
          const route = [...to, ...rest];
          await commit(0, pad(route));
          const out = await resolveAndFinalize();
          expect(out.caught).to.eq(true);
          expect(out.success).to.eq(false);
          expect(out.caughtAt).to.eq(route.findIndex((c) => b.includes(c)));
          return;
        }
      }
      throw new Error("no roadblock within reach in 30 rounds");
    });

    it("reports the first roadblock hit, matching the game rules", async function () {
      for (let k = 0; k < 4; k++) {
        await start();
        const g = await gold();
        const b = new Set(await blocks());
        const route = findRoute(TARGET_CELLS[g], new Set())!;
        await commit(g, pad(route));
        const out = await resolveAndFinalize();
        const first = route.findIndex((c) => b.has(c));
        expect(out.caught).to.eq(first >= 0);
        expect(out.caughtAt).to.eq(first >= 0 ? first : 255);
        expect(out.gold).to.eq(g);
      }
    });

    // target 0 is the Cipher Bank at cell 40 (row 5, column 0); the Bridge exit (32) is right above it
    it("accepts a plain route from the target to an exit", async function () {
      await start();
      await commit(0, pad([48, 56, 57, 58]));
      await game.connect(bob).resolve(alice.address);
      const [, , validH] = await game.planHandles(alice.address);
      expect(await fhevm.publicDecryptEbool(validH)).to.eq(true);
    });

    const invalid: [string, number[]][] = [
      ["a first cell that does not touch the target", [42, 34, 33, 32]],
      ["an empty route", []],
      ["a route that starts with padding", [PAD, 32]],
      ["a jump between cells", [48, 50, 58]],
      ["padding in the middle", [48, PAD, 56, 57, 58]],
      ["a route that ends away from an exit", [48, 56, 57]],
      ["a route through the target itself", [40, 32]],
      // rows 8 and up don't exist: without the board check such a route dodges every roadblock
      ["a route that dips under the map", [48, 56, 64, 65, 66, 58]],
    ];
    for (const [name, route] of invalid) {
      it(`counts ${name} as caught`, async function () {
        await start();
        await commit(0, pad(route));
        const out = await resolveAndFinalize();
        expect(out.caught).to.eq(true);
        expect(out.success).to.eq(false);
        expect(out.caughtAt).to.eq(ILLEGAL_ROUTE);
        const [, , validH] = await game.planHandles(alice.address);
        expect(await fhevm.publicDecryptEbool(validH)).to.eq(false);
      });
    }

    it("accepts a full eight-cell route", async function () {
      await start();
      // from the Museum (62) the long way round to the Metro (58)
      await commit(TARGET_CELLS.indexOf(62), [54, 53, 45, 44, 52, 51, 59, 58]);
      await game.connect(bob).resolve(alice.address);
      const [, , validH] = await game.planHandles(alice.address);
      expect(await fhevm.publicDecryptEbool(validH)).to.eq(true);
    });

    it("keeps the plan secret until it is resolved, then lets anyone check it", async function () {
      await start();
      const g = await gold();
      await commit(g, pad(findRoute(TARGET_CELLS[g], new Set())!));
      const [targetH, route] = await game.planHandles(alice.address);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, targetH, addr, bob)).to.be.rejected;
      await expect(fhevm.publicDecryptEuint(FhevmType.euint8, targetH)).to.be.rejected;
      await game.connect(bob).resolve(alice.address);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, targetH))).to.eq(g);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, route[7]))).to.eq(
        pad(findRoute(TARGET_CELLS[g], new Set())!)[7],
      );
      const blockHandles = await game.roadblocks(alice.address);
      expect(Number(await fhevm.publicDecryptEuint(FhevmType.euint8, blockHandles[0]))).to.eq((await blocks())[0]);
    });

    it("locks the round once the plan is in", async function () {
      await start();
      await commit(0, pad([32]));
      await expect(game.connect(alice).askInformant(0, 0)).to.be.revertedWithCustomError(game, "WrongPhase");
      await expect(game.connect(alice).startSolo()).to.be.revertedWithCustomError(game, "RoundInProgress");
      const e = await enc(alice, [0, ...pad([32])]);
      await expect(
        game.connect(alice).commitPlan(e.handles[0], e.handles.slice(1, 9) as never, e.inputProof),
      ).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("a resolved round waiting for its reveal blocks a new one until it expires", async function () {
      await start();
      await commit(0, pad([32]));
      await game.connect(alice).resolve(alice.address);
      await expect(game.connect(alice).startSolo()).to.be.revertedWithCustomError(game, "RoundInProgress");
      await ethers.provider.send("evm_increaseTime", [30 * 60 + 1]);
      await expect(game.connect(alice).startSolo()).to.emit(game, "RoundStarted");
    });

    it("a stuck committed round can be abandoned after it expires", async function () {
      await start();
      await commit(0, pad([32]));
      await ethers.provider.send("evm_increaseTime", [30 * 60 + 1]);
      await expect(game.connect(alice).startSolo()).to.emit(game, "RoundStarted");
    });

    it("resolve needs a committed plan and runs once", async function () {
      await start();
      await expect(game.connect(bob).resolve(alice.address)).to.be.revertedWithCustomError(game, "WrongPhase");
      await commit(0, pad([32]));
      await game.connect(bob).resolve(alice.address);
      await expect(game.connect(bob).resolve(alice.address)).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("finalize rejects a forged result", async function () {
      await start();
      const g = await gold();
      await commit(g, pad(findRoute(TARGET_CELLS[g], new Set())!));
      await game.connect(bob).resolve(alice.address);
      const res = await fhevm.publicDecrypt([...(await game.outcomeHandles(alice.address))]);
      const forged = ethers.AbiCoder.defaultAbiCoder().encode(
        ["bool", "bool", "uint8", "uint8"],
        [true, false, 255, g],
      );
      await expect(game.connect(bob).finalize(alice.address, forged, res.decryptionProof)).to.be.reverted;
    });

    it("finalize cannot be replayed", async function () {
      await start();
      await commit(0, pad([32]));
      await game.connect(bob).resolve(alice.address);
      const res = await fhevm.publicDecrypt([...(await game.outcomeHandles(alice.address))]);
      await expect(game.connect(bob).finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof)).to.emit(
        game,
        "RoundFinalized",
      );
      await expect(
        game.connect(bob).finalize(alice.address, res.abiEncodedClearValues, res.decryptionProof),
      ).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("a finished round can be followed by a new one", async function () {
      await start();
      await commit(0, pad([32]));
      await resolveAndFinalize();
      await start();
      expect(await game.phaseOf(alice.address)).to.eq(1n);
      expect(await game.roundNumber(alice.address)).to.eq(2n);
    });
  });

  // ------------------------------------------------------------ budget

  describe("nothing branches on a secret", function () {
    it("a won heist and a lost heist cost exactly the same gas to resolve", async function () {
      // the same player in two fresh cities: one gets away with the gold, one walks out of the wrong building
      const run = async (win: boolean) => {
        token = await ((await ethers.getContractFactory("HeistGold")) as HeistGold__factory).connect(deployer).deploy();
        goldAddr = await token.getAddress();
        game = await ((await ethers.getContractFactory("HeistCity")) as HeistCity__factory).deploy(goldAddr);
        addr = await game.getAddress();
        await token.connect(deployer).bind(addr);
        const { g, route } = await startWinnable();
        const t = win ? g : (g + 1) % 8;
        await openSafe(t);
        await commit(t, pad(win ? route : (findRoute(TARGET_CELLS[t], new Set(await blocks())) ?? route)));
        const receipt = await (await game.connect(deployer).resolve(alice.address)).wait();
        const handles = [...(await game.outcomeHandles(alice.address))];
        const success = (await fhevm.publicDecrypt(handles)).clearValues[handles[0] as `0x${string}`];
        return { gas: receipt!.gasUsed, success, roadblocks: (await game.publicState(alice.address))[5] };
      };
      const won = await run(true),
        lost = await run(false);
      expect(won.success).to.eq(true);
      expect(lost.success).to.eq(false);
      expect(won.roadblocks).to.eq(lost.roadblocks);
      expect(won.gas).to.eq(lost.gas);
      console.log(`      resolve gas: won ${won.gas}, lost ${lost.gas}, ${won.roadblocks} roadblocks`);
    });
  });

  describe("HeistGold loot (ERC-7984)", function () {
    const bars = async (who: HardhatEthersSigner) => {
      const h = await token.confidentialBalanceOf(who.address);
      return h === ethers.ZeroHash ? 0 : Number(await fhevm.userDecryptEuint(FhevmType.euint64, h, goldAddr, who));
    };

    it("is a whole-number confidential token bound to the game", async function () {
      expect(await token.name()).to.eq("Heist City Gold");
      expect(await token.symbol()).to.eq("HGOLD");
      expect(await token.decimals()).to.eq(0n);
      expect(await token.game()).to.eq(addr);
      expect(await game.loot()).to.eq(goldAddr);
    });

    it("can be bound once, by its deployer only", async function () {
      await expect(token.connect(deployer).bind(bob.address)).to.be.revertedWithCustomError(token, "AlreadyBound");
      const fresh = await ((await ethers.getContractFactory("HeistGold")) as HeistGold__factory)
        .connect(deployer)
        .deploy();
      await expect(fresh.connect(bob).bind(bob.address)).to.be.revertedWithCustomError(fresh, "NotDeployer");
    });

    it("only the game can mint", async function () {
      await expect(token.connect(alice).mint(alice.address, ethers.ZeroHash)).to.be.revertedWithCustomError(
        token,
        "NotGame",
      );
    });

    it("a getaway pays a secret haul of 16 to 79 bars, for the player's eyes only", async function () {
      const { g, route } = await startWinnable();
      await openSafe(g);
      await commit(g, pad(route));
      expect((await resolveAndFinalize()).success).to.eq(true);
      const got = await bars(alice);
      expect(got).to.be.within(16, 79);
      const payout = await game.payoutHandle(alice.address);
      expect(Number(await fhevm.userDecryptEuint(FhevmType.euint64, payout, addr, alice))).to.eq(got);
      const balance = await token.confidentialBalanceOf(alice.address);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, balance, goldAddr, bob)).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, payout, addr, bob)).to.be.rejected;
    });

    it("keeps the haul out of the public replay", async function () {
      const { g, route } = await startWinnable();
      await openSafe(g);
      await commit(g, pad(route));
      await resolveAndFinalize();
      await expect(fhevm.publicDecryptEuint(FhevmType.euint64, await game.payoutHandle(alice.address))).to.be.rejected;
    });

    it("a lost heist mints nothing, through the same transaction", async function () {
      await start();
      await commit(0, pad([42]));
      const out = await resolveAndFinalize();
      expect(out.success).to.eq(false);
      expect(await bars(alice)).to.eq(0);
      expect(
        Number(await fhevm.userDecryptEuint(FhevmType.euint64, await game.payoutHandle(alice.address), addr, alice)),
      ).to.eq(0);
    });

    it("bars add up over rounds and can be sent confidentially", async function () {
      let total = 0;
      for (let k = 0; k < 2; k++) {
        const { g, route } = await startWinnable();
        await openSafe(g);
        await commit(g, pad(route));
        await resolveAndFinalize();
        total = await bars(alice);
      }
      expect(total).to.be.within(32, 158);
      const e = await fhevm.createEncryptedInput(goldAddr, alice.address).add64(5).encrypt();
      await token
        .connect(alice)
        ["confidentialTransfer(address,bytes32,bytes)"](bob.address, e.handles[0], e.inputProof);
      expect(await bars(bob)).to.eq(5);
      expect(await bars(alice)).to.eq(total - 5);
    });
  });

  describe("HCU budget", function () {
    it("the heaviest round still fits each transaction (16 roadblocks, all safes tried)", async function () {
      await start();
      for (let i = 0; i < 3; i++) await scanAt(i * 9);
      await measure("askInformant(1)", game.connect(alice).askInformant(1, 0));
      await measure("askInformant(2)", game.connect(alice).askInformant(2, 3));
      for (let i = 0; i < 5; i++) {
        await game.connect(alice).reportSighting();
        await ethers.provider.send("evm_increaseTime", [16]);
      }
      for (let t = 0; t < 8; t++) await guess(t, [1, 2, 3]);
      await openSafe(0);
      for (let i = 0; i < 6; i++) await guess(3, [8, 8, 8]);
      for (let i = 0; i < 6; i++) await guess(4, [8, 8, 8]);
      expect((await game.publicState(alice.address))[5]).to.eq(16n);
      await commit(0, pad([32]));
      await resolveAndFinalize();
    });
  });
});
