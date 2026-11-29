// Where Dwindle v2 lives. Source of truth: docs/evidence/v2/deployment.json (E-11) and docs/CONTEXT.md.
// v1 (E-8) and the spike (E-2) stay deployed as evidence; this app reads v2.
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
    // Recent settlement logs only (D-014): publicnode keeps Base logs; ~50 min of 200 ms blocks.
    recentRpc: "https://base-sepolia-rpc.publicnode.com",
    recentBlocks: 15_000n,
    recentRange: 15_000n,
    desk: "0x723eD1731767F151cF83d1fd090CbCA18d03DDc3",
    deployBlock: 65_145_361n,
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
    // publicnode prunes Unichain logs within hours (E-14); Unichain's own RPC keeps them, 1,000 blocks per call.
    recentRpc: "https://sepolia.unichain.org",
    recentBlocks: 3_000n,
    recentRange: 1_000n,
    desk: "0x723eD1731767F151cF83d1fd090CbCA18d03DDc3",
    deployBlock: 69_098_517n,
  },
} as const;

export const lasna = {
  id: 5318007,
  name: "Reactive Lasna",
  rpc: "https://lasna-rpc.rnk.dev/",
  explorer: "https://lasna.reactscan.net",
  logRange: 9_000n,
  book: "0x9074B3BBfBF845f1Bd8083abaAdf3620B9292482",
  deployBlock: 9_531_639n,
} as const;

export const chainById = (id: number) => (id === chains.base.id ? chains.base : id === chains.unichain.id ? chains.unichain : null);

/** The sale the home page shows: Sale No. 5 on v2, created on Base Sepolia 2026-11-29 (tx 0xaf814eb5…5394). */
export const featuredSale = {
  saleId: "0xc07679ca5063f0d4a82a47aeb1b615729a661a87bca205fa39fabbc59b26225e",
  fromBlock: { base: 65_150_186n, unichain: 69_099_478n, lasna: 9_532_526n },
} as const;

export const txUrl = (explorer: string, hash: string) => `${explorer}/tx/${hash}`;
export const lotUrl = (explorer: string, desk: string, tokenId: string) => `${explorer}/nft/${desk}/${tokenId}`;
export const addressUrl = (explorer: string, addr: string) => `${explorer}/address/${addr}`;
