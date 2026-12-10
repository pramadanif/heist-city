# Architecture

Heist City is two contracts on Sepolia, a browser game that talks to them through one interface, and a small
serverless endpoint that fuels burner wallets. The Zama Protocol does the encrypted work: the coprocessor computes on
ciphertext, the relayer handles input proofs and decryption requests, and the KMS signs decryptions.

```mermaid
flowchart TB
    subgraph Browser["Browser: the game"]
        UI["3D city and UI<br/>React, three.js, zustand"]
        Rules["frontend/src/game<br/>the rules, mirrored from the contract"]
        Client{{"HeistClient interface"}}
        Real["RealHeistClient<br/>transactions, input proofs, decryption"]
        Mock["MockHeistClient<br/>Practice and the tutorial"]
        UI --> Client
        Client --> Real
        Client --> Mock
        Rules --> UI
    end
    subgraph Vercel["Serverless"]
        Topup["/api/topup<br/>getaway fuel for burners"]
    end
    subgraph Sepolia
        City["HeistCity.sol<br/>rounds, safes, plan, outcome"]
        Gold["HeistGold.sol<br/>ERC-7984 loot"]
    end
    subgraph Zama["Zama Protocol"]
        Copro["Coprocessor<br/>FHE on ciphertext"]
        Relayer["Relayer<br/>input proofs, user and public decryption"]
        KMS["KMS<br/>signs decryptions"]
    end
    Real -- "scan, askInformant, trySafe, commitPlan, resolve, finalize" --> City
    Real -- "encrypt inputs, decrypt answers (EIP-712 permit)" --> Relayer
    Real -. "balance" .-> Gold
    UI -. "first visit" .-> Topup
    City -- "mint select(success, haul, 0)" --> Gold
    City --> Copro
    Relayer --> KMS
```

## Contracts

**`HeistCity.sol`** keeps one round per player (`mapping(address player => Round)`) and one safe per player and
target. A round moves through five phases:

```mermaid
stateDiagram-v2
    [*] --> Active: startSolo()
    Active --> Active: scan, askInformant, reportSighting, trySafe, or startSolo() to walk away
    Active --> Committed: commitPlan()
    Committed --> Resolved: resolve(player), anyone
    Resolved --> Finalized: finalize(cleartexts, proof), anyone, once
    Finalized --> Active: startSolo()
    Committed --> Active: startSolo() after 30 minutes (Resolved too)
```

- Secrets are `euint8` (gold, roadblock cells, safe digits, the 9 plan values) and `euint64` (the haul). Answers are
  `ebool`/`euint8` handles allowed to the player only.
- Every scan, tip and patrol sighting calls `_reinforce`, which seals one more `FHE.randEuint8(64)` roadblock, up to
  16. A safe guess adds none: only a safe's seventh try runs `_alarm` (two slots, live only if it stayed shut).
- `resolve` computes the outcome with `FHE.select`, `FHE.and`, `FHE.or` and never reverts on a secret, mints the
  payout, and makes every secret that decides the outcome publicly decryptable (the gold, the roadblocks, the plan, whether
  the safe was open; safe codes, answers and the haul stay sealed). `finalize` accepts only KMS-signed cleartexts
  (`FHE.checkSignatures`) and only in the Resolved phase.
- There is no owner and no admin function. `HeistGold.bind` was called once at deployment to make HeistCity the only
  minter; a second call reverts.

**`HeistGold.sol`** is an ERC-7984 token (OpenZeppelin Confidential Contracts 0.5.3) with whole-number bars. Balances
and transfers are confidential; only HeistCity can mint.

## The browser client

`frontend/src/web3/realClient.ts` implements the same `HeistClient` interface as the practice client, so the game code
does not know which one it runs on.

- **Inputs** (a scan cell, a guess, the plan) are encrypted in the browser with the Zama SDK (`@zama-fhe/sdk`) and sent with their
  input proof.
- **Answers** are decrypted for the player through the relayer with one EIP-712 permit per session, covering both
  contracts.
- **Transactions** go out one at a time with the client's own nonce, while the waits for answers overlap, so a scan, a
  tip and a safe guess can be in flight together.
- **A public RPC can lag or stall.** `rpc.ts` probes a list and keeps the first that answers, reads state at the
  block of the last receipt, retries a simulation that reverts before anything is sent, and gives the SDK setup a
  40 s deadline per RPC.
- **A half-finished round** (a plan committed, the page closed) is resolved and finalized before the next one starts.
- The game clock stops while chain work is in flight; each step shows live with its seconds.

## Getaway fuel

`frontend/api/topup.ts` (`server/topup.ts`) sends 0.006 Sepolia ETH (about three rounds; a full round is about
0.002) to a burner that has less than 0.003, up to three times per wallet a day, three times per IP an hour and sixty
times an hour for the site, counted in Upstash Redis; a refusal doesn't use up a wallet's allowance. Every round checks
the tank, and transactions pay a little over the network's gas price when Sepolia is busy. The key lives
only in the server's environment (`FUEL_KEY`). A burner's top-up lands while the briefing plays; the first
transaction waits for it.

## What runs where

| Concern | Where |
| --- | --- |
| Secrets and rules that decide the outcome | `HeistCity.sol`, on ciphertext |
| Decryption for one player, public decryption | Zama relayer and KMS |
| The rules, for display and for re-checking a finished round | `frontend/src/game/logic.ts`, `clues.ts`, `lock.ts` |
| Walking, driving, patrols, the chase | the browser only; patrol sightings are reported to the contract |
| Recomputing a round without trusting anyone | `contracts/tasks/HeistCity.ts` (`heist:verify`) and the Verify panel: both decrypt the plan, roadblocks and safe from the chain and check the KMS signatures on them against Zama's KMSVerifier |
