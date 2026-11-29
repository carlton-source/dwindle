// Reads one sale's public state from the three chains. Every value comes from a contract read or a log.
//
// Sources (D-014): Reactive Lasna's Decision log is the complete record of every bid (chain, bid id, serial, the
// original bid's tx hash); Lasna keeps full log history. Each desk's current state (bids(), sale()) comes from
// contract reads, which need no history. L2 logs are read only for a recent window, for settlement hashes and
// timings: public Unichain Sepolia RPCs either prune old logs or cap ranges at 1,000 blocks.
// Returns plain JSON (bigints as decimal strings) so the server can render it and the client can poll it.

import { createPublicClient, fallback, http, toHex, type Hex, type Log, type PublicClient } from "viem";
import { bookAbi, deskAbi, SALE_STATE } from "./abi";
import { chains, lasna, type ChainKey } from "./deployment";

export type NoteState = "unsold" | "decided" | "settled" | "voided";

export type Note = {
  serial: number;
  state: NoteState;
  chain?: ChainKey;
  bidder?: Hex;
  bidId?: string;
  decisionTx?: Hex;
  settleTx?: Hex;
  tokenId?: string;
};

export type BidRow = {
  chain: ChainKey;
  bidId: string;
  bidder: Hex;
  paidWei: string;
  placedAt: number; // the desk's block.timestamp
  bidTx?: Hex;
  decision?: { filled: boolean; serial: number; tx: Hex; at?: number };
  settlement?: { filled: boolean; serial: number; tx?: Hex; at?: number };
  reclaimed?: { tx?: Hex };
  voided?: { serial: number };
};

export type SaleView = {
  saleId: Hex;
  saleNo: number;
  supply: number;
  sold: number; // the book's count on Lasna, never below what the desks have already settled (see catchingUp)
  closed: boolean;
  catchingUp: boolean; // a desk has settled a fill whose decision this read of Lasna doesn't include yet
  originChainId: number;
  seller: Hex;
  params: {
    startPrice: string;
    floorPrice: string;
    decayPerSecond: string;
    startTime: number;
    reclaimAfter: number;
  };
  state: Record<ChainKey, (typeof SALE_STATE)[number]>;
  notes: Note[];
  bids: BidRow[]; // newest first
  counts: { base: number; unichain: number; refunded: number; inFlight: number; reclaimed: number };
  readAt: string;
  heads: { base: string; unichain: string; lasna: string };
};

export type ReadError = { error: string; readAt: string };

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;
const BID_STATE = ["none", "open", "filled", "refunded", "reclaimed"] as const;

const opts = { timeout: 12_000, retryCount: 3, retryDelay: 300 } as const;
// Each L2 read falls back to the chain's own RPC when publicnode errors (state reads only; logs use `recent`).
export const clients = {
  base: createPublicClient({ transport: fallback([http(chains.base.rpc, opts), http(chains.base.walletRpc, opts)]) }),
  unichain: createPublicClient({ transport: fallback([http(chains.unichain.rpc, opts), http(chains.unichain.walletRpc, opts)]) }),
  lasna: createPublicClient({ transport: http(lasna.rpc, opts) }),
} satisfies Record<string, PublicClient>;
const recent = {
  base: createPublicClient({ transport: http(chains.base.recentRpc, opts) }),
  unichain: createPublicClient({ transport: http(chains.unichain.recentRpc, opts) }),
} satisfies Record<ChainKey, PublicClient>;

// Block timestamps never change; keep them for the life of the process.
const blockTime = new Map<string, number>();
async function timeOf(client: PublicClient, key: string, block: bigint | null | undefined): Promise<number | undefined> {
  if (block === null || block === undefined) return undefined;
  const k = `${key}:${block}`;
  const hit = blockTime.get(k);
  if (hit !== undefined) return hit;
  const t = Number((await client.getBlock({ blockNumber: block })).timestamp);
  blockTime.set(k, t);
  return t;
}

async function pagedLogs<T extends Log>(fetchPage: (from: bigint, to: bigint) => Promise<T[]>, from: bigint, head: bigint, range: bigint) {
  const out: T[] = [];
  for (let f = from; f <= head; f += range) {
    const t = f + range - 1n < head ? f + range - 1n : head;
    out.push(...(await fetchPage(f, t)));
  }
  return out;
}

type DecisionArgs = { chainId?: bigint; bidId?: bigint; filled?: boolean; serial?: bigint; originBlock?: bigint; originTxHash?: bigint };
type SettledArgs = { bidId?: bigint; filled?: boolean; serial?: bigint };
type BidArgs = { bidId?: bigint };

/** Settlement, reclaim and recent bid logs for one desk, over the recent window only. */
// Log history never changes, so reads are incremental: each (source, sale) keeps the logs it has already fetched and
// the last block it covered, and the next read asks only for newer blocks. On a warm server a 2 s poll costs one
// small getLogs per source instead of a full rescan (public RPCs rate-limit: sepolia.unichain.org returned 429s).
type Cached = { to: bigint; items: Log[] };
const logCache = new Map<string, Cached>();
async function incremental<T extends Log>(
  key: string,
  from: bigint,
  head: bigint,
  range: bigint,
  fetchPage: (a: bigint, b: bigint) => Promise<T[]>,
  keepFrom?: bigint,
): Promise<T[]> {
  const c = logCache.get(key);
  const reuse = c && c.to >= from && c.to <= head;
  const start = reuse ? c.to + 1n : from;
  const fresh = start <= head ? await pagedLogs(fetchPage, start, head, range) : [];
  let items = (reuse ? (c.items as T[]) : []).concat(fresh);
  if (keepFrom !== undefined) items = items.filter((l) => (l.blockNumber ?? 0n) >= keepFrom);
  logCache.set(key, { to: head, items });
  return items;
}

/** Settlement, reclaim and bid-placed logs for one desk over the recent window, in one getLogs per page. */
async function recentDesk(key: ChainKey, saleId: bigint, head: bigint) {
  const c = recent[key];
  const cfg = chains[key];
  const from = head > cfg.recentBlocks ? head - cfg.recentBlocks : 0n;
  const events = deskAbi.filter(
    (x) => x.type === "event" && (x.name === "Settled" || x.name === "Reclaimed" || x.name === "BidPlaced"),
  ) as unknown as Parameters<typeof c.getLogs>[0] extends infer P ? (P extends { events?: infer E } ? E : never) : never;
  const logs = await incremental(
    `recent:${key}`,
    from,
    head,
    cfg.recentRange,
    (a, b) => c.getLogs({ address: cfg.desk, events, fromBlock: a, toBlock: b }) as Promise<Log[]>,
    from,
  );
  const mine = logs.filter((l) => (l as unknown as { args?: { saleId?: bigint } }).args?.saleId === saleId);
  const named = (n: string) => mine.filter((l) => (l as unknown as { eventName?: string }).eventName === n) as (Log & { args: Record<string, unknown> })[];
  return { settled: named("Settled"), reclaimed: named("Reclaimed"), placed: named("BidPlaced") };
}

const empty = { settled: [], reclaimed: [], placed: [] } as Awaited<ReturnType<typeof recentDesk>>;

// One read per sale at a time, shared by every caller for 0.75 s: ten open tabs cost one read.
const inflight = new Map<string, { at: number; p: Promise<SaleView | ReadError> }>();

export function readSale(
  saleId: Hex,
  fromBlock: { base: bigint; unichain: bigint; lasna: bigint } = {
    base: chains.base.deployBlock,
    unichain: chains.unichain.deployBlock,
    lasna: lasna.deployBlock,
  },
  bidLimit = 50,
): Promise<SaleView | ReadError> {
  const key = `${saleId.toLowerCase()}:${bidLimit}`;
  const hit = inflight.get(key);
  if (hit && Date.now() - hit.at < 750) return hit.p;
  const p = readSaleNow(saleId, fromBlock, bidLimit);
  inflight.set(key, { at: Date.now(), p });
  return p;
}

async function readSaleNow(
  saleId: Hex,
  fromBlock: { base: bigint; unichain: bigint; lasna: bigint } = {
    base: chains.base.deployBlock,
    unichain: chains.unichain.deployBlock,
    lasna: lasna.deployBlock,
  },
  bidLimit = 50,
): Promise<SaleView | ReadError> {
  const readAt = new Date().toISOString();
  try {
    const id = BigInt(saleId);
    const [headBase, headUni, headLasna, recentHeadBase, recentHeadUni] = await Promise.all([
      clients.base.getBlockNumber(),
      clients.unichain.getBlockNumber(),
      clients.lasna.getBlockNumber(),
      recent.base.getBlockNumber(),
      recent.unichain.getBlockNumber(),
    ]);
    // Count and decisions are read at the same Lasna block, two behind head so its logs are indexed: they can't disagree.
    const pinned = headLasna > 2n ? headLasna - 2n : headLasna;
    // Each desk's state and its recent logs are read at one block (the lower of the two RPCs' heads), so a bid that
    // reads as settled always has its Settled log, and with it the serial, in the same read.
    const at = {
      base: headBase < recentHeadBase ? headBase : recentHeadBase,
      unichain: headUni < recentHeadUni ? headUni : recentHeadUni,
    };
    const [saleBase, saleUni, book, nextBase, nextUni] = await Promise.all([
      clients.base.readContract({ address: chains.base.desk, abi: deskAbi, functionName: "sale", args: [id], blockNumber: at.base }),
      clients.unichain.readContract({ address: chains.unichain.desk, abi: deskAbi, functionName: "sale", args: [id], blockNumber: at.unichain }),
      clients.lasna.readContract({ address: lasna.book, abi: bookAbi, functionName: "books", args: [id], blockNumber: pinned }),
      clients.base.readContract({ address: chains.base.desk, abi: deskAbi, functionName: "nextBidId", blockNumber: at.base }),
      clients.unichain.readContract({ address: chains.unichain.desk, abi: deskAbi, functionName: "nextBidId", blockNumber: at.unichain }),
    ]);
    const [supply, sold, saleNo, originChainId, closed] = book;
    if (saleNo === 0n) return { error: "This sale is not registered on Reactive Lasna.", readAt };
    const p = saleBase.saleNo !== 0n ? saleBase.p : saleUni.p;
    const seller = (saleBase.saleNo !== 0n ? saleBase.seller : saleUni.seller) as Hex;

    // 1. Every decision for this sale, from Lasna (complete history).
    const decisions = await incremental(
      `decisions:${saleId.toLowerCase()}`,
      fromBlock.lasna,
      pinned,
      lasna.logRange,
      (f, t) => clients.lasna.getContractEvents({ address: lasna.book, abi: bookAbi, eventName: "Decision", args: { saleId: id }, fromBlock: f, toBlock: t }),
    );
    const keyOf = (chain: ChainKey, bidId: bigint | string) => `${chain}:${bidId}`;
    const chainOf = (cid: bigint): ChainKey | null =>
      Number(cid) === chains.base.id ? "base" : Number(cid) === chains.unichain.id ? "unichain" : null;

    type Row = BidRow & { decisionBlock?: bigint | null; settleBlock?: bigint | null };
    const rows = new Map<string, Row>();
    const ids: Record<ChainKey, Set<bigint>> = { base: new Set(), unichain: new Set() };
    for (const l of decisions) {
      const a = l.args as DecisionArgs;
      const chain = chainOf(a.chainId!);
      if (!chain) continue;
      ids[chain].add(a.bidId!);
      rows.set(keyOf(chain, a.bidId!), {
        chain,
        bidId: a.bidId!.toString(),
        bidder: "0x0000000000000000000000000000000000000000",
        paidWei: "0",
        placedAt: 0,
        bidTx: toHex(a.originTxHash!, { size: 32 }),
        decision: { filled: a.filled!, serial: Number(a.serial!), tx: l.transactionHash! },
        decisionBlock: l.blockNumber,
      });
    }

    // 2. Recent logs: settlement hashes/times, and bids placed but not yet decided.
    // Recent logs only add settlement hashes and timings: if a rate-limited RPC refuses, the read still succeeds.
    const settle = (k: ChainKey, h: bigint) =>
      recentDesk(k, id, h).catch((e) => {
        console.error("recent logs unavailable", k, (e as Error).message.split("\n")[0]);
        return empty;
      });
    const [recBase, recUni] = await Promise.all([settle("base", at.base), settle("unichain", at.unichain)]);
    const rec = { base: recBase, unichain: recUni };
    for (const chain of ["base", "unichain"] as const) for (const l of rec[chain].placed) ids[chain].add((l.args as BidArgs).bidId!);
    // Bids newer than the last decision may still be in flight; include the desk's newest ids for this sale.
    const next = { base: nextBase, unichain: nextUni };
    for (const chain of ["base", "unichain"] as const) {
      const maxKnown = [...ids[chain]].reduce((m, x) => (x > m ? x : m), 0n);
      for (let b = maxKnown + 1n; b <= next[chain] && b <= maxKnown + 40n; b++) ids[chain].add(b);
    }

    // 3. Current state of every bid, by contract read.
    for (const chain of ["base", "unichain"] as const) {
      const list = [...ids[chain]];
      if (list.length === 0) continue;
      const res = await clients[chain].multicall({
        multicallAddress: MULTICALL3,
        blockNumber: at[chain],
        allowFailure: true,
        contracts: list.map((b) => ({ address: chains[chain].desk, abi: deskAbi, functionName: "bids" as const, args: [b] })),
      });
      list.forEach((b, i) => {
        const r = res[i];
        if (r.status !== "success") return;
        const [bidder, bidSale, paid, placedAt, st] = r.result as readonly [Hex, bigint, bigint, bigint, number];
        if (bidSale !== id) return;
        const k = keyOf(chain, b);
        const row: Row = rows.get(k) ?? { chain, bidId: b.toString(), bidder, paidWei: "0", placedAt: 0 };
        row.bidder = bidder;
        row.paidWei = paid.toString();
        row.placedAt = Number(placedAt);
        const state = BID_STATE[st] ?? "none";
        if (state === "filled" || state === "refunded") {
          row.settlement = { filled: state === "filled", serial: state === "filled" ? (row.decision?.serial ?? 0) : 0 };
        } else if (state === "reclaimed") {
          row.reclaimed = {};
          if (row.decision?.filled) row.voided = { serial: row.decision.serial };
        }
        rows.set(k, row);
      });
    }
    for (const chain of ["base", "unichain"] as const) {
      for (const l of rec[chain].placed) {
        const r = rows.get(keyOf(chain, (l.args as BidArgs).bidId!));
        if (r && !r.bidTx) r.bidTx = l.transactionHash!;
      }
      for (const l of rec[chain].settled) {
        const a = l.args as SettledArgs;
        const r = rows.get(keyOf(chain, a.bidId!));
        if (r?.settlement) {
          r.settlement.tx = l.transactionHash!;
          r.settleBlock = l.blockNumber;
          if (a.filled && !r.settlement.serial) r.settlement.serial = Number(a.serial!);
        }
      }
      for (const l of rec[chain].reclaimed) {
        const r = rows.get(keyOf(chain, (l.args as BidArgs).bidId!));
        if (r?.reclaimed) r.reclaimed.tx = l.transactionHash!;
      }
    }

    // 4. Timestamps for the newest rows (latency is what the page shows for them).
    const ordered = [...rows.values()]
      .filter((r) => r.placedAt > 0)
      .sort((a, b) => b.placedAt - a.placedAt || Number(b.bidId) - Number(a.bidId));
    await Promise.all(
      ordered.slice(0, 16).map(async (r) => {
        if (r.settlement && r.settleBlock) r.settlement.at = await timeOf(recent[r.chain], r.chain, r.settleBlock);
        if (r.decision) r.decision.at = await timeOf(clients.lasna, "lasna", r.decisionBlock);
      }),
    );

    // 5. The sheet: one note per serial.
    const total = Number(supply);
    const notes: Note[] = Array.from({ length: total }, (_, i) => ({ serial: i + 1, state: "unsold" as NoteState }));
    // A note is taken by Lasna's decision, or by its settlement when the desk is ahead of this read of Lasna.
    let maxSerial = 0;
    for (const r of ordered) {
      const s = r.decision?.filled ? r.decision.serial : r.settlement?.filled ? r.settlement.serial : 0;
      const n = s > 0 ? notes[s - 1] : undefined;
      if (!n) continue;
      maxSerial = Math.max(maxSerial, s);
      n.chain = r.chain;
      n.bidder = r.bidder;
      n.bidId = r.bidId;
      n.decisionTx = r.decision?.tx;
      n.state = r.voided ? "voided" : r.settlement?.filled ? "settled" : "decided";
      if (r.settlement?.filled) {
        n.settleTx = r.settlement.tx;
        n.tokenId = (saleNo * 1_000_000n + BigInt(s)).toString();
      }
    }

    const counts = { base: 0, unichain: 0, refunded: 0, inFlight: 0, reclaimed: 0 };
    for (const r of ordered) {
      if (r.settlement?.filled) counts[r.chain]++;
      else if (r.settlement) counts.refunded++;
      else if (r.reclaimed) counts.reclaimed++;
      else counts.inFlight++;
    }
    // Serials are handed out 1, 2, 3… by the one count, so a settled serial s means Lasna had sold at least s. Showing
    // the lower Lasna figure beside it would look like the desks sold more than the count; show the proven floor.
    const lasnaSold = Number(sold);
    const state = { base: SALE_STATE[saleBase.state] ?? "none", unichain: SALE_STATE[saleUni.state] ?? "none" };
    // A desk is closed only by the book, at sell-out: a closed desk proves the count is full, even before this read
    // of Lasna or the settlements show it.
    const soldOut = closed || state.base === "closed" || state.unichain === "closed";
    const shownSold = soldOut ? total : Math.min(total, Math.max(lasnaSold, maxSerial, counts.base + counts.unichain));

    return {
      saleId,
      saleNo: Number(saleNo),
      supply: total,
      sold: shownSold,
      closed: soldOut || shownSold >= total,
      catchingUp: shownSold > lasnaSold,
      originChainId: Number(originChainId),
      seller,
      params: {
        startPrice: p.startPrice.toString(),
        floorPrice: p.floorPrice.toString(),
        decayPerSecond: p.decayPerSecond.toString(),
        startTime: Number(p.startTime),
        reclaimAfter: Number(p.reclaimAfter),
      },
      state,
      notes,
      bids: ordered.slice(0, bidLimit).map((r) => {
        const { decisionBlock, settleBlock, ...row } = r;
        void decisionBlock;
        void settleBlock;
        return row;
      }),
      counts,
      readAt,
      heads: { base: at.base.toString(), unichain: at.unichain.toString(), lasna: pinned.toString() },
    };
  } catch (e) {
    const err = e as { shortMessage?: string; details?: string; url?: string; message?: string };
    console.error("readSale failed", saleId, err.url ?? "", err.shortMessage ?? "", err.details ?? "", (err.message ?? "").split("\n").slice(0, 6).join(" | "));
    return { error: e instanceof Error ? e.message.split("\n")[0] : String(e), readAt };
  }
}

/** The Dutch price at unix second `t`, identical to DwindlePrice.priceAtTime on chain. */
export function priceAt(p: SaleView["params"], t: number): bigint {
  const start = BigInt(p.startPrice);
  const floor = BigInt(p.floorPrice);
  const decay = BigInt(p.decayPerSecond);
  if (t <= p.startTime) return start;
  const elapsed = BigInt(t - p.startTime);
  const drop = start - floor;
  if (elapsed >= drop / decay + 1n) return floor;
  const fall = elapsed * decay;
  return fall >= drop ? floor : start - fall;
}
