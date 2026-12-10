// Who signs: a burner wallet made in this browser (no extension, no faucet hunting), or the player's own wallet.
// The burner is a throwaway Sepolia key kept in localStorage; /api/topup fuels it with a little test ETH.
import { BrowserProvider, Wallet, formatEther, type Signer } from 'ethers';
import { rpc, rpcNow } from './rpc';

const KEY = 'heist.burner';
/** Enough for a round with a long safe at the fixed gas price; below this the burner asks /api/topup for more. */
export const LOW_BALANCE = 3_000_000_000_000_000n; // 0.003 ETH

export interface Player {
  signer: Signer; address: string; kind: 'burner' | 'wallet';
  /** a burner's top-up still on its way: the first transaction waits for it (runs again after a failure) */
  fuel?: () => Promise<unknown>;
}


export function burner(): Player {
  let key: string | null = null;
  try { key = localStorage.getItem(KEY); } catch { /* storage unavailable: a fresh burner per visit */ }
  const w = key ? new Wallet(key) : Wallet.createRandom();
  if (!key) try { localStorage.setItem(KEY, w.privateKey); } catch { /* ignore */ }
  const signer = w.connect(rpcNow());
  return { signer, address: w.address, kind: 'burner' };
}

export async function connectWallet(): Promise<Player> {
  const eth = (window as unknown as { ethereum?: unknown }).ethereum;
  if (!eth) throw new Error('No browser wallet found. Play with the built-in burner instead.');
  const bp = new BrowserProvider(eth as never);
  await bp.send('eth_requestAccounts', []);
  try {
    await bp.send('wallet_switchEthereumChain', [{ chainId: '0xaa36a7' }]);
  } catch { throw new Error('Switch your wallet to Sepolia and try again.'); }
  const signer = await bp.getSigner();
  return { signer, address: await signer.getAddress(), kind: 'wallet' };
}

export async function balance(address: string) {
  return (await rpc()).getBalance(address);
}

export const eth = (wei: bigint) => Number(formatEther(wei)).toFixed(4);

/** Ask /api/topup for a little test ETH ("getaway fuel"). Returns the new balance, or throws with a message for the player. */
export async function fund(address: string): Promise<bigint> {
  const before = await balance(address);
  if (before >= LOW_BALANCE) return before;
  const r = await fetch('/api/topup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) });
  const j = (await r.json().catch(() => ({}))) as { error?: string; hash?: string };
  if (!r.ok) throw new Error(j.error ?? 'No getaway fuel right now. Connect your own Sepolia wallet, or play Practice.');
  for (let i = 0; i < 40; i++) {
    const b = await balance(address);
    if (b > before) return b;
    await new Promise(res => setTimeout(res, 1500));
  }
  throw new Error('The top-up is taking long. Try again in a minute.');
}
