// Where Dwindle v1 lives. Source of truth: docs/evidence/v1/deployment.json (E-8) and docs/CONTEXT.md.
// Log reads use publicnode for the L2s (50k-block getLogs ranges; sepolia.base.org allows only 200) and
// Lasna's own RPC (10k). All three answer browsers with CORS.

export type ChainKey = "base" | "unichain";

export const chains = {
  base: {
    key: "base" as const,
    id: 84532,
    name: "Base Sepolia",
    short: "Base",
    rpc: "https://base-sepolia-rpc.publicnode.com",
    walletRpc: "https://sepolia.base.org",
    explorer: "https://sepolia.basescan.org",
    logRange: 45_000n,
    desk: "0xC332F0D4205865ad1C5D777d3Eeb6A062df8B71B",
    deployBlock: 65_134_854n,
  },
  unichain: {
    key: "unichain" as const,
    id: 1301,
    name: "Unichain Sepolia",
    short: "Unichain",
    rpc: "https://unichain-sepolia-rpc.publicnode.com",
    walletRpc: "https://sepolia.unichain.org",
    explorer: "https://sepolia.uniscan.xyz",
    logRange: 45_000n,
    desk: "0xC332F0D4205865ad1C5D777d3Eeb6A062df8B71B",
    deployBlock: 69_096_416n,
  },
} as const;

export const lasna = {
  id: 5318007,
  name: "Reactive Lasna",
  rpc: "https://lasna-rpc.rnk.dev/",
  explorer: "https://lasna.reactscan.net",
  logRange: 9_000n,
  book: "0xB03e7032bF382a7281F24Beaa48f42Ef2287ED52",
  deployBlock: 9_529_687n,
} as const;

export const chainById = (id: number) => (id === chains.base.id ? chains.base : id === chains.unichain.id ? chains.unichain : null);

/** The sale the home page shows. Created on Unichain Sepolia, 2026-11-29 (docs/evidence/v1/). */
export const featuredSale = {
  saleId: "0x24a4882a95d53b61a8aaf75e93ea7ae3a23c9a7cf0843b43917b08c83ce3862b",
  fromBlock: { base: 65_138_562n, unichain: 69_097_157n, lasna: 9_530_367n },
} as const;

export const txUrl = (explorer: string, hash: string) => `${explorer}/tx/${hash}`;
export const addressUrl = (explorer: string, addr: string) => `${explorer}/address/${addr}`;
