# Privacy model: what the police see, and what they never will

This is the honest list. Everything below is checked by the tests in `contracts/test/HeistCity.ts` unless it says
otherwise.

## Hidden until the reveal

| Value | Type | Readable by |
| --- | --- | --- |
| Gold target | `euint8` | the contract only |
| Roadblock cells | `euint8[]` | the contract only |
| Safe codes | `euint8[3]` per target | the contract only |
| Plan: target and 8 route cells | `euint8` × 9 | the contract only |
| Scan answers (near or far) | `ebool` | the contract and the player |
| Informant answers | `ebool` | the contract and the player |
| Safe feedback (right place, wrong place) and whether a safe is open | `euint8`, `ebool` | the contract and the player |
| The haul a round paid, and the player's HeistGold balance (ERC-7984) | `euint64` | the player, and the contracts that hold it |

The deployer has no decryption right and no admin function in the game. Its one power is `HeistGold.bind`, used once
at deployment to make HeistCity the only minter; a second call reverts (`AlreadyBound`).

## What the police see, on purpose

The police in the game are everyone watching the chain. They can see:

- **That you acted, and when.** Each scan, tip, sighting and safe guess is a transaction. This is the game's main
  mechanic: every scan, tip and sighting adds an encrypted roadblock (up to 16). A safe guess adds none; only a
  safe's seventh miss sets off the alarm.
- **How many** scans, tips and sightings you used, and how many roadblocks exist (`publicState`).
- **Which informant you asked**, and for the kid, **which exit you asked about**. The answer stays hidden.
- **Which safe you are trying** and how many guesses you have made. The code and how close you are stay hidden. A
  player who stops guessing before the seventh try probably opened it, so an observer can guess that a safe opened,
  not which digits it took. On the seventh try two alarm slots are always added, live only if the safe stayed shut,
  so the alarm itself does not tell.
- **Where you scanned from** is encrypted; that you scanned is not.
- **The route length** is hidden by padding every plan to 8 cells.
- **Which target you planned can often be guessed.** Only an opened safe can pay, and every safe try is public, so a
  player who worked on one safe and stopped early has all but named the target; asking Pip about an exit names the
  exit. The plan itself stays encrypted, and so does whether the route meets a roadblock.

## After the reveal

`resolve()` makes every secret that decides the outcome publicly decryptable: gold, roadblocks, target, route, whether the route
was legal and whether the target's safe was open. That is what lets anyone check the result. Safe codes are not
revealed; they are not needed to check the outcome. One side effect: on a safe's seventh try two alarm slots are added, live
roadblocks if it stayed shut and the value 254 if it was open. The reveal makes every roadblock public, so it also
shows which of those safes had been opened, the chosen target or not. Codes are never revealed. The haul is not revealed either: it does not decide the outcome,
and it is what makes a balance private. Everyone can see that a round paid out (it was a getaway), nobody but the
player can see how many bars, so nobody can total up another player's gold.

## What isn't finished

- **Patrol sightings are reported by the game client.** A modified client can skip them and face fewer roadblocks.
  The contract rate-limits them (15 s cooldown, 5 per round). Everything else is enforced onchain.
- **The player's walking position is not onchain.** Only the scan cell is, encrypted. A player can scan from any cell
  by sending the transaction directly; the game client only lets you scan where you stand.
- **Solo rounds have no stake.** A player can walk away from a bad round and start again. The reveal still happens
  for every committed plan.
- **Rounds expire after 30 minutes.** A committed round that nobody resolves can be replaced after that. A round
  resolved but never finalized keeps its payout (it was minted at `resolve`); once the player starts the next round,
  that round's outcome handles are gone from storage and only its events remain.
- **Burner wallets** live in the browser's localStorage. They hold only test ETH.

## Threat model in one table

| Attacker | Wants | Stopped by |
| --- | --- | --- |
| Another player or chain watcher | the gold, the roadblocks, your answers | ACL: no `allow` for anyone but the player |
| The deployer | to rig or read the round | no owner, no admin, randomness from the FHEVM, not from the deployer |
| The player | to see the gold early | answers are coarse (near/far, yes/no) and each one costs a roadblock |
| The player | to submit a fake win | `finalize` only accepts KMS-signed cleartexts, once per round |
| The player | to sneak through with an illegal route | an illegal route counts as caught |
| Anyone | to replay an old result | phase guard: `finalize` runs only in the Resolved phase |
