# Heist City contracts

`HeistCity.sol` runs a solo heist on Zama FHEVM. Four things stay encrypted onchain:

| Secret                                                                          | Who can read it during the round |
| ------------------------------------------------------------------------------- | -------------------------------- |
| Which of the 8 targets holds the gold                                           | nobody                           |
| The police roadblocks (3 at start, one more for every visible action, up to 16) | nobody                           |
| Each target's 3-digit safe code                                                 | nobody                           |
| The player's plan: target and an 8-cell route, padded so its length is hidden   | nobody                           |

The player only gets answers decrypted for them alone: scans (is the gold within 3 blocks?), informant tips (east side?
any roadblock in the north half? a roadblock by this exit?) and safe feedback (right place / wrong place, like
Mastermind). Every action is a public transaction, so the police react to it with one more encrypted roadblock: they see
that you acted, never what you learned.

When the plan is in, `resolve` computes the outcome on ciphertext (an invalid route counts as caught) and makes every
secret of the round publicly decryptable. `finalize` checks the KMS signatures with `FHE.checkSignatures` and records
the result; both are permissionless and phase-guarded so a result cannot be replayed.

A getaway pays a secret haul of 16 to 79 gold bars in `HeistGold.sol`, an ERC-7984 confidential token (OpenZeppelin
Confidential Contracts 0.5.3). `resolve` always mints `FHE.select(success, haul, 0)`, so a win and a loss look the same
in the token, and the haul is never revealed: only the player can read their balance. HeistCity is the only minter
(`HeistGold.bind`, once, at deployment).

The rules mirror `frontend/src/game/` so the browser can check a finished round on its own.

## Commands

```bash
npm install
npm run compile
npm test                                     # 69 tests on the FHEVM mock, prints HCU per transaction
SOLIDITY_COVERAGE=true npx hardhat coverage

npx hardhat vars set PRIVATE_KEY             # or MNEMONIC; stored by Hardhat outside the repo
npx hardhat vars set SEPOLIA_RPC_URL           # optional: defaults to a public Sepolia RPC
npx hardhat deploy --network sepolia
npx hardhat --network sepolia heist:state --player 0x...
npx hardhat --network sepolia heist:verify --player 0x...   # recompute a finished round from its revealed secrets
npx hardhat --network sepolia heist:export                  # copy addresses and ABIs into the frontend
npx hardhat --network sepolia heist:etherscan --name HeistCity   # verify with the compiler input recorded at deploy
```

## Budget

Worst case seen in tests (16 roadblocks, every safe tried), against the limits of 20M HCU per transaction and 5M depth:

| Transaction                       |         HCU | Depth |
| --------------------------------- | ----------: | ----: |
| startSolo                         |       0.93M | 0.50M |
| scan                              |       0.83M | 0.32M |
| askInformant                      | up to 2.24M | 0.30M |
| trySafe                           |      10.03M | 1.40M |
| commitPlan                        |      11.16M | 0.99M |
| resolve (with the HeistGold mint) |      11.22M | 1.26M |

## Known leaks, on purpose

- Which safe you are trying is public (you are standing at its door); the code and how close you are stay secret.
- Patrol sightings are reported by the game client, so a modified client can skip them. Rate limited to 5 per round.

Built from [zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template) (BSD-3-Clause-Clear).
