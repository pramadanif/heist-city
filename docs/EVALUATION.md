# Evaluation: the Season 5 brief, answered

Every requirement of the submission and every judging criterion, with where it lives in the code, the test that pins
it, a Sepolia transaction that shows it happening, and whether it is fully met or met with a limit. Test names are in
`contracts/test/HeistCity.ts` unless noted; the transactions are one real heist on the current deployment
(HeistCity [`0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5`](https://sepolia.etherscan.io/address/0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5#code), HeistGold [`0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB`](https://sepolia.etherscan.io/address/0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB#code), both verified on Etherscan).

## The submission's requirements

| Requirement | Where | Pinned by | Shown by | Status |
| --- | --- | --- | --- | --- |
| Confidential state that matters to the game | `HeistCity.sol`: gold, roadblocks, safe codes, plan, answers | "keeps the gold secret from the player, other players and the deployer", "keeps the code secret", "keeps the plan secret until it is resolved, then lets anyone check it" | [`startSolo`](https://sepolia.etherscan.io/tx/0x53bbc72a347b23e5907c7a9e92a187b5067e54f50f0c287b0644c0de68305e70), [`commitPlan`](https://sepolia.etherscan.io/tx/0xc703b80d8e3bdc8eb5620f897977012e98afabecb64ede98f89eba4ed6c1b6ef) | met |
| ERC-7984 confidential tokens, where they apply | `HeistGold.sol`; `HeistCity._pay` mints the haul | "a getaway pays a secret haul of 16 to 79 bars, for the player's eyes only", "bars add up over rounds and can be sent confidentially" | [`resolve`](https://sepolia.etherscan.io/tx/0xb0262a35f37662ec1ff5bb648579743e82b5af08d4c99b7b612e59175135fd12) (its `ConfidentialTransfer` mint) | met |
| Onchain randomness | `FHE.randEuint8` / `FHE.randEuint64`, power-of-two bounds | "draws different gold over many rounds", "draws each digit from 1 to 8" | [`startSolo`](https://sepolia.etherscan.io/tx/0x53bbc72a347b23e5907c7a9e92a187b5067e54f50f0c287b0644c0de68305e70) | met |
| A full round, end to end on Sepolia | `frontend/src/web3/realClient.ts`, `contracts/test/HeistCitySepolia.ts` | the Sepolia test "plays a round from start to a verified result" | the seven transactions below | met |
| Players can verify a round | `resolve` makes every secret public; `finalize` checks the KMS signatures; `heist:verify`; Verify on the result screen | "finalize rejects a forged result", "finalize cannot be replayed" | [`finalize`](https://sepolia.etherscan.io/tx/0x67e6fdd1f457d847cf8d6c255e293fba10c670dc94d85a6e0cf4bf03219e56ff); `heist:verify` output in [VERIFICATION.md](VERIFICATION.md) | met |
| Smart contract and frontend code | `contracts/`, `frontend/` | CI: lint, 69 contract tests, coverage, 41 frontend tests, build | the CI badge on the README | met |
| Clear, well-structured documentation | README, this file, [PRIVACY_MODEL.md](PRIVACY_MODEL.md), [VERIFICATION.md](VERIFICATION.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TESTING.md](TESTING.md) | | | met |
| The disclaimer, in the app and the README | title screen footer (`frontend/src/ui/Overlays.tsx`), first line of the README | | | met |
| A name without "Zama" | Heist City | | | met |
| Working demo website | Vercel, `frontend/vercel.json` with COOP/COEP | `frontend/e2e/connect.mjs` (fresh browser to a sealed city) | | met once deployed |
| Video pitch and X post | | | | on submit day |

## The judging criteria

| Criterion | What answers it | Where | Pinned by | Shown by | Status |
| --- | --- | --- | --- | --- | --- |
| **Gameplay & UX** | 3D Paris at night on foot or by car; a scanner, three informants, a Mastermind safe, a planned getaway and a chase. Play onchain is the main button: no wallet, no faucet (a burner fuelled by `/api/topup`). The clock stops while Zama computes; scans, tips and guesses run side by side. A guided Tutorial and an animated How to play (title menu, or H in the city) teach every rule, including the safe. | `frontend/src/` | 41 frontend tests; `e2e/connect.mjs`: in the city 0.3 s after the click, sealed at 21 s | | met, with a limit: a reload mid-round starts a new round |
| **Confidentiality design** | Five layers of secrets; answers `FHE.allow`ed to the player alone; nothing reverts on a secret; the haul is never revealed. | `scan`, `askInformant`, `trySafe`, `commitPlan`, `resolve`, `_pay` | "hides the answer from everyone else", "keeps the haul out of the public replay", "a won heist and a lost heist cost exactly the same gas to resolve" | [`scan`](https://sepolia.etherscan.io/tx/0x9bcd6e13b50439d30e35cb46f23db4f6434d9f5724fd21cf642589249bb5db95), [`askInformant`](https://sepolia.etherscan.io/tx/0x1cc4dee3e84bebfbd60bce40e8fb60bf6051ab450943dd12436c0a18d2df2679), [`trySafe`](https://sepolia.etherscan.io/tx/0x0054f742933e58713851c20535cfde15e616f56f8932a6c95f9cd920bcb55da5) | met, with a limit: which informant and which safe are public, by design ([PRIVACY_MODEL.md](PRIVACY_MODEL.md)) |
| How confidentiality shapes the game | Every action is a public transaction, so the police seal one more encrypted roadblock: they see that you acted, never what you learned. Without FHE the police would read every answer. | `_reinforce`; the casebook's "What the police see" | "makes the police add a roadblock", "never grows past sixteen roadblocks" | [`scan`](https://sepolia.etherscan.io/tx/0x9bcd6e13b50439d30e35cb46f23db4f6434d9f5724fd21cf642589249bb5db95) (its `Reinforced` event) | met |
| **Fairness** | No owner, no admin; randomness from the FHEVM; a KMS-signed reveal; anyone can resolve and finalize; an illegal route counts as caught. | `startSolo`, `commitPlan`, `resolve`, `finalize` | "counts a jump between cells as caught", "the right target with its safe still shut gets nothing" | [`resolve`](https://sepolia.etherscan.io/tx/0xb0262a35f37662ec1ff5bb648579743e82b5af08d4c99b7b612e59175135fd12), [`finalize`](https://sepolia.etherscan.io/tx/0x67e6fdd1f457d847cf8d6c255e293fba10c670dc94d85a6e0cf4bf03219e56ff) | met, with a limit: patrol sightings are reported by the client |
| **Functionality** | Live on Sepolia; the browser client survives lagging RPCs, a busy relayer and half-finished rounds. | `realClient.ts`, `rpc.ts` | the Sepolia test; `e2e/connect.mjs` | the seven transactions below | met, with a limit: no keeper yet |
| **Demo quality** | A 3-minute pitch filmed from the real game on Sepolia, waits cut, real voice | `video/` | | | on submit day |
| **Code quality** | 69 contract tests at 100% line coverage of both contracts, HCU printed per transaction, CI on every push, every rule commented in the contracts, custom errors mapped to plain messages in the game | `contracts/`, `.github/workflows/ci.yml` | `npm test`, `npm run coverage`, `npm run lint` | | met |

## One real heist, transaction by transaction

Contracts: HeistCity [`0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5`](https://sepolia.etherscan.io/address/0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5), HeistGold
[`0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB`](https://sepolia.etherscan.io/address/0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB).

| Step | Transaction | Gas |
| --- | --- | ---: |
| `startSolo` | [0x53bb…5e70](https://sepolia.etherscan.io/tx/0x53bbc72a347b23e5907c7a9e92a187b5067e54f50f0c287b0644c0de68305e70) | 2,308,034 |
| `scan` | [0x9bcd…db95](https://sepolia.etherscan.io/tx/0x9bcd6e13b50439d30e35cb46f23db4f6434d9f5724fd21cf642589249bb5db95) | 1,174,730 |
| `askInformant` | [0x1cc4…2679](https://sepolia.etherscan.io/tx/0x1cc4dee3e84bebfbd60bce40e8fb60bf6051ab450943dd12436c0a18d2df2679) | 809,165 |
| `trySafe` | [0x0054…5da5](https://sepolia.etherscan.io/tx/0x0054f742933e58713851c20535cfde15e616f56f8932a6c95f9cd920bcb55da5) | 5,236,202 |
| `commitPlan` | [0xc703…b6ef](https://sepolia.etherscan.io/tx/0xc703b80d8e3bdc8eb5620f897977012e98afabecb64ede98f89eba4ed6c1b6ef) | 6,281,834 |
| `resolve` (also mints the HeistGold payout) | [0xb026…fd12](https://sepolia.etherscan.io/tx/0xb0262a35f37662ec1ff5bb648579743e82b5af08d4c99b7b612e59175135fd12) | 6,099,450 |
| `finalize` | [0x67e6…56ff](https://sepolia.etherscan.io/tx/0x67e6fdd1f457d847cf8d6c255e293fba10c670dc94d85a6e0cf4bf03219e56ff) | 489,271 |

## What isn't finished

Listed in [docs/PRIVACY_MODEL.md](PRIVACY_MODEL.md): patrol sightings are reported by the client, which informant
you asked and which safe you are trying are public, and solo rounds have no stake.
