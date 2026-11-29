// The public serial audit: rebuilds a sale's serials from the chains themselves, independent of the page.
// Lasna's decisions say which serial went to which bid; each desk's ERC-721 says which serials exist on that chain.
// The claim holds when every serial 1..sold was decided once and exists on exactly one chain, owned by its bidder.

import type { Hex } from "viem";
import { deskAbi } from "./abi";
import { chains, type ChainKey } from "./deployment";
import { clients, type SaleView } from "./read-sale";

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

export type SerialRow = {
  serial: number;
  decidedFor?: ChainKey;
  bidder?: Hex;
  decisions: number;
  voided: boolean;
  owner: Record<ChainKey, Hex | null>;
  ok: boolean;
  problem?: string;
};

export type Audit = {
  rows: SerialRow[];
  checks: { label: string; ok: boolean }[];
  pass: boolean;
  checkedAt: string;
};

async function owners(key: ChainKey, tokenIds: bigint[]): Promise<(Hex | null)[]> {
  const res = await clients[key].multicall({
    multicallAddress: MULTICALL3,
    allowFailure: true,
    contracts: tokenIds.map((id) => ({ address: chains[key].desk, abi: deskAbi, functionName: "ownerOf" as const, args: [id] })),
  });
  return res.map((r) => (r.status === "success" ? (r.result as Hex) : null));
}

export async function auditSale(view: SaleView): Promise<Audit> {
  const checkedAt = new Date().toISOString();
  // Look two serials past the count too: nothing may exist there.
  const upTo = Math.min(view.supply, view.sold + 2);
  const ids = Array.from({ length: upTo }, (_, i) => BigInt(view.saleNo) * 1_000_000n + BigInt(i + 1));
  const [onBase, onUni] = await Promise.all([owners("base", ids), owners("unichain", ids)]);

  const decisionCount = new Map<number, number>();
  for (const b of view.bids) if (b.decision?.filled) decisionCount.set(b.decision.serial, (decisionCount.get(b.decision.serial) ?? 0) + 1);

  const rows: SerialRow[] = ids.map((_, i) => {
    const serial = i + 1;
    const n = view.notes[i];
    const owner = { base: onBase[i], unichain: onUni[i] };
    const decisions = decisionCount.get(serial) ?? 0;
    const voided = n?.state === "voided";
    const minted = [owner.base, owner.unichain].filter(Boolean).length;
    let problem: string | undefined;
    if (serial > view.sold) {
      if (minted > 0) problem = "a lot exists past the number sold";
    } else if (decisions !== 1) problem = decisions === 0 ? "no decision found on Lasna" : "decided more than once";
    else if (minted > 1) problem = "minted on both chains";
    else if (voided && minted > 0) problem = "voided but minted";
    else if (!voided && n?.state === "settled" && minted === 0) problem = "settled but no lot exists";
    else if (minted === 1 && n?.chain && !owner[n.chain]) problem = "minted on the wrong chain";
    else if (minted === 1 && n?.chain && owner[n.chain]?.toLowerCase() !== n.bidder?.toLowerCase()) problem = "owner is not the bidder";
    return { serial, decidedFor: n?.chain, bidder: n?.bidder, decisions, voided, owner, ok: !problem, problem };
  });

  const sold = rows.filter((r) => r.serial <= view.sold);
  const settling = sold.filter((r) => !r.voided && !r.owner.base && !r.owner.unichain && !r.problem).length;
  const checks = [
    { label: `Lasna counts ${view.sold} sold; ${sold.filter((r) => r.decisions === 1).length} serials were decided exactly once`, ok: sold.every((r) => r.decisions === 1) },
    { label: "No serial exists on both chains", ok: rows.every((r) => !(r.owner.base && r.owner.unichain)) },
    { label: "Every lot belongs to the bidder Lasna decided for", ok: rows.every((r) => r.problem !== "owner is not the bidder" && r.problem !== "minted on the wrong chain") },
    { label: `No lot exists past serial ${view.sold}`, ok: rows.filter((r) => r.serial > view.sold).every((r) => r.ok) },
    { label: "Voided serials were never minted", ok: rows.every((r) => r.problem !== "voided but minted") },
  ];
  if (settling > 0) checks.push({ label: `${settling} decided serial${settling === 1 ? " is" : "s are"} still settling (not minted yet)`, ok: true });
  return { rows, checks, pass: rows.every((r) => r.ok) && checks.every((c) => c.ok), checkedAt };
}
