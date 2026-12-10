# Testing

Everything below runs in CI on every push ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)): lint, the
contract tests, coverage, the frontend tests and the build.

## Contracts: 71 tests on the FHEVM mock

`cd contracts && npm test` · 100% of lines and branches of `HeistCity.sol` and `HeistGold.sol` (`npm run coverage`; CI
fails if either drops, and prints the table in the run's summary).

| Suite | Tests | What it pins |
| --- | ---: | --- |
| startSolo | 10 | a round starts with three sealed roadblocks; the gold and roadblocks are unreadable by the player, other players and the deployer; rounds of different players stay apart; actions before a round or after it expires revert |
| scan | 6 | near/far matches the game's rules exactly, including the 3-versus-4 block edge; only the player can decrypt it; each scan adds a roadblock; three scans a round; an input proof made for another player is rejected |
| informants | 9 | each informant's answer against the hidden state (all four exits for the kid), computed before the police react; one answer each, two tips a round; answers stay private |
| reportSighting | 2 | a patrol sighting adds a roadblock, with a cooldown and a cap of five |
| roadblock cap | 2 | never more than sixteen roadblocks; once full, a scan or an alarm adds nothing |
| trySafe | 10 | right place / wrong place scoring equals the game's Mastermind, repeats counted once; digits 1 to 8; a guessed digit outside 1 to 8 scores nothing; the code stays encrypted; seven misses lock the safe and seal two live roadblocks; an opened safe's last try adds two slots that block nothing |
| commit, resolve and finalize | 23 | a clean route from the opened gold target gets away; the wrong target or a shut safe pays nothing; the first roadblock on the route is reported; eight kinds of illegal route count as caught, including one that dips under the map; an 8-cell route is accepted; the plan stays secret until resolved, then anyone can decrypt it; forged results and replays are refused; a resolved round waiting for its reveal blocks a new one until it expires |
| nothing branches on a secret | 1 | a won heist and a lost heist cost exactly the same gas to resolve (1,983,536, mint included) |
| HeistGold loot (ERC-7984) | 7 | whole-number token bound to the game, minted only by it; a getaway pays 16 to 79 bars only the player can read; the haul stays out of the public replay; a loss mints zero through the same path; bars add up and can be sent confidentially |
| HCU budget | 1 | the heaviest round (16 roadblocks, every safe tried) fits every transaction under the 20M HCU and 5M depth limits |

The run prints the worst HCU seen per transaction:

| Transaction | HCU | Depth |
| --- | ---: | ---: |
| startSolo | 0.93M | 0.50M |
| scan | 0.83M | 0.32M |
| askInformant | up to 2.24M | 0.30M |
| trySafe (with the digit check) | 10.03M | 1.40M |
| commitPlan | 11.16M | 0.99M |
| resolve, with the HeistGold mint | 11.22M | 1.26M |

## On Sepolia: one real round

`npx hardhat test --network sepolia test/HeistCitySepolia.ts` plays a round against the deployed contracts through the
Zama SDK (`@zama-fhe/sdk`): real input proofs, user decryption with a permit, `resolve`, the KMS public decryption, `finalize`, and the HeistGold
payout decrypted for the player. `npx hardhat --network sepolia heist:verify --player <address>` then recomputes the
round from its revealed secrets, checking the KMS signatures on each ([VERIFICATION.md](VERIFICATION.md)).

## Frontend: 48 tests

`cd frontend && npm test`

| File | Tests | What it pins |
| --- | ---: | --- |
| `src/game/logic.test.ts` | 15 | the game rules the contract mirrors: near/far, informant answers, legal routes, the outcome (a shut safe pays nothing) |
| `src/game/chase.test.ts` | 16 | the getaway cinematic for every target, caught and free: smooth, on the road, within braking limits |
| `src/game/lock.test.ts` | 4 | Mastermind scoring with repeats counted once; every answer keeps the real code among those that fit; a careful player can always open a safe within the seven tries; what the answers prove (the safe panel's hints) |
| `src/game/clues.test.ts` | 3 | which targets each clue rules out; scoring |
| `src/web3/heistClient.test.ts` | 5 | the practice client follows the contract's caps and alarm rules; a heist that failed halfway picks up where its round stands onchain |
| `server/topup.ts` (`topup.test.ts`) | 5 | the burner top-up: a few a day per wallet, a refusal doesn't use one up, a little over the network's gas price when Sepolia is busy, no key no fuel |

## In a real browser

- `frontend/e2e/connect.mjs <url> [seconds]`: a fresh Chrome profile clicks Play onchain and stamps every step until
  the city is sealed onchain. Measured: in the city 0.3 s after the click, sealed at 21.4 s.
- `frontend/e2e/round.mjs <url>`: a fresh Chrome plays a whole onchain round: a scan, a tip and a safe guess in
  flight together, a plan, the getaway, and the result screen's verification (exits non-zero if it doesn't match).
- `video/take.mjs onchain`: plays a whole heist on Sepolia like a player (scans placed to split the suspects, a
  minimax safe cracker, a route around the risky cells) and records each moment.
