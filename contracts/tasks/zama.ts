import { JsonRpcProvider, Wallet, type Signer } from "ethers";
import type { ZamaSDK } from "@zama-fhe/sdk";

/**
 * A Zama SDK (@zama-fhe/sdk) for Sepolia in Node: encryption, user decryption with a permit, public decryption.
 * The unit tests run on the FHEVM mock through the Hardhat plugin; everything that talks to Sepolia uses this.
 * Without a signer it uses a throwaway key, enough for public decryption.
 */
export async function zamaSepolia(rpcUrl: string, signer?: Signer): Promise<ZamaSDK> {
  const { ZamaSDK } = await import("@zama-fhe/sdk");
  const { node } = await import("@zama-fhe/sdk/node");
  const { createConfig } = await import("@zama-fhe/sdk/ethers");
  const { sepolia } = await import("@zama-fhe/sdk/chains");
  const chain = { ...sepolia, network: rpcUrl };
  const s = signer ?? Wallet.createRandom().connect(new JsonRpcProvider(rpcUrl, 11155111, { staticNetwork: true }));
  return new ZamaSDK(createConfig({ chains: [chain], relayers: { [chain.id]: node() }, signer: s as never }));
}

type Hex = `0x${string}`;

/** Encrypt euint8 values for `contract` and `user` under one input proof. */
export async function encrypt8(sdk: ZamaSDK, contract: string, user: string, values: number[]) {
  const r = await sdk.encrypt({
    values: values.map((v) => ({ type: "euint8" as const, value: BigInt(v) })),
    contractAddress: contract as Hex,
    userAddress: user as Hex,
  });
  return { handles: [...r.encryptedValues] as string[], inputProof: r.inputProof as string };
}

/** Decrypt handles the signer is allowed to read (signs a permit for `contracts` the first time). */
export async function decryptMine(sdk: ZamaSDK, contracts: string[], pairs: { handle: string; contract: string }[]) {
  await sdk.permits.grantPermit(contracts as Hex[]);
  const out = await sdk.decryption.decryptValues(
    pairs.map((p) => ({ encryptedValue: p.handle as Hex, contractAddress: p.contract as Hex })),
  );
  return pairs.map((p) => out[p.handle as Hex]);
}

/** Public decryption, with the KMS proof `finalize()` checks. */
export async function decryptPublic(sdk: ZamaSDK, handles: string[]) {
  return sdk.decryption.decryptPublicValues(handles as Hex[]);
}
