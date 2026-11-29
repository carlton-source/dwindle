import type { Hex } from "viem";

// Two real bids from Sale No. 3 (10 lots; sold out in one burst of 30 bids from the project's own wallets).
// Every hash is a confirmed transaction. `at` is that chain's own block timestamp (UTC seconds); chains' clocks differ
// by up to a second, so times are only ever compared within one chain. `block` is the block on that chain.
// Source: docs/evidence/v2/burst-2026-11-29T11-30-01Z.json (bids, settlements) and Lasna's Decision log for the sale
// (decision transactions and their block times), read 2026-11-29.

export const exampleSale = {
  saleNo: 3,
  saleId: "0xe260a9e4c2a075b3833d52142417d79e58850440d7a74e86dc681837b490990a" as Hex,
  supply: 10,
  bidsFired: 30,
  record: "docs/evidence/v2/burst-2026-11-29T11-30-01Z.md",
};

export type RouteStep = { at: number; block: number; tx: Hex };
export type Route = {
  chain: "base" | "unichain";
  bidId: number;
  paidWei: string;
  serial: number; // 0: refunded
  placed: RouteStep; // on the bid's chain
  decided: RouteStep; // on Reactive Lasna
  settled: RouteStep; // back on the bid's chain
};

/** The last lot: Unichain bid 33 became No. 010, the count's tenth and final serial. */
export const winning: Route = {
  chain: "unichain",
  bidId: 33,
  paidWei: "99985000000000",
  serial: 10,
  placed: { at: 1795951767, block: 69_099_339, tx: "0xf2d68d8602520231c7113ea71990a7338ab48b21b3b5749375d6a5f46bdfcc21" },
  decided: { at: 1795951766, block: 9_532_398, tx: "0x693af62803b8f48b86c0a241afb1275a78cd41803c720864f1cb2e62d99264c8" },
  settled: { at: 1795951771, block: 69_099_343, tx: "0xca4bce7076cbd32fe3f325bf0e1b7bc27506809d42b426789241876c4a157733" },
};

/** Decided one Lasna block after it: Base bid 24 found the count full and was refunded on Base. */
export const losing: Route = {
  chain: "base",
  bidId: 24,
  paidWei: "99984000000000",
  serial: 0,
  placed: { at: 1795951768, block: 65_149_496, tx: "0x6774f01438e7aa660f426ad2f160790ac3fb19362365707d8ad153818feb8737" },
  decided: { at: 1795951767, block: 9_532_399, tx: "0x234c610f0a9f9c1147e9d87d019984dbc627d6bc7b9b2ed0249fb7c6541de1f3" },
  settled: { at: 1795951769, block: 65_149_501, tx: "0x13e9134f806963e72987166fb742fb41a28a562bdd3214eb1098015ced82515f" },
};

/** The live reclaim (E-13): a bid left undecided by a stalled book, taken back by its bidder on Base Sepolia. */
export const reclaimTx: Hex = "0xe06af0135e4276cff7daec46f3e3d727b3bbad19277d06a6b303c43fa1783eba";

/** Source links are pinned to a commit, so the line numbers stay true. */
export const repo = "https://github.com/carlton-source/dwindle";
export const pinned = `${repo}/blob/ea6624a42e44c3f6cae733544b5d08f510084ddf`;
