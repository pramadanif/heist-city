# Judging criteria, mapped to the code

Each Season 5 criterion, the feature that answers it, where it lives and how it is checked. Test names refer to
`contracts/test/HeistCity.ts` unless noted.

| Criterion | What answers it | Code | Checked by |
| --- | --- | --- | --- |
| **Confidentiality design** | Gold, roadblocks, safe codes and the plan are `euint8` onchain; answers are `FHE.allow`ed to the player alone. Without FHE the police could read every answer and the hunt is over. | `HeistCity.sol`: `startSolo`, `scan`, `askInformant`, `trySafe`, `commitPlan` | "keeps the gold secret from the player, other players and the deployer", "hides the answer from everyone else", "keeps the code secret", "keeps the plan secret until it is resolved" |
| How confidentiality shapes play | Every action is public, so the police add an encrypted roadblock each time: they see *that* you acted, never *what you learned*. The casebook shows "What the police see". | `_reinforce`, `frontend/src/ui/Casebook.tsx` | "makes the police add a roadblock", "never grows past sixteen roadblocks" |
| **Fairness** | FHEVM randomness with power-of-two bounds, no owner, KMS-signed reveal, anyone can resolve and finalize. | `startSolo`, `resolve`, `finalize` | "draws different gold over many rounds", "finalize rejects a forged result", "finalize cannot be replayed", [docs/FAIRNESS.md](FAIRNESS.md) |
| Players can verify | Every secret of the round becomes publicly decryptable at `resolve`; the browser and `heist:verify` recompute the result. | `resolve`, `contracts/tasks/HeistCity.ts`, result screen in `frontend/src/ui/Overlays.tsx` | `heist:verify` on Sepolia: "✓ the recorded result matches the rules" |
| **Functionality** | A full round runs end to end on Sepolia, from the browser (burner wallet) or from Hardhat. | `frontend/src/web3/realClient.ts`, `contracts/test/HeistCitySepolia.ts` | Sepolia test passing; transactions below |
| **Gameplay & UX** | 3D Paris, walking and driving, a scanner, informants, a Mastermind-style safe, a getaway chase. Onchain is the main button; no wallet or faucet needed; the clock stops while Zama computes; actions run side by side. | `frontend/src/` | 40 frontend tests (`npm test` in `frontend/`) |
| **Code quality** | 59 contract tests on the FHEVM mock, 100% line coverage; HCU measured per transaction; ESLint and Prettier clean, solhint with no errors (style warnings only). | `contracts/` | `npm test`, `SOLIDITY_COVERAGE=true npx hardhat coverage`, `npm run lint` |

## One real round on Sepolia

Contract [`0x68a986fdA114dFF9cA92368FcD7EA1c53e9ac2F3`](https://sepolia.etherscan.io/address/0x68a986fdA114dFF9cA92368FcD7EA1c53e9ac2F3).

| Step | Transaction | Gas |
| --- | --- | ---: |
| `startSolo` | [0x381b…db4a](https://sepolia.etherscan.io/tx/0x381bbe5b5cf6250a8628120ace28a503b0fc745ab259c97f07c560732f7cdb4a) | 1,404,259 |
| `scan` | [0x144d…9943](https://sepolia.etherscan.io/tx/0x144db0c3cb544a3a8e831606b5fbafefa6c6ecff6d3b9baef0f3fd1a1a169943) | 1,170,335 |
| `askInformant` | [0xefde…ddb2](https://sepolia.etherscan.io/tx/0xefde97571d140ca9d8bcaf9171649a69e0f23d60d4f11a732f146203b5f0ddb2) | 806,627 |
| `trySafe` | [0x20a1…3ec0](https://sepolia.etherscan.io/tx/0x20a123f8b4bbd09d3f0e30d83f88f9f2f2af621d2c46b725ff6becb755333ec0) | 5,170,806 |
| `commitPlan` | [0xdb3b…9550](https://sepolia.etherscan.io/tx/0xdb3b070dc3c7125772d351f549c89c54b014870cbf7a93da8f48f49659e69550) | 6,046,519 |
| `resolve` | [0x151d…1e39](https://sepolia.etherscan.io/tx/0x151d26895e6486362330264af62b382e943e7f68f364db276b6c66a6c6d61e39) | 4,894,142 |
| `finalize` | [0xa8a3…a13e](https://sepolia.etherscan.io/tx/0xa8a34c157cb07ec2df53550578d2e3b65bc95b71a327fca8675e2ad2c644a13e) | 489,226 |

## Honest limits

Listed in [docs/CONFIDENTIALITY.md](CONFIDENTIALITY.md): patrol sightings are reported by the client, which informant
you asked and which safe you are trying are public, and solo rounds have no stake.
