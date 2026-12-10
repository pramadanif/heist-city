import { task } from "hardhat/config";
import type { HardhatRuntimeEnvironment, HttpNetworkConfig, TaskArguments } from "hardhat/types";
import { decryptPublic, zamaSepolia } from "./zama";

const PHASES = ["None", "Active", "Committed", "Resolved", "Finalized"];

/**
 * Show a player's public round state, the part anyone can read from the chain.
 *
 *   npx hardhat --network sepolia heist:state --player 0x...
 */
task("heist:state", "Show a player's public round state")
  .addParam("player", "The player's address")
  .addOptionalParam("address", "HeistCity address (defaults to the deployment)")
  .setAction(async function (args: TaskArguments, hre) {
    const at = args.address ?? (await hre.deployments.get("HeistCity")).address;
    const game = await hre.ethers.getContractAt("HeistCity", at);
    const [phase, startedAt, scans, tips, sightings, roadblocks] = await game.publicState(args.player);
    console.log(`HeistCity ${at}`);
    console.log(`  round      ${await game.roundNumber(args.player)}`);
    console.log(`  phase      ${PHASES[Number(phase)]}`);
    console.log(`  started    ${startedAt ? new Date(Number(startedAt) * 1000).toISOString() : "-"}`);
    console.log(`  scans ${scans}  tips ${tips}  sightings ${sightings}  roadblocks ${roadblocks} (all encrypted)`);
    if (Number(phase) === 4) {
      const [success, caught, caughtAt, gold] = await game.finalOutcome(args.player);
      console.log(
        `  outcome    ${success ? "got away with the gold" : caught ? `caught at step ${caughtAt}` : "no gold"}; gold was at target ${gold}`,
      );
    }
  });

// The board, as in frontend/src/game/world.ts. Cells are row * 8 + column.
const TARGET_CELLS = [40, 13, 19, 9, 38, 16, 51, 62];
const EXIT_CELLS = [0, 31, 58, 32];
const PAD = 255;
const touching = (a: number, b: number) => Math.abs((a >> 3) - (b >> 3)) + Math.abs((a & 7) - (b & 7)) === 1;

/** Zama's KMSVerifier on Sepolia (@fhevm/solidity ZamaConfig). */
const KMS_VERIFIER_SEPOLIA = "0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A";

/**
 * Check a finished round yourself: decrypt every revealed secret with the public KMS decryption, recompute the
 * outcome from the rules, and compare it with what finalize() recorded. The KMS signatures on every revealed value
 * are checked too, so the relayer isn't trusted either. Needs no key.
 *
 *   npx hardhat --network sepolia heist:verify --player 0x...
 */
task("heist:verify", "Recompute a finished round from its revealed secrets")
  .addParam("player", "The player's address")
  .addOptionalParam("address", "HeistCity address (defaults to the deployment)")
  .setAction(async function (args: TaskArguments, hre) {
    const zama = await zamaSepolia((hre.network.config as HttpNetworkConfig).url);
    const at = args.address ?? (await hre.deployments.get("HeistCity")).address;
    const game = await hre.ethers.getContractAt("HeistCity", at);
    const phase = Number(await game.phaseOf(args.player));
    if (phase < 3) throw new Error(`round is ${PHASES[phase]}: nothing is revealed until resolve()`);

    const [targetH, routeH, validH, openedH] = await game.planHandles(args.player);
    const blockH = [...(await game.roadblocks(args.player))];
    const goldH = await game.goldHandle(args.player);
    const handles = [goldH, targetH, ...routeH, validH, openedH, ...blockH];
    const res = await decryptPublic(zama, handles);
    const clear = res.clearValues as Record<string, bigint | boolean>;
    const n = (h: string) => Number(clear[h]);
    // don't take the relayer's word for these values: the KMS signed them, and Zama's KMSVerifier on Sepolia checks
    // those signatures (the same check FHE.checkSignatures runs inside finalize)
    const kms = new hre.ethers.Contract(
      KMS_VERIFIER_SEPOLIA,
      ["function verifyDecryptionEIP712KMSSignatures(bytes32[],bytes,bytes) returns (bool)"],
      hre.ethers.provider,
    );
    const signed = (await kms.verifyDecryptionEIP712KMSSignatures.staticCall(
      handles,
      res.abiEncodedClearValues,
      res.decryptionProof,
    )) as boolean;

    const gold = n(goldH),
      target = n(targetH),
      opened = clear[openedH] === true;
    const route = [...routeH].map(n);
    const roadblocks = blockH.map(n);
    const real = route.slice(0, route.indexOf(PAD) < 0 ? 8 : route.indexOf(PAD));

    // the same rules as resolve(), in plain TypeScript
    const padOk = route.every((c, i) => c !== PAD || route.slice(i).every((x) => x === PAD));
    let valid =
      real.length > 0 &&
      padOk &&
      real.every((c) => c < 64) && // a cell past 63 would be a row under the map
      touching(TARGET_CELLS[target], real[0]) &&
      EXIT_CELLS.includes(real[real.length - 1]);
    for (let i = 1; i < real.length; i++) valid &&= touching(real[i - 1], real[i]);
    const hit = real.findIndex((c) => roadblocks.includes(c));
    const caught = !valid || hit >= 0;
    const caughtAt = !valid ? 254 : hit >= 0 ? hit : 255; // ILLEGAL_ROUTE, the step hit, or NOT_CAUGHT
    const success = target === gold && opened && !caught;

    console.log(`HeistCity ${at}, round ${await game.roundNumber(args.player)} of ${args.player}`);
    console.log(
      `  gold at target ${gold}; plan: target ${target} (safe ${opened ? "open" : "shut"}), route ${real.join(" → ") || "(empty)"}`,
    );
    console.log(`  roadblocks ${roadblocks.map((b) => (b === 254 ? "–" : b)).join(", ")}`);
    console.log(
      signed
        ? `  ✓ the KMS signed all ${handles.length} revealed values (KMSVerifier ${KMS_VERIFIER_SEPOLIA})`
        : "  ✕ the KMS signatures on the revealed values do not check out",
    );
    if (!signed) process.exitCode = 1;
    console.log(`  recomputed: valid=${valid} caught=${caught} caughtAt=${caughtAt} success=${success}`);
    if (phase < 4) {
      console.log("  not finalized yet: anyone can call finalize() with the KMS-signed values");
      return;
    }
    const [fs, fc, fat, fg] = await game.finalOutcome(args.player);
    const same = fs === success && fc === caught && Number(fat) === caughtAt && Number(fg) === gold;
    console.log(`  finalize() recorded: success=${fs} caught=${fc} caughtAt=${fat} gold=${fg}`);
    console.log(
      same ? "  ✓ the recorded result matches the rules" : "  ✕ MISMATCH between the rules and the recorded result",
    );
    if (!same) process.exitCode = 1;
  });

/**
 * Copy the deployment (address, block and ABI) into the frontend.
 *
 *   npx hardhat --network sepolia heist:export
 */
task("heist:export", "Write the HeistCity and HeistGold deployment into frontend/src/web3/deployment.json").setAction(
  async function (_args: TaskArguments, hre) {
    const fs = await import("fs");
    const path = await import("path");
    const d = await hre.deployments.get("HeistCity");
    const g = await hre.deployments.get("HeistGold");
    const out = {
      chainId: Number(hre.network.config.chainId),
      address: d.address,
      deployBlock: d.receipt?.blockNumber,
      abi: d.abi,
      loot: { address: g.address, abi: g.abi },
    };
    const file = path.join(hre.config.paths.root, "../frontend/src/web3/deployment.json");
    fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
    console.log(`wrote ${path.relative(process.cwd(), file)}: HeistCity ${d.address}, HeistGold ${g.address}`);
  },
);

/** HeistCity's address: the local deployment record if there is one, else the frontend's copy (as in CI). */
async function gameAddress(hre: HardhatRuntimeEnvironment) {
  try {
    return (await hre.deployments.get("HeistCity")).address;
  } catch {
    const fs = await import("fs");
    const path = await import("path");
    const file = path.join(hre.config.paths.root, "../frontend/src/web3/deployment.json");
    return JSON.parse(fs.readFileSync(file, "utf8")).address as string;
  }
}

/**
 * The night shift: finds heists that players left half done (a plan committed, or resolved but not finalized) and
 * finishes them, so no round stays open. Anyone may do this; the result is decided by the contract and the KMS.
 *
 *   npx hardhat --network sepolia heist:night-shift [--blocks 7200] [--player 0x...]
 */
task("heist:night-shift", "Resolve and finalize heists left half done")
  .addOptionalParam("blocks", "How far back to look for committed plans", "7200")
  .addOptionalParam("player", "Only this player")
  .setAction(async function (args: TaskArguments, hre) {
    const { ethers } = hre;
    const zama = await zamaSepolia((hre.network.config as HttpNetworkConfig).url);
    const at = await gameAddress(hre);
    const game = await ethers.getContractAt("HeistCity", at);
    const head = (await ethers.provider.getBlockNumber()) - 3; // public RPCs lag a block or two
    const players = new Set<string>(args.player ? [ethers.getAddress(args.player)] : []);
    if (!args.player) {
      for (let to = head; to > head - Number(args.blocks); to -= 1000) {
        const from = Math.max(to - 999, head - Number(args.blocks));
        for (let i = 0; ; i++) {
          try {
            for (const e of await game.queryFilter(game.filters.PlanCommitted(), from, to)) players.add(e.args.player);
            break;
          } catch (e) {
            if (i >= 4) throw e;
            await new Promise((r) => setTimeout(r, 2000));
          }
        }
      }
    }
    console.log(`HeistCity ${at}: ${players.size} player(s) committed a plan in the last ${args.blocks} blocks`);
    for (const player of players) {
      const phase = Number(await game.phaseOf(player));
      if (phase !== 2 && phase !== 3) continue;
      if (phase === 2) {
        const tx = await game.resolve(player);
        await tx.wait();
        console.log(`  ${player}: resolve ${tx.hash}`);
      }
      const handles = await (async () => {
        for (let i = 0; ; i++) {
          const h = [...(await game.outcomeHandles(player))];
          if (!h.some((x) => x === ethers.ZeroHash)) return h;
          if (i >= 10) throw new Error("outcome handles not visible yet");
          await new Promise((r) => setTimeout(r, 3000));
        }
      })();
      const res = await decryptPublic(zama, handles);
      const tx = await game.finalize(player, res.abiEncodedClearValues, res.decryptionProof);
      await tx.wait();
      console.log(`  ${player}: finalize ${tx.hash}`);
    }
    console.log("night shift done");
  });

/**
 * Verify a deployment on Etherscan with the exact compiler input hardhat-deploy recorded at deploy time. The FHEVM
 * plugin adjusts ZamaConfig.sol for the target network while deploying, so a fresh compile does not match the
 * deployed bytecode and `hardhat verify` fails; the recorded input does match.
 *
 *   npx hardhat --network sepolia heist:etherscan --name HeistCity
 */
task("heist:etherscan", "Verify a deployment on Etherscan with its recorded compiler input")
  .addParam("name", "HeistCity or HeistGold")
  .setAction(async function (args: TaskArguments, hre) {
    const fs = await import("fs");
    const path = await import("path");
    const d = await hre.deployments.get(args.name);
    const dir = path.join(hre.config.paths.root, "deployments", hre.network.name, "solcInputs");
    const input = JSON.parse(fs.readFileSync(path.join(dir, `${d.solcInputHash}.json`), "utf8"));
    const source = Object.keys(input.sources).find((s) => s.endsWith(`/${args.name}.sol`))!;
    const ctor = new hre.ethers.Interface(d.abi).encodeDeploy(d.args ?? []).slice(2);
    const key = hre.config.etherscan.apiKey as string;
    const url = `https://api.etherscan.io/v2/api?chainid=${hre.network.config.chainId}`;
    const body = new URLSearchParams({
      apikey: key,
      module: "contract",
      action: "verifysourcecode",
      contractaddress: d.address,
      sourceCode: JSON.stringify(input),
      codeformat: "solidity-standard-json-input",
      contractname: `${source}:${args.name}`,
      compilerversion: `v${hre.config.solidity.compilers[0].version}+commit.40a35a09`,
      constructorArguements: ctor,
    });
    const sent = (await (await fetch(url, { method: "POST", body })).json()) as { status: string; result: string };
    console.log(`${args.name} ${d.address}: ${sent.result}`);
    if (sent.status !== "1") return;
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 6000));
      const check = `${url}&module=contract&action=checkverifystatus&guid=${sent.result}&apikey=${key}`;
      const s = (await (await fetch(check)).json()) as { result: string };
      if (!/Pending/i.test(s.result)) {
        console.log(`  ${s.result}`);
        return;
      }
    }
    console.log("  still pending in Etherscan's queue; check the contract page later");
  });
