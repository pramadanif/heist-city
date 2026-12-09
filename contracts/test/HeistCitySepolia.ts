import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments, network } from "hardhat";
import { expect } from "chai";
import type { HttpNetworkConfig } from "hardhat/types";
import type { ZamaSDK } from "@zama-fhe/sdk";
import { decryptMine, decryptPublic, encrypt8, zamaSepolia } from "../tasks/zama";
import { HeistCity } from "../types";

// One full round against the deployed contract on Sepolia through the Zama SDK (@zama-fhe/sdk): real input proofs,
// user decryption with a permit, public decryption by the KMS, and finalize() checking its signatures.
//   npx hardhat test --network sepolia test/HeistCitySepolia.ts
describe("HeistCity on Sepolia", function () {
  let player: HardhatEthersSigner;
  let game: HeistCity;
  let addr: string;
  let zama: ZamaSDK;

  before(async function () {
    if (fhevm.isMock) {
      console.warn("This test suite runs on Sepolia only");
      this.skip();
    }
    [player] = await ethers.getSigners();
    addr = (await deployments.get("HeistCity")).address;
    game = (await ethers.getContractAt("HeistCity", addr)) as unknown as HeistCity;
    zama = await zamaSepolia((network.config as HttpNetworkConfig).url, player as never);
  });

  const log = (msg: string) => console.log(`      ${new Date().toISOString().slice(11, 19)} ${msg}`);
  // a load-balanced public RPC can simulate against a block behind our last transaction and refuse with a phase
  // error before anything is sent: ask again a few times
  const send = async (
    label: string,
    tx: () => Promise<{ hash: string; wait(): Promise<{ blockNumber: number } | null> }>,
  ) => {
    let t;
    for (let i = 0; !t; i++) {
      try {
        t = await tx();
      } catch (e) {
        if (i >= 5 || (e as { code?: string }).code !== "CALL_EXCEPTION") throw e;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    const receipt = await t.wait();
    log(`${label} ${t.hash}`);
    return receipt!.blockNumber;
  };
  // the ACL grant and the ciphertext reach the relayer a few blocks after the transaction; retry until they do
  async function retry<T>(label: string, fn: () => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (i >= 30) throw e;
        if (i === 0) log(`${label}: waiting for the relayer…`);
        await new Promise((r) => setTimeout(r, 6000));
      }
    }
  }
  const enc = (values: number[]) => encrypt8(zama, addr, player.address, values);
  const mine = async (handle: string) => (await decryptMine(zama, [addr], [{ handle, contract: addr }]))[0];

  it("plays a round from start to a verified result", async function () {
    this.timeout(15 * 60_000);

    await send("startSolo", () => game.connect(player).startSolo());

    const cell = await enc([40]);
    await send("scan", () => game.connect(player).scan(cell.handles[0], cell.inputProof));
    const scanH = await retry("read", () => game.scanAnswer(player.address, 0));
    const near = await retry("scan", () => mine(scanH));
    log(`scan at cell 40: ${near ? "NEAR" : "FAR"} (decrypted for the player)`);

    await send("askInformant(bartender)", () => game.connect(player).askInformant(0, 0));
    const tipH = await retry("read", () => game.tipAnswer(player.address, 0));
    const east = await retry("tip", () => mine(tipH));
    log(`bartender: gold is on the ${east ? "east" : "west"} side`);

    const guess = await enc([1, 2, 3]);
    await send("trySafe(0, 1 2 3)", () =>
      game.connect(player).trySafe(0, guess.handles[0], guess.handles[1], guess.handles[2], guess.inputProof),
    );
    const [exactH, nearH] = await retry("read", () => game.safeFeedback(player.address, 0, 0));
    const exact = await retry("safe", () => mine(exactH));
    const close = await retry("safe", () => mine(nearH));
    log(`safe feedback: ${exact} right place, ${close} wrong place`);
    expect(Number(exact) + Number(close)).to.be.lessThanOrEqual(3);

    // Cipher Bank (cell 40) straight up to the Bridge exit (32), padded to 8 cells
    const plan = await enc([0, 32, 255, 255, 255, 255, 255, 255, 255]);
    await send("commitPlan", () =>
      game.connect(player).commitPlan(plan.handles[0], plan.handles.slice(1, 9) as never, plan.inputProof),
    );
    await send("resolve", () => game.connect(player).resolve(player.address));

    const outH = await retry("read", async () => {
      const h = [...(await game.outcomeHandles(player.address))];
      if (h.some((x) => x === ethers.ZeroHash)) throw new Error("not resolved yet on this node");
      return h;
    });
    const res = await retry("public decrypt", () => decryptPublic(zama, outH));
    log("KMS public decryption done");
    const finalBlock = await send("finalize", () =>
      game.connect(player).finalize(player.address, res.abiEncodedClearValues, res.decryptionProof),
    );

    // read at the finalize block: a load-balanced RPC node a block behind would answer with an empty result
    const [success, caught, caughtAt, gold] = await retry("read", () =>
      game.finalOutcome(player.address, { blockTag: finalBlock }),
    );
    log(`outcome: success=${success} caught=${caught} caughtAt=${caughtAt} gold=${gold}`);
    // the safe was never opened, so this plan can never win
    expect(success).to.eq(false);

    // the payout is an ERC-7984 amount only the player can decrypt: 0 bars for this round
    const payoutH = await retry("read", () => game.payoutHandle(player.address, { blockTag: finalBlock }));
    const payout = await retry("payout", () => mine(payoutH));
    log(`HeistGold paid for this round: ${payout} bars (decrypted for the player)`);
    expect(payout).to.eq(0n);
  });
});
