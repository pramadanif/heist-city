# Verification: where chance comes from, and how to recompute any heist yourself

## Where chance comes from

Every secret the game draws comes from the FHEVM random generator, inside the contract, encrypted from the moment it
exists:

| What | Code | Range |
| --- | --- | --- |
| The gold | `FHE.randEuint8(TARGETS)` in `startSolo` | 0..7, one of 8 targets |
| Each roadblock | `FHE.randEuint8(64)` in `startSolo`, `_reinforce` and the safe alarm | any of the 64 cells |
| Each safe digit | `FHE.add(FHE.randEuint8(8), 1)` in `trySafe`, on the first try | 1..8 |
| The haul of a round | `FHE.add(FHE.randEuint64(64), 16)` in `_pay`, at `resolve` | 16..79 gold bars |

Every upper bound is a power of two, so the draw has no modulo bias. Nobody chooses these values and nobody can read
them: there is no owner, no admin function in the game, and the ACL gives the deployer no decryption right
(`contracts/test/HeistCity.ts`, "keeps the gold secret from the player, other players and the deployer").

Roadblocks may land on any cell, including a target's cell or a cell that already has one. The game does not
re-roll, because a re-roll would need a decision on a secret.

## What the player cannot do

- **Read a secret early.** Answers are coarse (near/far within 3 blocks, yes/no) and each costs a roadblock.
- **Fake a win.** `finalize()` accepts only cleartexts signed by the Zama KMS (`FHE.checkSignatures`), once per
  round; a forged result reverts ("finalize rejects a forged result").
- **Cheat the route.** Legality is checked on ciphertext in `commitPlan`. A jump, padding in the middle, a first cell
  not touching the target or a route that does not end at an exit counts as caught (7 tests, one per case).
- **Win without the safe.** Only a target whose safe the player opened can hold the payout
  ("the right target with its safe still shut gets nothing").
- **Stall a lost round.** `resolve()` and `finalize()` can be called by anyone.

## Recompute a finished heist

When a round is resolved, the gold, every roadblock, the target, the route, whether the route was legal and whether
the safe was open all become publicly decryptable. You can recompute the result without trusting the game, the
browser or the contract:

```bash
cd contracts && npm install
npx hardhat --network sepolia heist:verify --player 0xB4d186af4d691DE665a36BDA1104067e069a15F8
```

```
HeistCity 0xad08386aD3518472Effeb8757805CF43c384F1dB, round 2 of 0xB4d186af4d691DE665a36BDA1104067e069a15F8
  gold at target 5; plan: target 0 (safe shut), route 32
  roadblocks 34, 26, 55, 28, 52
  recomputed: valid=true caught=false caughtAt=255 success=false
  finalize() recorded: success=false caught=false caughtAt=255 gold=5
  ✓ the recorded result matches the rules
```

The task (`contracts/tasks/HeistCity.ts`) decrypts the revealed handles through the public KMS decryption, applies
the rules in plain TypeScript and compares them with `finalOutcome`. The game's result screen does the same in the
browser: press **Verify this round** on the result screen.
