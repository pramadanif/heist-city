# Heist City: Season 5 submission

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

**The police see every move. Not one answer.** A 3D heist in night-time Paris for the Zama Developer Program, Mainnet
Season 5 (Confidential Gaming). The gold, the police roadblocks, every safe code and your getaway are encrypted onchain;
the city decides on ciphertext whether you got away, then lets anyone check it.

| | |
| --- | --- |
| Play (free, in your browser, Sepolia) | [heist-city-six.vercel.app](https://heist-city-six.vercel.app) |
| Pitch video, 3 min | [youtu.be/rqEBUrG4Pmg](https://youtu.be/rqEBUrG4Pmg) · 2:16 cut on X: [the post](https://x.com/albatrozoncode/status/2132162291110138247) |
| X post (@zama, #ZamaDeveloperProgram) | [x.com/albatrozoncode/status/2132162291110138247](https://x.com/albatrozoncode/status/2132162291110138247) |
| Contracts and frontend | this repository: [`contracts/`](contracts), [`frontend/`](frontend) |
| HeistCity, verified | [`0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5`](https://sepolia.etherscan.io/address/0x45F652254c4E38889bdb0225Ec085cFAF8DAC5E5#code) |
| HeistGold (ERC-7984), verified | [`0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB`](https://sepolia.etherscan.io/address/0x7d5cB1fc5bDD3Afa636d07A3D89d0f86e261B7fB#code) |

## Would the game break if the state were public?

Yes, in one block. Read the contract and you know which of the eight targets holds the gold, where every roadblock
stands, every safe's code and the route you are about to take. In Heist City each of those is a Zama FHE ciphertext:

| Secret | Who can read it, and when |
| --- | --- |
| Where the gold is (`FHE.randEuint8`) | nobody, not even the deployer, until the round is resolved |
| The police roadblocks (3 at the start, one more for every public move) | nobody until resolved; an informant can tell you yes or no about one exit |
| Each safe's 3-digit code | never decrypted; your guesses are scored on ciphertext and only you see the hits |
| Your scan answers and tips | you alone (`FHE.allow` to the player) |
| Your target and route (padded to 8 cells) | nobody until `resolve`, so a watcher learns neither the target nor the route's length |
| Your haul in HeistGold (ERC-7984) | you alone, forever: the win is public, the amount is yours |

Every action is a public transaction, and the police answer it by sealing one more encrypted roadblock. They see that
you acted, never what you learned. That trade (each clue costs you a hidden hazard) is the game, and it only exists
because the state is encrypted. The full model, including what is public on purpose, is in
[docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md).

## The brief, answered

| Criterion | Answer | Proof |
| --- | --- | --- |
| Gameplay and UX | One click to play onchain (nothing to install: a burner wallet topped up by a sponsor); drive or walk a 3D Paris; scan, buy tips, crack a Mastermind safe, draw a getaway and watch the chase. The clock stops while the chain computes, and scans, tips and guesses run side by side. A guided tutorial and an animated How to play teach every rule. | the pitch video; [README](README.md#one-heist-in-about-eight-minutes) |
| Confidentiality design | Six kinds of secret, each one deciding the outcome; answers allowed to the player alone; nothing branches or reverts on a secret, so a won and a lost heist cost exactly the same gas to resolve. | [PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md); test "a won heist and a lost heist cost exactly the same gas to resolve" |
| Fairness | The gold, the roadblocks and the safe codes come from `FHE.randEuint8` with power-of-two bounds. Anyone can call `resolve`; `finalize` accepts only values the KMS signed (`FHE.checkSignatures`). **Verify this round** on the result screen, and `heist:verify` on the command line, decrypt every secret that decided the round, check the KMS signatures against Zama's KMSVerifier and recompute the result. | [VERIFICATION.md](docs/VERIFICATION.md); tests "finalize rejects a forged result", "finalize cannot be replayed" |
| Functionality | Live on Sepolia, end to end in the browser: the round in the video is below, 13 transactions from `startSolo` to `finalize`, re-checked with `heist:verify` (KMS signatures valid, recorded result matches the rules). | the table below |
| Demo quality | A 3-minute pitch filmed frame by frame at 60 fps from that real round, waits cut and never sped up, voiced by the author. | [the pitch on YouTube](https://youtu.be/rqEBUrG4Pmg) |
| Code quality | 71 contract tests covering 100% of lines and branches of both contracts (CI fails below that), 48 frontend tests, HCU printed per transaction, lint and build on every push. | [TESTING.md](docs/TESTING.md); [CI](https://github.com/pramadanif/heist-city/actions/workflows/ci.yml) |

Every row with its code location, test name and transaction: [docs/EVALUATION.md](docs/EVALUATION.md).

## The round in the video

Player `0x32471b0DF3b5d1895E9cFC359147301cEb35C127`, a burner wallet made by the game. Two scans narrow eight targets to two; Margot says the gold is on
the west side, which leaves Mirage Jewelers; Pip says North Station is clear; five guesses open the safe (code 5 8 6);
a five-cell route to North Station past seven roadblocks: a clean getaway paying 45 bars of HeistGold.

| Step | Transaction | Gas |
| --- | --- | ---: |
| `startSolo` | [0xef37…27ed](https://sepolia.etherscan.io/tx/0xef375c3b55b7bb92389600528b9d8ee58f76d89acc7239a2d7ba5e9b6e8127ed) | 2,308,034 |
| `scan` D3 → near | [0x3e83…802d](https://sepolia.etherscan.io/tx/0x3e83250e6a7d91a57635997b563d2e8f7afebd21f41d424e6b0b4904a9b3802d) | 1,174,734 |
| `scan` E3 → near | [0x74ea…bd70](https://sepolia.etherscan.io/tx/0x74ea87264c4b7a2d7a83cf067a0763aafc28e6643d47dfe54db66a678ca9bd70) | 1,076,814 |
| `askInformant` Margot: the gold is on the west side | [0x6160…8712](https://sepolia.etherscan.io/tx/0x616076127d0dc7e9ff724dc6914a6073f4997a90462509b660dc850ca1628712) | 809,161 |
| `askInformant` Pip: North Station is clear | [0x85ae…6dbe](https://sepolia.etherscan.io/tx/0x85aef2e3b3dc31276ccb140cb0da7a311a766cd38d2bd45d806770c6223f6dbe) | 1,312,817 |
| `trySafe` 1 1 2 | [0x3aff…1eb0](https://sepolia.etherscan.io/tx/0x3afffe10a1507c125136594700120259a204e419fad93e8a2e4fe85dcfdd1eb0) | 5,236,178 |
| `trySafe` 3 4 5 | [0x0ee7…3d59](https://sepolia.etherscan.io/tx/0x0ee7de1419a489f76d1551eaae005d1fd5e243ff348baf194dc419240b423d59) | 4,092,980 |
| `trySafe` 4 5 6 | [0x3489…a32b](https://sepolia.etherscan.io/tx/0x348974f78a3ed3f67601b1f3d9ac44c657666a1d5ccaa11583ca29721f24a32b) | 4,092,980 |
| `trySafe` 4 6 7 | [0x03de…eac0](https://sepolia.etherscan.io/tx/0x03debfc16dfb666c5922fd324dbaee07642f4c58ded79cb2d951d2816c6eeac0) | 4,092,980 |
| `trySafe` 5 8 6: open | [0x5783…a130](https://sepolia.etherscan.io/tx/0x5783fd2eee646ed1d25ec6f5785bd1cbca97dc6634b43044ba9789222fbea130) | 4,092,956 |
| `commitPlan` | [0xe623…bdfe](https://sepolia.etherscan.io/tx/0xe62361f0a3f383efd161f5a573af02d77b9a5cba3634cad1dffe7f83e6cbbdfe) | 6,281,802 |
| `resolve`, with the HeistGold mint | [0x4c63…1fd6](https://sepolia.etherscan.io/tx/0x4c63ce552cdd412f9f804fa2d68494f910bc5af59b967a83b28e15ca33bf1fd6) | 6,812,789 |
| `finalize` | [0xded3…41b5](https://sepolia.etherscan.io/tx/0xded306b6e129ae4630ee951bc578c4cc3365b25b8d88f7710779fe69ce9a41b5) | 494,821 |
| **total** | 13 transactions | **41,879,046** |

Check it yourself: `cd contracts && npx hardhat --network sepolia heist:verify --player 0x32471b0DF3b5d1895E9cFC359147301cEb35C127`
prints the gold (target 2), the seven roadblocks, the route `11 → 3 → 2 → 1 → 0`, "✓ the KMS signed all 19 revealed
values" and "✓ the recorded result matches the rules".

## Limits, stated first

- Which informant you ask and which safe you try are public, by design: the police react to them. What they answer is not.
- Patrol sightings are reported by the game client, so a modified client could skip them.
- The scan cell is not bound to where the player stands; a modified client could scan from afar.
- A safe's code is never revealed, even after the round, so a player checks the safe through the scored guesses rather than the code itself.
- Solo rounds have no stake; the haul is a confidential score token, not money.

## The form

| Field | Answer |
| --- | --- |
| Project name | Heist City |
| Description (140 max; this is 137) | A 3D heist in Paris: the gold, roadblocks, safe codes and your getaway stay encrypted onchain. The police see every move. Not one answer. |
| Smart contract code base | https://github.com/pramadanif/heist-city |
| Frontend code base | https://github.com/pramadanif/heist-city |
| Demo website | https://heist-city-six.vercel.app |
| Video pitch | https://youtu.be/rqEBUrG4Pmg |
| Link to X post | https://x.com/albatrozoncode/status/2132162291110138247 |

**Feedback for the Zama team** (optional on the form, at least 25 characters):

> What worked: `FHE.select` made branch-free game rules natural (a won and a lost heist cost the same gas), and
> `FHE.randEuint8` plus a KMS-signed public reveal gave us verifiable hidden state without any trusted server.
> What was hard: the move from the relayer SDK to `@zama-fhe/sdk` mid-season (names and presets changed), finding the
> HCU limits only by hitting them, and learning that `randEuintX` bounds must be powers of two. What would help: an
> official example of checking KMS signatures in the browser against KMSVerifier, an HCU estimator per function, and a
> page on fair random draws over ranges that aren't powers of two.
