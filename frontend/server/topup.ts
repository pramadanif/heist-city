// Tops up a player's burner wallet with a little Sepolia ETH ("getaway fuel") so nobody needs a faucet to play.
// The key comes from FUEL_KEY on the server and never reaches the browser. Limits: a few per address a day, a few
// per IP an hour, and a cap for the whole site an hour. On Vercel the counters live in Upstash Redis (its REST API,
// no client library); without Upstash they fall back to this instance's memory.
import { JsonRpcProvider, Wallet, getAddress, isAddress, parseEther } from 'ethers';

const RPC = process.env.SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com';
const DRIP = parseEther(process.env.FUEL_DRIP ?? '0.006'); // about three rounds (a full Sepolia round is about 0.002 ETH)
const ENOUGH = parseEther('0.003'); // a burner above this gets nothing: it can still afford a round with a long safe
const FLOOR = parseEther(process.env.FUEL_FLOOR ?? '0.01'); // never spend the fuel wallet below this
const PER_ADDR_DAY = 3, PER_IP_HOUR = 3, SITE_HOUR = 60;

// the Vercel Marketplace integration names them KV_REST_API_*, an Upstash console copy UPSTASH_REDIS_REST_*
const REDIS_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const memory = new Map<string, { n: number; until: number }>();

/** Count one hit on `key` in a window of `seconds`; returns the count so far. */
async function hit(key: string, seconds: number): Promise<number> {
  if (REDIS_URL && REDIS_TOKEN) {
    const r = await fetch(`${REDIS_URL}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${REDIS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify([['INCR', key], ['EXPIRE', key, String(seconds), 'NX']]),
    });
    if (!r.ok) throw new Error(`redis ${r.status}`);
    const [incr] = (await r.json()) as { result: number }[];
    return incr.result;
  }
  const now = Date.now(), e = memory.get(key);
  const next = e && e.until > now ? { n: e.n + 1, until: e.until } : { n: 1, until: now + seconds * 1000 };
  memory.set(key, next);
  return next.n;
}

export async function topUp(address: unknown, ip: string): Promise<{ status: number; body: Record<string, string> }> {
  const key = process.env.FUEL_KEY;
  if (!key) return { status: 503, body: { error: 'Top-ups are off on this server. Connect your own Sepolia wallet, or play Practice.' } };
  if (typeof address !== 'string' || !isAddress(address)) return { status: 400, body: { error: 'Not an address.' } };
  const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
  const to = getAddress(address);
  // a wallet that already has fuel costs nothing and counts against no limit (this is also the health check)
  if ((await provider.getBalance(to)) >= ENOUGH) return { status: 200, body: { status: 'enough' } };

  const wallet = new Wallet(key, provider);
  if ((await provider.getBalance(wallet.address)) < DRIP + FLOOR) return { status: 503, body: { error: 'The fuel tank is empty. Connect your own Sepolia wallet, or play Practice.' } };
  if ((await hit('fuel:site', 3600)) > SITE_HOUR) return { status: 429, body: { error: 'Lots of players right now. Try again in a few minutes, or use your own wallet.' } };
  if ((await hit(`fuel:ip:${ip}`, 3600)) > PER_IP_HOUR) return { status: 429, body: { error: 'Enough top-ups from here for now. Try again in an hour.' } };
  // a wallet's daily allowance is counted last, so a refusal above doesn't use one up
  if ((await hit(`fuel:addr:${to}`, 86400)) > PER_ADDR_DAY) return { status: 429, body: { error: 'This wallet has had its fuel for today. Play Practice, or connect your own Sepolia wallet.' } };
  // 0.05 gwei, or a little over the network's price when Sepolia is busy (else the top-up never lands)
  const fee = (await provider.getFeeData().catch(() => null))?.gasPrice ?? 0n;
  const gasPrice = (fee * 12n) / 10n > 50_000_000n ? (fee * 12n) / 10n : 50_000_000n;
  const tx = await wallet.sendTransaction({ to, value: DRIP, gasPrice });
  return { status: 200, body: { status: 'sent', hash: tx.hash } };
}
