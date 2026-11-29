// Reads one sale's whole public state from the three chains. Every value comes from a contract read or a log;
// nothing is inferred except the latency arithmetic, which uses block timestamps.
// Returns plain JSON (bigints as decimal strings) so the server can render it and the client can poll it.

import { createPublicClient, http, type Hex, type Log, type PublicClient } from "viem";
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
  placedAt: number; // the desk's block.timestamp, from the event
  bidTx: Hex;
  decision?: { filled: boolean; serial: number; tx: Hex; at?: number };
  settlement?: { filled: boolean; serial: number; tx: Hex; at?: number };
  reclaimed?: { tx: Hex; at?: number };
  voided?: { serial: number; tx: Hex };
};

export type SaleView = {
  saleId: Hex;
  saleNo: number;
  supply: number;
  sold: number; // the book's count on Lasna
  closed: boolean;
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

type PlacedArgs = { bidId?: bigint; bidder?: Hex; paid?: bigint; placedAt?: bigint };
type SettledArgs = { bidId?: bigint; filled?: boolean; serial?: bigint };
type BidArgs = { bidId?: bigint; serial?: bigint };

export const clients = {
  base: createPublicClient({ transport: http(chains.base.rpc, { timeout: 12_000, retryCount: 2 }) }),
  unichain: createPublicClient({ transport: http(chains.unichain.rpc, { timeout: 12_000, retryCount: 2 }) }),
  lasna: createPublicClient({ transport: http(lasna.rpc, { timeout: 12_000, retryCount: 2 }) }),
} satisfies Record<string, PublicClient>;

// Block timestamps never change; keep them for the life of the process.
const blockTime = new Map<string, number>();
async function timeOf(client: PublicClient, key: string, block: bigint | null): Promise<number | undefined> {
  if (block === null) return undefined;
  const k = `${key}:${block}`;
  const hit = blockTime.get(k);
  if (hit !== undefined) return hit;
  const b = await client.getBlock({ blockNumber: block });
  const t = Number(b.timestamp);
  blockTime.set(k, t);
  return t;
}

/** getLogs in pages no wider than the RPC allows. */
async function pagedLogs<T extends Log>(
  fetchPage: (from: bigint, to: bigint) => Promise<T[]>,
  from: bigint,
  head: bigint,
  range: bigint,
): Promise<T[]> {
  const out: T[] = [];
  for (let f = from; f <= head; f += range) {
    const t = f + range - 1n < head ? f + range - 1n : head;
    out.push(...(await fetchPage(f, t)));
  }
  return out;
}

async function deskEvents(key: ChainKey, saleId: Hex, from: bigint, head: bigint) {
  const c = clients[key];
  const cfg = chains[key];
  const id = BigInt(saleId);
  const base = { address: cfg.desk, abi: deskAbi } as const;
  const page = <T extends Log>(f: (fromBlock: bigint, toBlock: bigint) => Promise<T[]>) =>
    pagedLogs(f, from, head, cfg.logRange);
  const [placed, settled, voided, reclaimed] = await Promise.all([
    page((fromBlock, toBlock) =>
      c.getContractEvents({ ...base, eventName: "BidPlaced", args: { saleId: id }, fromBlock, toBlock }),
    ),
    page((fromBlock, toBlock) =>
      c.getContractEvents({ ...base, eventName: "Settled", args: { saleId: id }, fromBlock, toBlock }),
    ),
    page((fromBlock, toBlock) =>
      c.getContractEvents({ ...base, eventName: "FillVoided", args: { saleId: id }, fromBlock, toBlock }),
    ),
    page((fromBlock, toBlock) =>
      c.getContractEvents({ ...base, eventName: "Reclaimed", args: { saleId: id }, fromBlock, toBlock }),
    ),
  ]);
  return { placed, settled, voided, reclaimed };
}

export async function readSale(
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
    const [headBase, headUni, headLasna] = await Promise.all([
      clients.base.getBlockNumber(),
      clients.unichain.getBlockNumber(),
      clients.lasna.getBlockNumber(),
    ]);
    const id = BigInt(saleId);
    const [saleBase, saleUni, book] = await Promise.all([
      clients.base.readContract({ address: chains.base.desk, abi: deskAbi, functionName: "sale", args: [id] }),
      clients.unichain.readContract({ address: chains.unichain.desk, abi: deskAbi, functionName: "sale", args: [id] }),
      clients.lasna.readContract({ address: lasna.book, abi: bookAbi, functionName: "books", args: [id] }),
    ]);
    const [supply, sold, saleNo, originChainId, closed] = book;
    if (saleNo === 0n) return { error: "This sale is not registered on Reactive Lasna.", readAt };
    const p = saleBase.saleNo !== 0n ? saleBase.p : saleUni.p;
    const seller = (saleBase.saleNo !== 0n ? saleBase.seller : saleUni.seller) as Hex;

    const [evBase, evUni, decisions] = await Promise.all([
      deskEvents("base", saleId, fromBlock.base, headBase),
      deskEvents("unichain", saleId, fromBlock.unichain, headUni),
      pagedLogs(
        (f, t) =>
          clients.lasna.getContractEvents({
            address: lasna.book,
            abi: bookAbi,
            eventName: "Decision",
            args: { saleId: id },
            fromBlock: f,
            toBlock: t,
          }),
        fromBlock.lasna,
        headLasna,
        lasna.logRange,
      ),
    ]);

    // One row per bid, keyed by chain + bidId.
    const rows = new Map<string, BidRow & { placedBlock: bigint | null }>();
    const keyOf = (chain: ChainKey, bidId: bigint) => `${chain}:${bidId}`;
    for (const [chain, ev] of [
      ["base", evBase],
      ["unichain", evUni],
    ] as const) {
      for (const l of ev.placed) {
        const a = l.args as PlacedArgs;
        rows.set(keyOf(chain, a.bidId!), {
          chain,
          bidId: a.bidId!.toString(),
          bidder: a.bidder! as Hex,
          paidWei: a.paid!.toString(),
          placedAt: Number(a.placedAt!),
          bidTx: l.transactionHash!,
          placedBlock: l.blockNumber,
        });
      }
    }
    const settleBlocks = new Map<string, bigint | null>();
    const reclaimBlocks = new Map<string, bigint | null>();
    for (const [chain, ev] of [
      ["base", evBase],
      ["unichain", evUni],
    ] as const) {
      for (const l of ev.settled) {
        const a = l.args as SettledArgs;
        const r = rows.get(keyOf(chain, a.bidId!));
        if (!r) continue;
        r.settlement = { filled: a.filled!, serial: Number(a.serial!), tx: l.transactionHash! };
        settleBlocks.set(keyOf(chain, a.bidId!), l.blockNumber);
      }
      for (const l of ev.reclaimed) {
        const a = l.args as BidArgs;
        const r = rows.get(keyOf(chain, a.bidId!));
        if (!r) continue;
        r.reclaimed = { tx: l.transactionHash! };
        reclaimBlocks.set(keyOf(chain, a.bidId!), l.blockNumber);
      }
      for (const l of ev.voided) {
        const a = l.args as BidArgs;
        const r = rows.get(keyOf(chain, a.bidId!));
        if (r) r.voided = { serial: Number(a.serial!), tx: l.transactionHash! };
      }
    }
    const decisionBlocks = new Map<string, bigint | null>();
    for (const l of decisions) {
      const chain: ChainKey | null =
        Number(l.args.chainId!) === chains.base.id ? "base" : Number(l.args.chainId!) === chains.unichain.id ? "unichain" : null;
      if (!chain) continue;
      const r = rows.get(keyOf(chain, l.args.bidId!));
      if (!r) continue;
      r.decision = { filled: l.args.filled!, serial: Number(l.args.serial!), tx: l.transactionHash! };
      decisionBlocks.set(keyOf(chain, l.args.bidId!), l.blockNumber);
    }

    // Timestamps for the most recent rows only (latency is what the table shows; older rows keep their links).
    const ordered = [...rows.values()].sort((a, b) => b.placedAt - a.placedAt || Number(b.bidId) - Number(a.bidId));
    await Promise.all(
      ordered.slice(0, 24).map(async (r) => {
        const k = keyOf(r.chain, BigInt(r.bidId));
        const c = clients[r.chain];
        if (r.settlement) r.settlement.at = await timeOf(c, r.chain, settleBlocks.get(k) ?? null);
        if (r.reclaimed) r.reclaimed.at = await timeOf(c, r.chain, reclaimBlocks.get(k) ?? null);
        if (r.decision) r.decision.at = await timeOf(clients.lasna, "lasna", decisionBlocks.get(k) ?? null);
      }),
    );

    // The sheet: one note per serial. A serial is decided on Lasna first, then settled (minted) on one chain.
    const total = Number(supply);
    const notes: Note[] = Array.from({ length: total }, (_, i) => ({ serial: i + 1, state: "unsold" as NoteState }));
    for (const r of ordered) {
      if (!r.decision?.filled) continue;
      const n = notes[r.decision.serial - 1];
      if (!n) continue;
      n.chain = r.chain;
      n.bidder = r.bidder;
      n.bidId = r.bidId;
      n.decisionTx = r.decision.tx;
      n.state = r.voided ? "voided" : r.settlement?.filled ? "settled" : "decided";
      if (r.settlement?.filled) {
        n.settleTx = r.settlement.tx;
        n.tokenId = (saleNo * 1_000_000n + BigInt(r.settlement.serial)).toString();
      }
    }

    const counts = { base: 0, unichain: 0, refunded: 0, inFlight: 0, reclaimed: 0 };
    for (const r of ordered) {
      if (r.settlement?.filled) counts[r.chain]++;
      else if (r.settlement && !r.settlement.filled) counts.refunded++;
      else if (r.reclaimed) counts.reclaimed++;
      else counts.inFlight++;
    }

    return {
      saleId,
      saleNo: Number(saleNo),
      supply: total,
      sold: Number(sold),
      closed,
      originChainId: Number(originChainId),
      seller,
      params: {
        startPrice: p.startPrice.toString(),
        floorPrice: p.floorPrice.toString(),
        decayPerSecond: p.decayPerSecond.toString(),
        startTime: Number(p.startTime),
        reclaimAfter: Number(p.reclaimAfter),
      },
      state: { base: SALE_STATE[saleBase.state] ?? "none", unichain: SALE_STATE[saleUni.state] ?? "none" },
      notes,
      bids: ordered.slice(0, bidLimit).map((r) => {
        const { placedBlock, ...row } = r;
        void placedBlock;
        return row;
      }),
      counts,
      readAt,
      heads: { base: headBase.toString(), unichain: headUni.toString(), lasna: headLasna.toString() },
    };
  } catch (e) {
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
