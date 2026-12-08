# Evaluation: the Season 5 brief, answered

Every requirement of the submission and every judging criterion, with where it lives in the code, the test that pins
it, a Sepolia transaction that shows it happening, and whether it is fully met or met with a limit. Test names are in
`contracts/test/HeistCity.ts` unless noted; the transactions are one real heist on the current deployment
(HeistCity `0xad08386aD3518472Effeb8757805CF43c384F1dB`, HeistGold `0x4a2711e0aAa080BE14909Ee632B1f13f351f542A`).

## The submission's requirements

| Requirement | Where | Pinned by | Shown by | Status |
| --- | --- | --- | --- | --- |
| Confidential state that matters to the game | `HeistCity.sol`: gold, roadblocks, safe codes, plan, answers | "keeps the gold secret from the player, other players and the deployer", "keeps the code secret", "keeps the plan secret until it is resolved, then lets anyone check it" | [`startSolo`](https://sepolia.etherscan.io/tx/0x0364dd8cb5667d35d2c006b8d4a705e54fb90dbfa3878d860b369a28fc32de17), [`commitPlan`](https://sepolia.etherscan.io/tx/0x90bc7855727c2c07ef957892e62e209822d07b570ae7b17a7303afbf5bfbeb74) | met |
| ERC-7984 confidential tokens, where they apply | `HeistGold.sol`; `HeistCity._pay` mints the haul | "a getaway pays a secret haul of 16 to 79 bars, for the player's eyes only", "bars add up over rounds and can be sent confidentially" | [`resolve`](https://sepolia.etherscan.io/tx/0xb311090df9fb102aff210102d0fde47b0f0718dce6ff51822cf7a91b9c619106) (its `ConfidentialTransfer` mint) | met |
| Onchain randomness | `FHE.randEuint8` / `FHE.randEuint64`, power-of-two bounds | "draws different gold over many rounds", "draws each digit from 1 to 8" | [`startSolo`](https://sepolia.etherscan.io/tx/0x0364dd8cb5667d35d2c006b8d4a705e54fb90dbfa3878d860b369a28fc32de17) | met |
| A full round, end to end on Sepolia | `frontend/src/web3/realClient.ts`, `contracts/test/HeistCitySepolia.ts` | the Sepolia test "plays a round from start to a verified result" | the seven transactions below | met |
| Players can verify a round | `resolve` makes every secret public; `finalize` checks the KMS signatures; `heist:verify`; Verify on the result screen | "finalize rejects a forged result", "finalize cannot be replayed" | [`finalize`](https://sepolia.etherscan.io/tx/0x9cdaa32778ed07675973f5a69192b11ed22691038ed59dbbbdb03fdc53df2f45); `heist:verify` output in [VERIFICATION.md](VERIFICATION.md) | met |
| Smart contract and frontend code | `contracts/`, `frontend/` | CI: lint, 67 contract tests, coverage, 40 frontend tests, build | the CI badge on the README | met |
| Clear, well-structured documentation | README, this file, [PRIVACY_MODEL.md](PRIVACY_MODEL.md), [VERIFICATION.md](VERIFICATION.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TESTING.md](TESTING.md) | | | met |
| The disclaimer, in the app and the README | title screen footer (`frontend/src/ui/Overlays.tsx`), first line of the README | | | met |
| A name without "Zama" | Heist City | | | met |
| Working demo website | Vercel, `frontend/vercel.json` with COOP/COEP | `frontend/e2e/connect.mjs` (fresh browser to a sealed city) | | met once deployed |
| Video pitch and X post | | | | on submit day |

## The judging criteria

| Criterion | What answers it | Where | Pinned by | Shown by | Status |
| --- | --- | --- | --- | --- | --- |
| **Gameplay & UX** | 3D Paris at night on foot or by car; a scanner, three informants, a Mastermind safe, a planned getaway and a chase. Play onchain is the main button: no wallet, no faucet (a burner fuelled by `/api/topup`). The clock stops while Zama computes; scans, tips and guesses run side by side. | `frontend/src/` | 40 frontend tests; `e2e/connect.mjs`: in the city 0.3 s after the click, sealed at 21 s | | met, with a limit: a reload mid-round starts a new round |
| **Confidentiality design** | Five layers of secrets; answers `FHE.allow`ed to the player alone; nothing reverts on a secret; the haul is never revealed. | `scan`, `askInformant`, `trySafe`, `commitPlan`, `resolve`, `_pay` | "hides the answer from everyone else", "keeps the haul out of the public replay", "a won heist and a lost heist cost exactly the same gas to resolve" | [`scan`](https://sepolia.etherscan.io/tx/0xbcff0efe8c16ede0c2cbe9f8a494fb50bfd51aaa9b8f5b1ca2ba25a6918d2c9d), [`askInformant`](https://sepolia.etherscan.io/tx/0x34155a2d9f31e488f5a1bd13a00ca1f14a8b328e3bdb27e23c1e9dd96eeac56b), [`trySafe`](https://sepolia.etherscan.io/tx/0x4287d52bf1067a4195c19e054e655235b32a699f67c322e472ccfc18bc6b83ae) | met, with a limit: which informant and which safe are public, by design ([PRIVACY_MODEL.md](PRIVACY_MODEL.md)) |
| How confidentiality shapes the game | Every action is a public transaction, so the police seal one more encrypted roadblock: they see that you acted, never what you learned. Without FHE the police would read every answer. | `_reinforce`; the casebook's "What the police see" | "makes the police add a roadblock", "never grows past sixteen roadblocks" | [`scan`](https://sepolia.etherscan.io/tx/0xbcff0efe8c16ede0c2cbe9f8a494fb50bfd51aaa9b8f5b1ca2ba25a6918d2c9d) (its `Reinforced` event) | met |
| **Fairness** | No owner, no admin; randomness from the FHEVM; a KMS-signed reveal; anyone can resolve and finalize; an illegal route counts as caught. | `startSolo`, `commitPlan`, `resolve`, `finalize` | "counts a jump between cells as caught", "the right target with its safe still shut gets nothing" | [`resolve`](https://sepolia.etherscan.io/tx/0xb311090df9fb102aff210102d0fde47b0f0718dce6ff51822cf7a91b9c619106), [`finalize`](https://sepolia.etherscan.io/tx/0x9cdaa32778ed07675973f5a69192b11ed22691038ed59dbbbdb03fdc53df2f45) | met, with a limit: patrol sightings are reported by the client |
| **Functionality** | Live on Sepolia; the browser client survives lagging RPCs, a busy relayer and half-finished rounds. | `realClient.ts`, `rpc.ts` | the Sepolia test; `e2e/connect.mjs` | the seven transactions below | met, with a limit: no keeper yet |
| **Demo quality** | A 3-minute pitch filmed from the real game on Sepolia, waits cut, real voice | `video/` | | | on submit day |
| **Code quality** | 67 contract tests at 100% line coverage of both contracts, HCU printed per transaction, CI on every push, every rule commented in the contracts, custom errors mapped to plain messages in the game | `contracts/`, `.github/workflows/ci.yml` | `npm test`, `npm run coverage`, `npm run lint` | | met |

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

Listed in [docs/PRIVACY_MODEL.md](PRIVACY_MODEL.md): patrol sightings are reported by the client, which informant
you asked and which safe you are trying are public, and solo rounds have no stake.
