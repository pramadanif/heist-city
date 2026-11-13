import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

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
