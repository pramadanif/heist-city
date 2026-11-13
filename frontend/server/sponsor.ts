// Tops up a player's burner wallet with a little Sepolia ETH so nobody needs a faucet to play.
// The sponsor key comes from the SPONSOR_KEY environment variable on the server and never reaches the browser.
import { JsonRpcProvider, Wallet, getAddress, isAddress, parseEther } from 'ethers';

const RPC = process.env.SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com';
const DRIP = parseEther(process.env.SPONSOR_DRIP ?? '0.003'); // a handful of rounds
const ENOUGH = parseEther('0.002'); // a burner above this gets nothing
const KEEP = parseEther(process.env.SPONSOR_KEEP ?? '0.001'); // never spend the sponsor below this
const PER_IP_PER_HOUR = 3;

const seen = new Map<string, number[]>(); // best effort: one serverless instance's memory

export async function sponsor(address: unknown, ip: string): Promise<{ status: number; body: Record<string, string> }> {
  const key = process.env.SPONSOR_KEY;
  if (!key) return { status: 503, body: { error: 'Top-ups are off on this server. Connect your own Sepolia wallet instead.' } };
  if (typeof address !== 'string' || !isAddress(address)) return { status: 400, body: { error: 'Not an address.' } };
  const now = Date.now(), hits = (seen.get(ip) ?? []).filter(t => now - t < 3_600_000);
  if (hits.length >= PER_IP_PER_HOUR) return { status: 429, body: { error: 'Enough top-ups for now. Try again in an hour.' } };

  const provider = new JsonRpcProvider(RPC);
  const to = getAddress(address);
  if ((await provider.getBalance(to)) >= ENOUGH) return { status: 200, body: { status: 'enough' } };
  const wallet = new Wallet(key, provider);
  if ((await provider.getBalance(wallet.address)) < DRIP + KEEP) return { status: 503, body: { error: 'The sponsor is out of test ETH. Connect your own Sepolia wallet instead.' } };

  seen.set(ip, [...hits, now]);
  const tx = await wallet.sendTransaction({ to, value: DRIP, gasPrice: 50_000_000n });
  return { status: 200, body: { status: 'sent', hash: tx.hash } };
}
