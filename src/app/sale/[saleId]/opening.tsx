"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BoardSkeleton } from "@/components/board-skeleton";
import { ChainMark } from "@/components/chain";
import { panel } from "@/components/panel";
import { Sheet } from "@/components/sheet";
import { deskAbi } from "@/lib/abi";
import { addressUrl, chains, type ChainKey } from "@/lib/deployment";
import { clients, type Note } from "@/lib/read-sale";

type DeskSale = { state: number; origin: boolean; supply: number };

/** Each desk's own record of the sale, read directly: it exists on the origin chain before Lasna has registered it. */
async function readDesks(saleId: string): Promise<Record<ChainKey, DeskSale | null>> {
  const one = async (k: ChainKey) => {
    try {
      const s = await clients[k].readContract({ address: chains[k].desk, abi: deskAbi, functionName: "sale", args: [BigInt(saleId)] });
      return { state: Number(s.state), origin: s.origin, supply: Number(s.p.supply) };
    } catch {
      return null;
    }
  };
  const [base, unichain] = await Promise.all([one("base"), one("unichain")]);
  return { base, unichain };
}

function lineFor(s: DeskSale | null, registered: boolean): string {
  if (!s) return "not answering, retrying";
  if (s.state === 2) return "open";
  if (s.state === 3) return "closed";
  // A desk is opened by Lasna's callback, so one open desk means Lasna has registered the sale.
  if (registered) return s.origin ? "created here; Reactive is opening it" : "Reactive is opening it here";
  return s.origin || s.state === 1 ? "created here, waiting for Reactive Lasna to register it" : "waiting for Reactive to open it here";
}

// Shown until Reactive Lasna has registered a just-created sale; refreshes into the live board when it has.
export function Opening({ saleId, retrying = false }: { saleId: string; retrying?: boolean }) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(0);
  const [desks, setDesks] = useState<Record<ChainKey, DeskSale | null> | null>(null);
  useEffect(() => {
    let live = true;
    const poll = async () => {
      const d = await readDesks(saleId);
      if (live) setDesks(d);
      const r = await fetch(`/api/sale/${saleId}`, { cache: "no-store" }).catch(() => null);
      if (r?.ok && live) router.refresh();
    };
    poll();
    const t = setInterval(() => {
      setSeconds((s) => s + 2);
      poll();
    }, 2000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [router, saleId]);

  const supply = desks?.base?.supply || desks?.unichain?.supply || 0;
  const notes: Note[] = Array.from({ length: Math.min(supply, 100) }, (_, i) => ({ serial: i + 1, state: "unsold" }));

  return (
    <>
      <h1 className="display text-h1">{retrying ? "Reading the sale" : "Opening your sale"}</h1>
      <p className="tnum mt-2 mb-6 max-w-[65ch] text-body text-text-muted" aria-live="polite">
        {retrying
          ? `A testnet RPC didn't answer. Trying again every two seconds · ${seconds} s`
          : `Reactive Lasna registers it, then opens it on both chains with the same numbers. Usually a few seconds · ${seconds} s so far`}
      </p>
      {supply === 0 ? (
        <BoardSkeleton label="Reading the sale from Base Sepolia and Unichain Sepolia…" />
      ) : (
        <div className={`max-w-[52rem] ${panel}`}>
          <ul className="grid gap-1 text-small" aria-label="The sale on each chain">
            {(["base", "unichain"] as const).map((k) => (
              <li key={k} className="flex min-h-9 flex-wrap items-center gap-x-2">
                <ChainMark k={k} />
                <a href={addressUrl(chains[k].explorer, chains[k].desk)} target="_blank" rel="noreferrer" className="font-semibold underline-offset-4 hover:underline">
                  {chains[k].name}
                </a>
                <span className={desks?.[k]?.state === 2 ? "text-text" : "text-text-muted"}>
                  {lineFor(desks?.[k] ?? null, desks?.base?.state === 2 || desks?.unichain?.state === 2)}
                </span>
              </li>
            ))}
          </ul>
          <p className="tnum mt-3 text-small text-text-muted">
            {supply.toLocaleString("en-US")} lots, none numbered to a buyer yet{supply > 100 ? "; the first 100 shown" : ""}.
          </p>
          <div className="-mx-2.5 mt-1">
            <Sheet notes={notes} fresh={new Set()} digits={Math.max(3, String(supply).length)} label="The sale's lots, all unsold" />
          </div>
        </div>
      )}
    </>
  );
}
