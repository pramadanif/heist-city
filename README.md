# Heist City

[![CI](https://github.com/pramadanif/heist-city/actions/workflows/ci.yml/badge.svg)](https://github.com/pramadanif/heist-city/actions/workflows/ci.yml)
![contract tests](https://img.shields.io/badge/contract%20tests-66%20passing-informational)
![coverage](https://img.shields.io/badge/line%20coverage-100%25-informational)
![network](https://img.shields.io/badge/network-Sepolia-informational)

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

A third-person heist game set in Paris, built on the Zama Protocol for the **Zama Developer Program, Mainnet Season 5:
Confidential Gaming**.

The city hides the gold. The police hide their roadblocks. Every safe hides its code. You hide your getaway.
On a normal blockchain all four would be public and the game would be over before it started. Here they stay
encrypted onchain the whole round, the outcome is computed on ciphertext, and only then is everything revealed so
anyone can check it.

- **Contracts on Sepolia:** `HeistCity` [`0xad08386aD3518472Effeb8757805CF43c384F1dB`](https://sepolia.etherscan.io/address/0xad08386aD3518472Effeb8757805CF43c384F1dB),
  `HeistGold` (ERC-7984) [`0x4a2711e0aAa080BE14909Ee632B1f13f351f542A`](https://sepolia.etherscan.io/address/0x4a2711e0aAa080BE14909Ee632B1f13f351f542A)
- **Play:** open the game, choose **Play → Play onchain**. A wallet is made in your browser and topped up with test
  ETH, so you need no extension and no faucet. **Practice** plays the same rules offline.

## What stays secret, and from whom

| Secret | Drawn by | Who can read it during the round |
| --- | --- | --- |
| Which of the 8 targets holds the gold | `FHE.randEuint8(8)` | nobody, not even the deployer |
| The police roadblocks (3 at start, more as you act) | `FHE.randEuint8(64)` | nobody |
| Each target's 3-digit safe code | `FHE.randEuint8(8) + 1`, per digit | nobody |
| Your plan: target and route, padded to 8 cells | encrypted in your browser | nobody |
| The answers to your scans, tips and safe guesses | computed on ciphertext | you alone (`FHE.allow`) |
| Your haul and your gold balance | `FHE.randEuint64(64) + 16` bars, minted in HeistGold (ERC-7984) | you alone, even after the reveal |

## A round

1. **The city seals itself.** `startSolo()` draws the gold and three roadblocks onchain. The ACL lets the contract
   use them and no one read them.
2. **Detective work.** Walk or drive around the Arc de Triomphe.
   - **Scan** (`Q`): is the gold within 3 blocks of you? Your cell is encrypted in the browser; the contract computes
     the Manhattan distance on ciphertext and returns an encrypted yes/no only you can decrypt.
   - **Informants** (`E`): yes/no tips computed on the hidden state, such as "is any roadblock in the north half?".
   - **Safes**: a target can only be hit once its safe is open. Each guess is scored like Mastermind (right digit in
     the right place, right digit in the wrong place) without the code ever being decrypted. Seven misses and the
     alarm adds two roadblocks.
3. **The police react.** Every action is a public transaction, so the police seal one more encrypted roadblock each
   time. They see *that* you acted, never *what you learned*. That is the core tension, and it only exists because
   of FHE: on a transparent chain the police would read your answers.
4. **The heist.** You commit your target and route, encrypted. `resolve()` checks, still on ciphertext, that the
   route is legal, whether any cell hits a roadblock, and whether you took the right, opened target.
5. **The reveal.** Every secret of the round becomes publicly decryptable. `finalize()` checks the Zama KMS
   signatures with `FHE.checkSignatures` and records the result. The browser recomputes the outcome from the revealed
   values and shows whether it matches.
6. **The loot.** A getaway pays a secret haul of 16 to 79 gold bars in **HeistGold**, an ERC-7984 confidential token.
   `resolve()` always mints, `FHE.select(success, haul, 0)`, so the token shows no difference between a win and a
   loss, and the haul is the one secret the reveal keeps: everyone learns *that* you got away, only you learn *how
   much*, and only you can read your balance or send bars on.

## Why the result can be trusted

- **Fair draws.** The gold, the roadblocks and the safe codes come from the FHEVM random generator, and every bound
  is a power of two, so there is no modulo bias. The deployer has no key to read them.
- **No early peeking.** The ACL gives each answer to the player alone. Tests check that other players and the
  deployer cannot decrypt anything.
- **Verifiable outcome.** After `resolve()` all secrets are public. `finalize()` only accepts cleartexts signed by
  the KMS, and runs once per round. Anyone can call `resolve` and `finalize`, so a player cannot stall a lost round.
- **Cheating the route does not help.** An illegal route (a jump, padding in the middle, not ending at an exit)
  counts as caught.

Check any finished round yourself, trusting nobody:

```bash
cd contracts && npx hardhat --network sepolia heist:verify --player <address>
```

It decrypts the revealed secrets through the public KMS decryption, recomputes the outcome from the rules and compares
it with what `finalize()` recorded. Details in [docs/FAIRNESS.md](docs/FAIRNESS.md); every criterion mapped to code,
tests and transactions in [docs/RUBRIC.md](docs/RUBRIC.md); the honest limits in
[docs/CONFIDENTIALITY.md](docs/CONFIDENTIALITY.md).

## The waiting

Zama computes on encrypted data asynchronously. Measured on Sepolia, a scan comes back in about 16 seconds: about
7 s to encrypt your cell and get its input proof, one block (about 12 s, partly overlapping) for the transaction, and
about 3 s for the relayer to decrypt the answer for you. When the Zama testnet relayer is busy it answers 503 and the
same answer has taken two to five minutes; the client keeps retrying. The game is built for both: the clock stops while the city is computing, a panel shows each step live, and scans, tips
and safe guesses can be in flight at the same time while you keep moving.

## Repository

| Path | What |
| --- | --- |
| [contracts/](contracts) | `HeistCity.sol`, `HeistGold.sol` (ERC-7984), 66 Hardhat tests on the FHEVM mock (100% line coverage), a Sepolia end-to-end test |
| [frontend/](frontend) | the game: React, three.js through React Three Fiber, zustand |
| [frontend/src/game/](frontend/src/game) | the rules, mirrored by the contract and used to re-check a finished round |
| [frontend/src/web3/](frontend/src/web3) | `RealHeistClient` (Sepolia + Zama relayer), `MockHeistClient` (practice), the burner wallet |
| [frontend/api/fund.ts](frontend/api/fund.ts) | the sponsor that tops up burner wallets with test ETH |

## Run it

```bash
cd contracts
npm install
npm test                                   # 59 tests, prints the HCU each transaction uses
npx hardhat test --network sepolia test/HeistCitySepolia.ts   # one real round on Sepolia

cd ../frontend
npm install
npm run dev                                # http://localhost:5173
npm test
```

To let `npm run dev` top up burner wallets, start it with `SPONSOR_KEY=<a funded Sepolia test key>` in the
environment. On Vercel, set the same variable for the `api/fund` function. Without it, players use their own wallet
or Practice.

Controls: `WASD` move, `Shift` run, drag to look, `F` car, `Q` scan, `E` talk or open a safe, `C` casebook, `M` map
and planner, `P` phone.

## Assets

All 3D models, textures, music and sounds are used under CC0, CC BY 3.0/4.0 or MIT licenses; the in-game Credits
page and [frontend/public/models/LICENSES.md](frontend/public/models/LICENSES.md) list every source.

## License

Code: [MIT](LICENSE). Third-party assets keep their own licenses. The contracts folder started from
[zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template) (BSD-3-Clause-Clear).
