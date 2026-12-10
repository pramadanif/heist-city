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
- **Cheat the route.** Legality is checked on ciphertext in `commitPlan`. A cell off the board, a jump, padding in the
  middle, a first cell not touching the target or a route that does not end at an exit counts as caught (8 tests, one
  per case).
- **Win without the safe.** Only a target whose safe the player opened can hold the payout
  ("the right target with its safe still shut gets nothing").
- **Stall a lost round.** `resolve()` and `finalize()` can be called by anyone.

## Recompute a finished heist

When a round is resolved, the gold, every roadblock, the target, the route, whether the route was legal and whether
the safe was open all become publicly decryptable. You can recompute the result without trusting the game, the
browser, the contract or the relayer: the task checks the KMS signatures on every value it decrypts against Zama's
KMSVerifier on Sepolia (the check `FHE.checkSignatures` runs in `finalize`), then applies the rules itself:

```bash
cd contracts && npm install
npx hardhat --network sepolia heist:verify --player 0xbdf3b0f23e0aa00bb998d7c3aa587b771e5535e3
```

```
HeistCity 0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5, round 1 of 0xbdf3b0f23e0aa00bb998d7c3aa587b771e5535e3
  gold at target 3; plan: target 3 (safe open), route 1 → 0
  roadblocks 38, 18, 33, 29, 31, 63, 36
  ✓ the KMS signed all 19 revealed values (KMSVerifier 0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A)
  recomputed: valid=true caught=false caughtAt=255 success=true
  finalize() recorded: success=true caught=false caughtAt=255 gold=3
  ✓ the recorded result matches the rules
```

That is a clean getaway, the round filmed for the pitch on 10 December 2026: three scans, a tip from Pip, the safe of
Old Clock Antiques opened in four guesses, out by the North Station past seven roadblocks; 54 HeistGold bars paid,
an amount only the player can read. Its burner wallet's key is gone, so this player never plays again and the
command keeps printing this round. (`heist:verify` prints a player's latest round: the contract keeps one round per
player.) Transactions: [startSolo](https://sepolia.etherscan.io/tx/0x8303a74c9fa960b5d7e3b3935f37288389d12c2e3da6e1a0315b7295e3ae1a7e),
[commitPlan](https://sepolia.etherscan.io/tx/0x8d60ef83e00eeba6c0df20cac3726ec0ddac6047ebacdaf5818bd46076274ab5),
[resolve](https://sepolia.etherscan.io/tx/0xf06e5d1babc46eeefeb2f76b6433fc86108d6adbb94dcb6a453394ee36284f6b),
[finalize](https://sepolia.etherscan.io/tx/0x3aecd68d7a054c80cf3f5cfb6a9a33ef0f7ce4f6b96b1f4524bcfc484209e1b5).

An earlier round was a deliberate cheat, checked the same way (its player has played since, so the command no longer
prints it): a route that dips under the map (cells 64 to 66 would be a ninth row, where no
roadblock can ever be). The contract counted it as an illegal route (`caughtAt` 254, `ILLEGAL_ROUTE`), and the
recomputation agrees. Transactions: [commitPlan](https://sepolia.etherscan.io/tx/0xd7d69c3132908855a25cebd1a01c341285120eb56c2bb23e0703346cfbf2864a),
[resolve](https://sepolia.etherscan.io/tx/0x74b1f7299a44bd639a9f19aa9ea9e82af536a8e3d6d2627ac0a5928e1844800f),
[finalize](https://sepolia.etherscan.io/tx/0xb91d7c0c2c4b1a068f37aa79873e888aaadbc2d728c17126331defba85af4a7f).
`caughtAt` is the route step of the first roadblock hit, 255 (`NOT_CAUGHT`) for a clean route, or 254
(`ILLEGAL_ROUTE`) for a route that broke the rules.

The task (`contracts/tasks/HeistCity.ts`) decrypts the revealed handles through the public KMS decryption, applies
the rules in plain TypeScript and compares them with `finalOutcome`. The game's result screen does the same in the
browser: press **Verify this round** on the result screen.
