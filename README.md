# Heist City

A third-person heist game set in Paris, built for the **Zama Developer Program, Mainnet Season 5: Confidential Gaming**.

The city hides the gold. The police hide the roadblocks. You hide your getaway route.
On a public blockchain every one of those secrets would be readable, so the game could not exist. With the Zama Protocol (FHEVM) they stay encrypted onchain until the heist is resolved, and then every secret is decrypted publicly so anyone can verify the round.

> **Status:** playable 3D prototype. Encryption and Sepolia transactions are simulated in the browser by `MockHeistClient`; the `HeistCity.sol` contract and the real client are the next milestone (see [HEIST_CITY_PLAN.md](HEIST_CITY_PLAN.md)).

## How a round works

1. **Sealed by the city.** The gold target (1 of 8 buildings) and three roadblocks (on an 8×8 grid) are drawn with onchain randomness and stored encrypted.
2. **Explore.** Walk or drive through the quarter around the Arc de Triomphe. Ping the scanner to learn whether the gold is hot, warm or cold, and pay informants for yes/no tips. Every answer is computed on ciphertext and only you can decrypt it.
3. **Plan.** Pick a target and draw an escape route to an exit. Target and route are encrypted in the browser before they are sent.
4. **Reveal.** The contract computes "caught?" and "success?" homomorphically, then everything is decrypted publicly and the getaway plays out. A Verify panel recomputes the result from the public values.

## Run it locally

```bash
cd frontend
npm install
npm run dev       # http://localhost:5173
npm test          # game-rule unit tests
npm run build
```

Controls: `WASD` move · `Shift` run · drag to look · `F` enter/exit car · `Q` ping · `E` talk · `M` city map and planner. A Graphics button in the HUD switches Low / Medium / High.

## Tech

- React 18, TypeScript, Vite
- three.js through React Three Fiber, drei and postprocessing (SMAA, bloom, ACES tone mapping, N8AO on High)
- zustand for game state; pure game rules in `src/game/logic.ts` mirror what the contract will compute

## Assets

All 3D models, textures and the sky are used under CC0, CC BY 4.0 or MIT licenses. See [frontend/public/models/LICENSES.md](frontend/public/models/LICENSES.md) for sources and the required credits.

## License

Code: [MIT](LICENSE). Third-party assets keep their own licenses.
