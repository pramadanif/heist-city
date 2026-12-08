# Judges' guide: each criterion, where it lives, how it is checked

Each Season 5 criterion, the feature that answers it, where it lives and how it is checked. Test names refer to
`contracts/test/HeistCity.ts` unless noted.

| Criterion | What answers it | Code | Checked by |
| --- | --- | --- | --- |
| **Confidentiality design** | Gold, roadblocks, safe codes and the plan are `euint8` onchain; answers are `FHE.allow`ed to the player alone. Without FHE the police could read every answer and the hunt is over. | `HeistCity.sol`: `startSolo`, `scan`, `askInformant`, `trySafe`, `commitPlan` | "keeps the gold secret from the player, other players and the deployer", "hides the answer from everyone else", "keeps the code secret", "keeps the plan secret until it is resolved" |
| How confidentiality shapes play | Every action is public, so the police add an encrypted roadblock each time: they see *that* you acted, never *what you learned*. The casebook shows "What the police see". | `_reinforce`, `frontend/src/ui/Casebook.tsx` | "makes the police add a roadblock", "never grows past sixteen roadblocks" |
| **Fairness** | FHEVM randomness with power-of-two bounds, no owner, KMS-signed reveal, anyone can resolve and finalize. | `startSolo`, `resolve`, `finalize` | "draws different gold over many rounds", "finalize rejects a forged result", "finalize cannot be replayed", [docs/CHECK_A_ROUND.md](CHECK_A_ROUND.md) |
| Players can verify | Every secret of the round becomes publicly decryptable at `resolve`; the browser and `heist:verify` recompute the result. | `resolve`, `contracts/tasks/HeistCity.ts`, result screen in `frontend/src/ui/Overlays.tsx` | `heist:verify` on Sepolia: "✓ the recorded result matches the rules" |
| **ERC-7984 confidential token** | A getaway pays a secret haul in HeistGold; the mint always happens (`FHE.select(success, haul, 0)`), the haul is never revealed, balances and transfers are confidential. | `HeistGold.sol`, `HeistCity._pay` | "a getaway pays a secret haul of 16 to 79 bars, for the player's eyes only", "keeps the haul out of the public replay", "a lost heist mints nothing, through the same transaction", "bars add up over rounds and can be sent confidentially" |
| **Functionality** | A full round runs end to end on Sepolia, from the browser (burner wallet) or from Hardhat. | `frontend/src/web3/realClient.ts`, `contracts/test/HeistCitySepolia.ts` | Sepolia test passing; transactions below |
| **Gameplay & UX** | 3D Paris, walking and driving, a scanner, informants, a Mastermind-style safe, a getaway chase. Onchain is the main button; no wallet or faucet needed; the clock stops while Zama computes; actions run side by side. | `frontend/src/` | 40 frontend tests (`npm test` in `frontend/`) |
| **Code quality** | 66 contract tests on the FHEVM mock, 100% line coverage of both contracts; HCU measured per transaction; ESLint and Prettier clean, solhint with no errors (style warnings only). | `contracts/` | `npm test`, `SOLIDITY_COVERAGE=true npx hardhat coverage`, `npm run lint` |

## One real heist, transaction by transaction

Contracts: HeistCity [`0xad08386aD3518472Effeb8757805CF43c384F1dB`](https://sepolia.etherscan.io/address/0xad08386aD3518472Effeb8757805CF43c384F1dB), HeistGold
[`0x4a2711e0aAa080BE14909Ee632B1f13f351f542A`](https://sepolia.etherscan.io/address/0x4a2711e0aAa080BE14909Ee632B1f13f351f542A).

| Step | Transaction | Gas |
| --- | --- | ---: |
| `startSolo` | [0x0364…de17](https://sepolia.etherscan.io/tx/0x0364dd8cb5667d35d2c006b8d4a705e54fb90dbfa3878d860b369a28fc32de17) | 1,400,069 |
| `scan` | [0xbcff…2c9d](https://sepolia.etherscan.io/tx/0xbcff0efe8c16ede0c2cbe9f8a494fb50bfd51aaa9b8f5b1ca2ba25a6918d2c9d) | 1,174,756 |
| `askInformant` | [0x3415…c56b](https://sepolia.etherscan.io/tx/0x34155a2d9f31e488f5a1bd13a00ca1f14a8b328e3bdb27e23c1e9dd96eeac56b) | 809,187 |
| `trySafe` | [0x4287…83ae](https://sepolia.etherscan.io/tx/0x4287d52bf1067a4195c19e054e655235b32a699f67c322e472ccfc18bc6b83ae) | 5,206,200 |
| `commitPlan` | [0x90bc…eb74](https://sepolia.etherscan.io/tx/0x90bc7855727c2c07ef957892e62e209822d07b570ae7b17a7303afbf5bfbeb74) | 6,085,606 |
| `resolve` (also mints the HeistGold payout) | [0xb311…9106](https://sepolia.etherscan.io/tx/0xb311090df9fb102aff210102d0fde47b0f0718dce6ff51822cf7a91b9c619106) | 5,936,924 |
| `finalize` | [0x9cda…2f45](https://sepolia.etherscan.io/tx/0x9cdaa32778ed07675973f5a69192b11ed22691038ed59dbbbdb03fdc53df2f45) | 489,226 |

## What isn't finished

Listed in [docs/WHAT_THE_POLICE_SEE.md](WHAT_THE_POLICE_SEE.md): patrol sightings are reported by the client, which informant
you asked and which safe you are trying are public, and solo rounds have no stake.
