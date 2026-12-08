# Heist City

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

![network](https://img.shields.io/badge/Sepolia-deployed-informational)
![contract tests](https://img.shields.io/badge/contract%20tests-67%20passing-informational)
![coverage](https://img.shields.io/badge/line%20coverage-100%25-informational)
[![CI](https://github.com/pramadanif/heist-city/actions/workflows/ci.yml/badge.svg)](https://github.com/pramadanif/heist-city/actions/workflows/ci.yml)

![Night-time Paris at the Arc de Triomphe, the opening of Heist City](frontend/public/share.jpg)

**The police see every move. Not one answer.** A night-time heist in Paris where the gold, the roadblocks, every safe
code and your getaway are encrypted onchain with the Zama Protocol, and the city works out on ciphertext whether you
got away.

- **Play:** _live link added with the deployment_ · **Pitch video:** _added on submit day_
- **Contracts on Sepolia:** `HeistCity`
  [`0xad08386aD3518472Effeb8757805CF43c384F1dB`](https://sepolia.etherscan.io/address/0xad08386aD3518472Effeb8757805CF43c384F1dB),
  `HeistGold` (ERC-7984)
  [`0x4a2711e0aAa080BE14909Ee632B1f13f351f542A`](https://sepolia.etherscan.io/address/0x4a2711e0aAa080BE14909Ee632B1f13f351f542A)
- **Judging in a hurry?** [docs/EVALUATION.md](docs/EVALUATION.md) maps every criterion to code, a test and a
  transaction; [docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md) lists every secret and every leak;
  [docs/VERIFICATION.md](docs/VERIFICATION.md) shows how to recompute any finished heist yourself.

## One heist in about eight minutes

| | What you do | What happens onchain | Time |
| --- | --- | --- | --- |
| 1 | **Play → Play onchain.** No extension, no faucet: a wallet is made in your browser and topped up with test ETH. | `startSolo()` draws the gold and three roadblocks with `FHE.randEuint8` | you are in the city at once; it is sealed onchain about 20 s later (measured from a fresh browser with `frontend/e2e/connect.mjs`) |
| 2 | Walk or drive around the Arc de Triomphe. Press **Q** to scan. | `scan()`: your cell is encrypted in the browser, the distance to the gold is computed on ciphertext, the near/far answer is decrypted for you alone | about 16 s per answer |
| 3 | Pay an informant (**E**), open the casebook (**C**) to see which targets are ruled out. | `askInformant()`: a yes/no computed on the hidden state | about 16 s |
| 4 | At the right target's door, press **E** and guess the safe's 3-digit code. | `trySafe()`: scored like Mastermind against a code that is never decrypted | about 16 s per guess |
| 5 | Open the map (**M**), draw a route to an exit, pull the heist. | `commitPlan()` (encrypted target and route), `resolve()` on ciphertext, `finalize()` checks the KMS signatures | about a minute, then the getaway plays out |
| 6 | Press **Verify this round** on the result screen. | Every secret of the round is now public; your browser recomputes the result. A getaway pays a haul in HeistGold that only you can read. | instant |

The game clock (5:00) stops while the city computes, and scans, tips and guesses can be in flight at the same time.
**Practice** plays the same rules offline, without the chain.

## A heist, end to end

```mermaid
sequenceDiagram
    autonumber
    actor P as Player (browser)
    participant C as HeistCity
    participant Z as Zama coprocessor, relayer and KMS
    participant G as HeistGold (ERC-7984)
    P->>C: startSolo()
    C->>Z: randEuint8: the gold, three roadblocks (nobody can decrypt them)
    P->>C: scan(encrypted cell, proof)
    C->>Z: distance from you to the gold, 3 blocks or less? on ciphertext
    C-->>C: one more encrypted roadblock: the police saw a transaction
    Z-->>P: near or far, decrypted for this player alone (EIP-712)
    P->>C: askInformant(kind, exit) and trySafe(target, 3 encrypted digits)
    Z-->>P: yes or no, or right place and wrong place (the code is never decrypted)
    P->>C: commitPlan(encrypted target, 8 encrypted route cells)
    P->>C: resolve(player), which anyone may call
    C->>Z: route legal? any cell a roadblock? right target, safe open? all on ciphertext
    C->>G: mint select(success, secret haul, 0)
    C->>Z: makePubliclyDecryptable: every secret of the round
    Z-->>P: cleartexts signed by the KMS
    P->>C: finalize(cleartexts, proof): FHE.checkSignatures, once
    P->>P: the browser recomputes the result from the revealed secrets
```

## If this were on a normal chain

| The police would ask… | On a transparent chain | In Heist City |
| --- | --- | --- |
| Which building holds the gold? | readable in storage from block one | `euint8` drawn by `FHE.randEuint8(8)`, nobody can decrypt it until the reveal |
| Where are the roadblocks? | readable, so every route is safe | `euint8` cells, one more each time you act, all sealed |
| What is the safe's code? | readable, so the safe is a formality | three `euint8` digits; your guesses are scored on ciphertext |
| What did the scan tell you? | readable, so the police know what you know | an `ebool` only you are allowed to decrypt |
| Which way are you running? | readable, so they wait at your exit | 9 encrypted values, padded so even the length is hidden |
| How much did you carry off? | a public balance | an ERC-7984 amount the reveal never opens |

## Why FHE, and not commit-reveal or ZK

- **Nobody may know the gold, not even the game.** With commit-reveal, someone commits to where the gold is, so
  someone knows it: the deployer, a server, or a player. Here `FHE.randEuint8` draws it inside the contract, encrypted
  from the first moment, and the ACL gives no one the right to read it.
- **The answers need two secrets at once.** A scan combines your encrypted position with the encrypted gold. A ZK
  proof needs a prover who holds both; FHE lets the contract compute on both while nobody holds either.
- **Your plan is checked without being read.** The route is tested for legality and against the hidden roadblocks
  on ciphertext. Revealing it to check it would tell the police where to wait.
- **The prize stays private after the game is public.** The haul is minted as an encrypted ERC-7984 amount and never
  revealed, while everything that decides the outcome is.

## Every FHE call, and the rule it plays

| Rule of the game | FHE in `HeistCity.sol` |
| --- | --- |
| The city hides the gold, the police hide roadblocks, each safe hides a code | `FHE.randEuint8(8)`, `FHE.randEuint8(64)`, `FHE.add(FHE.randEuint8(8), 1)` |
| Your scan, tip, guess and plan arrive encrypted | `FHE.fromExternal` with the browser's input proof |
| "Is the gold within 3 blocks of you?" | `_absDiff` (`FHE.select`, `FHE.ge`, `FHE.sub`) on rows and columns, then `FHE.le(d, 3)` |
| Margot: "east side?" · Didier: "a roadblock in the north half?" · Pip: "a roadblock by this exit?" | `FHE.ge(goldCol, 4)` · `FHE.lt(roadblock, 32)` folded with `FHE.or` · `FHE.eq` against the exit's cells |
| The safe answers like Mastermind | `FHE.eq` per digit for "right place"; per symbol, `FHE.min` of the two counts for "right digit" |
| Seven misses and the alarm goes off, or doesn't | `FHE.select(opened, NO_ROADBLOCK, FHE.randEuint8(64))`: two slots either way |
| The route must touch the target, step cell by cell and end at an exit | `FHE.eq`, `FHE.and`, `FHE.or`, `FHE.not` over the 8 cells, padding included |
| Caught at the first roadblock on your route | `FHE.eq(route[k], roadblock)`, then `FHE.select` keeps the earliest step |
| Only the right target, with its safe open, pays | `FHE.and(FHE.eq(target, gold), opened)` and not caught |
| A getaway pays a secret haul | `FHE.select(success, haul, 0)`, `FHE.allowTransient` to HeistGold, `_mint` |
| Only you read your answers | `FHE.allow(answer, player)`; the deployer is never allowed |
| The reveal, and a result anyone can trust | `FHE.makePubliclyDecryptable`, then `FHE.checkSignatures` in `finalize` |

## What the police see, on purpose

Every action is a public transaction, so the police react to it: each scan, tip or patrol sighting seals one more
encrypted roadblock. They see **that** you acted, never **what you learned**. That trade is the game, and it only
exists because of FHE.

| Visible to everyone | Why it is public |
| --- | --- |
| That you scanned, asked or got spotted, and when | it is what makes the police react: the core tension |
| Which informant you asked, and for the kid which exit | the question is public, the answer is not |
| Which safe you are trying and how many guesses | you are standing at its door; the code and how close you are stay hidden |
| How many roadblocks exist | a count, not their cells |
| That you got away, after the reveal | the outcome must be checkable; the size of the haul is not |

The full list, with the threat model and what isn't finished, is in
[docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md).

## Checking the heist

- **Fair draws.** The gold, the roadblocks, the safe codes and the haul come from the FHEVM random generator, every
  bound a power of two, so there is no modulo bias. There is no owner and no admin function in the game.
- **No early peeking.** The ACL gives each answer to the player alone; tests check that other players and the
  deployer cannot decrypt anything.
- **A result anyone can recompute.** `resolve()` makes every secret of the round publicly decryptable; `finalize()`
  accepts only cleartexts signed by the Zama KMS (`FHE.checkSignatures`), once. Anyone can call either, so a lost
  round cannot be stalled.
- **No shortcut through the rules.** An illegal route counts as caught, and only a target whose safe you opened can
  pay out. Both are decided on ciphertext, so nothing reverts on a secret.

```bash
cd contracts && npx hardhat --network sepolia heist:verify --player <address>
```

This decrypts the revealed secrets through the public KMS decryption, applies the rules in plain TypeScript and
compares the result with what `finalize()` recorded. [docs/VERIFICATION.md](docs/VERIFICATION.md) has a real run.

**A win and a loss look the same onchain.** In two fresh cities with the same number of roadblocks, resolving a
getaway and resolving a wrong building cost exactly the same gas on the FHEVM mock, 1,983,512, mint included (test "a won heist and a
lost heist cost exactly the same gas to resolve").

## Try to cheat the city

| Try this | What happens | Pinned by the test |
| --- | --- | --- |
| Read the gold from the contract's storage or Etherscan | you get a handle, and the ACL refuses to decrypt it, for the deployer too | "keeps the gold secret from the player, other players and the deployer" |
| Decrypt another player's scan answer | refused | "hides the answer from everyone else" |
| Send someone else's encrypted cell as yours | rejected: an input proof is bound to its sender | "rejects an encrypted cell made for another player" |
| Ask the same informant twice, or a third one | reverts | "each informant answers once and two tips is the limit" |
| Brute-force a safe | seven tries, then it locks and the alarm seals two roadblocks | "on the seventh miss the alarm adds two live roadblocks and the safe locks" |
| Hit the right building without opening its safe | nothing is paid | "the right target with its safe still shut gets nothing" |
| Jump across the map, or hide padding in the middle of a route | counted as caught | "counts a jump between cells as caught", "counts padding in the middle as caught" |
| Submit a better result to `finalize()` | reverts: the KMS signatures don't match | "finalize rejects a forged result" |
| Finalize the same round twice | reverts | "finalize cannot be replayed" |
| Tell a win from a loss by the gas of `resolve` | the same gas, to the unit | "a won heist and a lost heist cost exactly the same gas to resolve" |
| Mint HeistGold yourself | reverts: only HeistCity can | "only the game can mint" |

## The loot: HeistGold (ERC-7984)

A getaway pays a secret haul of 16 to 79 gold bars in **HeistGold**, an ERC-7984 confidential token (OpenZeppelin
Confidential Contracts). `resolve()` always mints `FHE.select(success, haul, 0)`, so the token looks the same after a
win and a loss, and the haul is the one secret the reveal keeps: everyone learns that you got away, only you learn
how much, and only you can read your balance or send bars on.

## One real heist, transaction by transaction

| Step | Transaction | Gas |
| --- | --- | ---: |
| `startSolo` | [0x0364…de17](https://sepolia.etherscan.io/tx/0x0364dd8cb5667d35d2c006b8d4a705e54fb90dbfa3878d860b369a28fc32de17) | 1,400,069 |
| `scan` | [0xbcff…2c9d](https://sepolia.etherscan.io/tx/0xbcff0efe8c16ede0c2cbe9f8a494fb50bfd51aaa9b8f5b1ca2ba25a6918d2c9d) | 1,174,756 |
| `askInformant` | [0x3415…c56b](https://sepolia.etherscan.io/tx/0x34155a2d9f31e488f5a1bd13a00ca1f14a8b328e3bdb27e23c1e9dd96eeac56b) | 809,187 |
| `trySafe` | [0x4287…83ae](https://sepolia.etherscan.io/tx/0x4287d52bf1067a4195c19e054e655235b32a699f67c322e472ccfc18bc6b83ae) | 5,206,200 |
| `commitPlan` | [0x90bc…eb74](https://sepolia.etherscan.io/tx/0x90bc7855727c2c07ef957892e62e209822d07b570ae7b17a7303afbf5bfbeb74) | 6,085,606 |
| `resolve`, with the HeistGold mint | [0xb311…9106](https://sepolia.etherscan.io/tx/0xb311090df9fb102aff210102d0fde47b0f0718dce6ff51822cf7a91b9c619106) | 5,936,924 |
| `finalize` | [0x9cda…2f45](https://sepolia.etherscan.io/tx/0x9cdaa32778ed07675973f5a69192b11ed22691038ed59dbbbdb03fdc53df2f45) | 489,226 |

## Why a scan takes 16 seconds

Measured on Sepolia: about 7 s to encrypt your cell and get its input proof, one block for the transaction, and about
3 s for the relayer to decrypt the answer for you. When the Zama testnet relayer is busy it answers 503 and the same
answer has taken minutes; the client keeps retrying and says so. The city keeps moving while it computes: the clock
is paused, each step shows live, and you can keep walking.

## What isn't finished

- **Patrol sightings are reported by the game client.** A modified client can skip them and face fewer roadblocks;
  the contract limits them to 5 a round, 15 s apart. Everything else is enforced onchain.
- **Which informant you paid and which safe you are trying are public**, by design (see above); a player who stops
  guessing early probably opened the safe.
- **Solo only.** The rounds have no stake and a player can walk away from a bad one; a versus mode, where one player
  hides the gold and another hunts it, is the next step.
- **No scheduled keeper yet.** A round left half done is finished by the player's next `startSolo`, by anyone running
  `npx hardhat --network sepolia heist:night-shift` (it finds committed plans and resolves and finalizes them), or by
  anyone calling `resolve` and `finalize`; it expires after 30 minutes.
- **The haul is minted, not won from other players.** HeistGold has no market and no supply cap; it shows ERC-7984
  confidential balances, not an economy.

## Season 5 checklist

| The submission asks for | Where it is |
| --- | --- |
| Confidential state that shapes the game | [One heist in about eight minutes](#one-heist-in-about-eight-minutes), [Why FHE](#why-fhe-and-not-commit-reveal-or-zk) |
| ERC-7984 where it applies | `contracts/contracts/HeistGold.sol`, [The loot](#the-loot-heistgold-erc-7984) |
| Onchain randomness players can verify | [Checking the heist](#checking-the-heist), [docs/VERIFICATION.md](docs/VERIFICATION.md) |
| Smart contracts and frontend code | [contracts/](contracts), [frontend/](frontend) |
| Deployed on Sepolia, a full round end to end | [One real heist, transaction by transaction](#one-real-heist-transaction-by-transaction) |
| Clear documentation | this README, [docs/EVALUATION.md](docs/EVALUATION.md), [contracts/README.md](contracts/README.md) |
| The disclaimer, in the app and here | the title screen's footer, and the first line of this file |
| Working demo, pitch video, X post | the links at the top |

## Inside the repo

| Path | What |
| --- | --- |
| [contracts/](contracts) | `HeistCity.sol`, `HeistGold.sol`, 67 Hardhat tests on the FHEVM mock (100% line coverage of both contracts, HCU printed per transaction), a Sepolia end-to-end test, the `heist:verify` task |
| [frontend/src/game/](frontend/src/game) | the rules, mirrored from the contract and used to re-check a finished round; 40 tests |
| [frontend/src/web3/](frontend/src/web3) | `RealHeistClient` (Sepolia + Zama relayer), `MockHeistClient` (Practice), the burner wallet |
| [frontend/api/topup.ts](frontend/api/topup.ts) | "getaway fuel": tops up burner wallets with test ETH, limited per wallet, per IP and per hour |
| [frontend/e2e/](frontend/e2e) | a fresh-browser script that times "Play onchain" to playing |
| [docs/](docs) | evaluation against the criteria, the privacy model, verification, architecture, testing |

## Build it yourself

```bash
cd contracts
npm install
npm test                                   # 67 tests on the FHEVM mock, prints the HCU each transaction uses
npx hardhat test --network sepolia test/HeistCitySepolia.ts   # one real round on Sepolia

cd ../frontend
npm install
npm run dev                                # http://localhost:5173
npm test                                   # 40 tests
```

[frontend/.env.example](frontend/.env.example) lists every setting. Without a top-up key, players use their own
Sepolia wallet or Practice.

Controls: `WASD` move, `Shift` run, drag to look, `F` car, `Q` scan, `E` talk or open a safe, `C` casebook, `M` map
and planner, `P` phone.

## Notes for the Zama team

Things that cost us time, in case they help the next builder:

- **Plugin and library versions.** `@fhevm/hardhat-plugin` 0.4.2 accepts `@fhevm/solidity` 0.11.x only (0.13.x
  fails on `ZamaConfig.sol`), and 0.11 has no `FHE.isIn`, so set membership is written as `FHE.eq` folded with
  `FHE.or`.
- **Load-balanced public RPCs answer from a block behind.** Reading state right after a transaction, and even the
  gas estimate of the next one, can see the old phase. We read with `blockTag` set to the receipt's block and retry
  a simulation that reverts before anything is sent.
- **ethers' `NonceManager` with parallel FHE transactions.** It takes the nonce before the simulation, so a refused
  simulation burns one. We send one transaction at a time with our own nonce and let the waits overlap instead.
- **The testnet relayer** sometimes answers 503 for minutes; user decryption also fails until the ACL grant reaches
  the gateway. A retry with backoff and a visible "the network is busy" line kept the game honest about it.

## Assets

All 3D models, textures, music and sounds are used under CC0, CC BY 3.0/4.0 or MIT licenses; the in-game Credits
page and [frontend/public/models/LICENSES.md](frontend/public/models/LICENSES.md) list every source.

## License

Code: [MIT](LICENSE). Third-party assets keep their own licenses. The contracts folder started from
[zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template) (BSD-3-Clause-Clear).
