import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAddress, parseEther } from 'ethers';

// a stand-in Sepolia: balances by address, the network's gas price, and the top-ups sent
const chain = { balances: new Map<string, bigint>(), gasPrice: 1_000_000n, sent: [] as { to: string; value: bigint; gasPrice: bigint }[] };
const FUEL = '0x000000000000000000000000000000000000F0E1';
vi.mock('ethers', async importOriginal => {
  const real = await importOriginal<typeof import('ethers')>();
  class JsonRpcProvider {
    async getBalance(a: string) { return chain.balances.get(a) ?? 0n; }
    async getFeeData() { return { gasPrice: chain.gasPrice }; }
  }
  class Wallet {
    address = FUEL;
    async sendTransaction(tx: { to: string; value: bigint; gasPrice: bigint }) { chain.sent.push(tx); return { hash: `0x${chain.sent.length}` }; }
  }
  return { ...real, JsonRpcProvider, Wallet };
});
const { topUp } = await import('./topup');

let n = 0;
const burner = () => getAddress(`0x${(++n).toString(16).padStart(40, '0')}`);
const ip = () => `10.0.0.${++n}`;

beforeEach(() => {
  process.env.FUEL_KEY = 'test';
  chain.balances.clear(); chain.sent.length = 0; chain.gasPrice = 1_000_000n;
  chain.balances.set(FUEL, parseEther('1'));
});

describe('the getaway fuel top-up', () => {
  it('fuels an empty burner, and leaves one with enough alone', async () => {
    const a = burner();
    expect((await topUp(a, ip())).body.status).toBe('sent');
    expect(chain.sent[0]).toMatchObject({ to: a, value: parseEther('0.006') });
    chain.balances.set(a, parseEther('0.006'));
    expect((await topUp(a, ip())).body.status).toBe('enough');
    expect(chain.sent).toHaveLength(1);
  });

  it('gives a burner three top-ups a day, enough for several rounds', async () => {
    const a = burner();
    for (let i = 0; i < 3; i++) expect((await topUp(a, ip())).status).toBe(200);
    const fourth = await topUp(a, ip());
    expect(fourth.status).toBe(429);
    expect(fourth.body.error).toMatch(/fuel for today/);
  });

  it("doesn't use up a burner's allowance when the tank is empty", async () => {
    const a = burner();
    chain.balances.set(FUEL, parseEther('0.01'));
    for (let i = 0; i < 4; i++) expect((await topUp(a, ip())).status).toBe(503);
    chain.balances.set(FUEL, parseEther('1'));
    expect((await topUp(a, ip())).status).toBe(200);
  });

  it('pays a little over the network price when Sepolia is busy', async () => {
    chain.gasPrice = 2_000_000_000n; // 2 gwei
    await topUp(burner(), ip());
    expect(chain.sent[0].gasPrice).toBe(2_400_000_000n);
    chain.gasPrice = 1_000_000n; // quiet: the usual 0.05 gwei
    await topUp(burner(), ip());
    expect(chain.sent[1].gasPrice).toBe(50_000_000n);
  });

  it('refuses a non-address, and everything when the server has no fuel key', async () => {
    expect((await topUp('nope', ip())).status).toBe(400);
    delete process.env.FUEL_KEY;
    expect((await topUp(burner(), ip())).status).toBe(503);
  });
});
