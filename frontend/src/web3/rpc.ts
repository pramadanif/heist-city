// Which Sepolia RPC the browser talks to. A public RPC can stall for minutes (on one live run, publicnode made the
// Zama SDK's setup take 148 s while the relayer itself answered in 1 s), so the client probes a short list, keeps
// the first that answers, reuses one provider per URL, and moves on when one stops answering.
import { JsonRpcProvider } from 'ethers';

const CHAIN_ID = 11155111;
const CANDIDATES = [
  import.meta.env.VITE_SEPOLIA_RPC as string | undefined,
  'https://ethereum-sepolia-rpc.publicnode.com',
  'https://sepolia.gateway.tenderly.co',
  'https://sepolia.drpc.org',
].filter((u, i, all): u is string => !!u && all.indexOf(u) === i);

const providers = new Map<string, JsonRpcProvider>();
const dead = new Set<string>();
let chosen: Promise<string> | null = null;

/** One provider per URL, told its chain up front so it never re-asks (`staticNetwork`). */
export function providerFor(url: string): JsonRpcProvider {
  let p = providers.get(url);
  if (!p) { p = new JsonRpcProvider(url, CHAIN_ID, { staticNetwork: true }); providers.set(url, p); }
  return p;
}

/** Does this RPC answer `eth_blockNumber` within the deadline? */
async function answers(url: string, ms = 4000): Promise<string> {
  const r = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(ms),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
  });
  const j = (await r.json()) as { result?: string };
  if (!r.ok || !j.result) throw new Error(`${url} did not answer`);
  return url;
}

/** The RPC in use: probes the list once (all at once, the first to answer wins) and remembers the winner. */
export function rpcUrl(): Promise<string> {
  chosen ??= (async () => {
    const live = CANDIDATES.filter(u => !dead.has(u));
    try { return await Promise.any(live.map(u => answers(u))); } catch { return live[0] ?? CANDIDATES[0]; }
  })();
  return chosen;
}

/** Drop the RPC in use (it stalled) and pick another on the next call. */
export async function dropRpc(): Promise<void> {
  if (chosen) dead.add(await chosen);
  if (dead.size >= CANDIDATES.length) dead.clear(); // every one failed once: start over rather than give up
  chosen = null;
}

/** The provider for the RPC in use. Call `await rpcUrl()` once first; before that it is the first candidate. */
let current = CANDIDATES[0];
export async function rpc(): Promise<JsonRpcProvider> { current = await rpcUrl(); return providerFor(current); }
export const rpcNow = (): JsonRpcProvider => providerFor(current);
