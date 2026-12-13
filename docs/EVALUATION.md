# Evaluation: the Season 5 brief, answered

Every requirement of the submission and every judging criterion, with where it lives in the code, the test that pins
it, a Sepolia transaction that shows it happening, and whether it is fully met or met with a limit. Test names are in
`contracts/test/HeistCity.ts` unless noted; the transactions are one real heist on the current deployment
(HeistCity [`0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5`](https://sepolia.etherscan.io/address/0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5#code), HeistGold [`0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB`](https://sepolia.etherscan.io/address/0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB#code), both verified on Etherscan).

## The submission's requirements

| Requirement | Where | Pinned by | Shown by | Status |
| --- | --- | --- | --- | --- |
| Confidential state that matters to the game | `HeistCity.sol`: gold, roadblocks, safe codes, plan, answers | "keeps the gold secret from the player, other players and the deployer", "keeps the code secret", "keeps the plan secret until it is resolved, then lets anyone check it" | [`startSolo`](https://sepolia.etherscan.io/tx/0x8303a74c9fa960b5d7e3b3935f37288389d12c2e3da6e1a0315b7295e3ae1a7e), [`commitPlan`](https://sepolia.etherscan.io/tx/0x8d60ef83e00eeba6c0df20cac3726ec0ddac6047ebacdaf5818bd46076274ab5) | met |
| ERC-7984 confidential tokens, where they apply | `HeistGold.sol`; `HeistCity._pay` mints the haul | "a getaway pays a secret haul of 16 to 79 bars, for the player's eyes only", "bars add up over rounds and can be sent confidentially" | [`resolve`](https://sepolia.etherscan.io/tx/0xf06e5d1babc46eeefeb2f76b6433fc86108d6adbb94dcb6a453394ee36284f6b) (its `ConfidentialTransfer` mint) | met |
| Onchain randomness | `FHE.randEuint8` / `FHE.randEuint64`, power-of-two bounds | "draws different gold over many rounds", "draws each digit from 1 to 8" | [`startSolo`](https://sepolia.etherscan.io/tx/0x8303a74c9fa960b5d7e3b3935f37288389d12c2e3da6e1a0315b7295e3ae1a7e) | met |
| A full round, end to end on Sepolia | `frontend/src/web3/realClient.ts`, `contracts/test/HeistCitySepolia.ts` | the Sepolia test "plays a round from start to a verified result" | the twelve transactions below: a clean getaway, re-checked by `heist:verify` | met |
| Players can verify a round | `resolve` makes every secret that decides the outcome public; `finalize` checks the KMS signatures; `heist:verify`; Verify on the result screen | "finalize rejects a forged result", "finalize cannot be replayed" | [`finalize`](https://sepolia.etherscan.io/tx/0x3aecd68d7a054c80cf3f5cfb6a9a33ef0f7ce4f6b96b1f4524bcfc484209e1b5); `heist:verify` output in [VERIFICATION.md](VERIFICATION.md) | met |
| Smart contract and frontend code | `contracts/`, `frontend/` | CI: lint, 71 contract tests, coverage, 48 frontend tests, build | the CI badge on the README | met |
| Clear, well-structured documentation | README, this file, [PRIVACY_MODEL.md](PRIVACY_MODEL.md), [VERIFICATION.md](VERIFICATION.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TESTING.md](TESTING.md) | | | met |
| The disclaimer, in the app and the README | title screen footer (`frontend/src/ui/Overlays.tsx`), first line of the README | | | met |
| A name without "Zama" | Heist City | | | met |
| Working demo website | [heist-city-six.vercel.app](https://heist-city-six.vercel.app) (Vercel, `frontend/vercel.json` with COOP/COEP) | `frontend/e2e/connect.mjs` (fresh browser to a sealed city) | | met |
| Video pitch and X post | [3-minute pitch](https://youtu.be/rqEBUrG4Pmg), filmed at 60 fps from one real round on Sepolia; [X post](https://x.com/albatrozoncode/status/2132162291110138247) tagging @zama with #ZamaDeveloperProgram | | | met |

## The judging criteria

| Criterion | What answers it | Where | Pinned by | Shown by | Status |
| --- | --- | --- | --- | --- | --- |
| **Gameplay & UX** | 3D Paris at night on foot or by car; a scanner, three informants, a Mastermind safe, a planned getaway and a chase. Play onchain is the main button: nothing to install (a burner wallet fuelled by `/api/topup`). The clock stops while Zama computes; scans, tips and guesses run side by side. A guided Tutorial and an animated How to play (title menu, or H in the city) teach every rule, including the safe. | `frontend/src/` | 48 frontend tests; `e2e/connect.mjs`: in the city 0.3 s after the click, sealed at 21 s | | met, with a limit: a reload mid-round starts a new round |
| **Confidentiality design** | Five layers of secrets; answers `FHE.allow`ed to the player alone; nothing reverts on a secret; the haul is never revealed. | `scan`, `askInformant`, `trySafe`, `commitPlan`, `resolve`, `_pay` | "hides the answer from everyone else", "keeps the haul out of the public replay", "a won heist and a lost heist cost exactly the same gas to resolve" | [`scan`](https://sepolia.etherscan.io/tx/0xa0d4b953e46d724b04b8d65e22450abb4c1c912a4bc58e22bfb567c23de323d2), [`askInformant`](https://sepolia.etherscan.io/tx/0x8cc11adcfc49cff33ec9759fb55b57e96bf7d9aab5c12a77f7eb7032574c8f62), [`trySafe`](https://sepolia.etherscan.io/tx/0x1ae808b0326120d27aba75ed6d110cb30f5f74e203327a50516209fe8b44b46e) | met, with a limit: which informant and which safe are public, by design ([PRIVACY_MODEL.md](PRIVACY_MODEL.md)) |
| How confidentiality shapes the game | Every action is a public transaction, so the police seal one more encrypted roadblock: they see that you acted, never what you learned. Without FHE the police would read every answer. | `_reinforce`; the casebook's "What the police see" | "makes the police add a roadblock", "never grows past sixteen roadblocks" | [`scan`](https://sepolia.etherscan.io/tx/0xa0d4b953e46d724b04b8d65e22450abb4c1c912a4bc58e22bfb567c23de323d2) (its `Reinforced` event) | met |
| **Fairness** | No owner, no admin; randomness from the FHEVM; a KMS-signed reveal; anyone can resolve and finalize; an illegal route counts as caught. | `startSolo`, `commitPlan`, `resolve`, `finalize` | "counts a jump between cells as caught", "the right target with its safe still shut gets nothing" | [`resolve`](https://sepolia.etherscan.io/tx/0xf06e5d1babc46eeefeb2f76b6433fc86108d6adbb94dcb6a453394ee36284f6b), [`finalize`](https://sepolia.etherscan.io/tx/0x3aecd68d7a054c80cf3f5cfb6a9a33ef0f7ce4f6b96b1f4524bcfc484209e1b5) | met, with a limit: patrol sightings are reported by the client |
| **Functionality** | Live on Sepolia; the browser client survives lagging RPCs, a busy relayer and half-finished rounds. | `realClient.ts`, `rpc.ts` | the Sepolia test; `e2e/connect.mjs` | the seven transactions below | met, with a limit: no keeper yet |
| **Demo quality** | A 3-minute pitch filmed frame by frame at 60 fps from one real round on Sepolia, waits cut and never sped up, voiced by the author | `video/` | | [youtu.be/rqEBUrG4Pmg](https://youtu.be/rqEBUrG4Pmg) | met |
| **Code quality** | 71 contract tests covering 100% of lines and branches of both contracts (CI fails below that), HCU printed per transaction, CI on every push, every rule commented in the contracts, custom errors mapped to plain messages in the game | `contracts/`, `.github/workflows/ci.yml` | `npm test`, `npm run coverage`, `npm run lint` | | met |

## One real heist, transaction by transaction

Contracts: HeistCity [`0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5`](https://sepolia.etherscan.io/address/0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5), HeistGold
[`0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB`](https://sepolia.etherscan.io/address/0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB).

| Step | Transaction | Gas |
| --- | --- | ---: |
| `startSolo` | [0x8303…1a7e](https://sepolia.etherscan.io/tx/0x8303a74c9fa960b5d7e3b3935f37288389d12c2e3da6e1a0315b7295e3ae1a7e) | 2,308,034 |
| `scan` D3 → near | [0xa0d4…23d2](https://sepolia.etherscan.io/tx/0xa0d4b953e46d724b04b8d65e22450abb4c1c912a4bc58e22bfb567c23de323d2) | 1,174,734 |
| `scan` E3 → far | [0x62eb…31ed](https://sepolia.etherscan.io/tx/0x62eb2cf652598d93db87cc87edb7d6c3c7c248d8fb7874b3e56a2b9adadd31ed) | 1,076,802 |
| `scan` E2 → near | [0x5f86…28eb](https://sepolia.etherscan.io/tx/0x5f868ab4bb45a31aae5df1495d098b4735d2d77a3ab6aad7c38ecc0ddadc28eb) | 1,076,814 |
| `askInformant` Pip: North Station clear | [0x8cc1…8f62](https://sepolia.etherscan.io/tx/0x8cc11adcfc49cff33ec9759fb55b57e96bf7d9aab5c12a77f7eb7032574c8f62) | 1,410,737 |
| `trySafe` 1 1 2 | [0x1ae8…b46e](https://sepolia.etherscan.io/tx/0x1ae808b0326120d27aba75ed6d110cb30f5f74e203327a50516209fe8b44b46e) | 5,236,210 |
| `trySafe` 3 4 5 | [0x4e23…d4a1](https://sepolia.etherscan.io/tx/0x4e23f5aed7811bb57ebb3bda63e258373ed7d675fbeb8fce0545176ec7abd4a1) | 4,092,968 |
| `trySafe` 4 6 7 | [0xcd07…73c6](https://sepolia.etherscan.io/tx/0xcd07bbf476cdfca42a16f32b5b30c84f9adcae0abf3673b9153cca2aeee873c6) | 4,092,968 |
| `trySafe` 3 8 7: open | [0x94bc…fef8](https://sepolia.etherscan.io/tx/0x94bc9a4eeb60f8e2305978febb8e663d9b8e2cc786e35ce30345cfa47d17fef8) | 4,092,956 |
| `commitPlan` | [0x8d60…4ab5](https://sepolia.etherscan.io/tx/0x8d60ef83e00eeba6c0df20cac3726ec0ddac6047ebacdaf5818bd46076274ab5) | 6,281,814 |
| `resolve`, with the HeistGold mint | [0xf06e…4f6b](https://sepolia.etherscan.io/tx/0xf06e5d1babc46eeefeb2f76b6433fc86108d6adbb94dcb6a453394ee36284f6b) | 6,812,789 |
| `finalize` | [0x3aec…e1b5](https://sepolia.etherscan.io/tx/0x3aecd68d7a054c80cf3f5cfb6a9a33ef0f7ce4f6b96b1f4524bcfc484209e1b5) | 494,821 |
| **total** | 12 transactions, about 0.0019 ETH at 0.05 gwei | **38,151,647** |

## What isn't finished

Listed in [docs/PRIVACY_MODEL.md](PRIVACY_MODEL.md): patrol sightings are reported by the client, which informant
you asked and which safe you are trying are public, and solo rounds have no stake.
