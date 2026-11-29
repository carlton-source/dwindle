"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseEther, type Hex } from "viem";
import { chains, type ChainKey } from "@/lib/deployment";
import { eth } from "@/lib/format";
import { connect, sendCreateSale, switchTo, waitForSale, WalletError } from "@/lib/wallet";

/** The sale opens the second it is created. */
const nowSeconds = () => BigInt(Math.floor(Date.now() / 1000));

const field = "mt-1.5 w-full rounded-md border border-border bg-surface-raised px-3 py-2.5 text-body num";

export function CreateForm() {
  const router = useRouter();
  const [chain, setChain] = useState<ChainKey>("base");
  const [supply, setSupply] = useState("50");
  const [start, setStart] = useState("0.002");
  const [floor, setFloor] = useState("0.0002");
  const [hours, setHours] = useState("24");
  const [reclaim, setReclaim] = useState("10");
  const [status, setStatus] = useState<{ kind: "idle" | "working" | "error"; text?: string }>({ kind: "idle" });

  let parsed: { supply: bigint; startPrice: bigint; floorPrice: bigint; decay: bigint; reclaimAfter: bigint } | null = null;
  let invalid = "";
  try {
    const s = BigInt(supply);
    const sp = parseEther(start);
    const fp = parseEther(floor);
    const secs = BigInt(Math.round(Number(hours) * 3600));
    const r = BigInt(Math.round(Number(reclaim) * 60));
    if (s < 1n || s > 1_000_000n) invalid = "Supply is between 1 and 1,000,000 lots.";
    else if (fp <= 0n) invalid = "The floor price must be above zero.";
    else if (sp < fp) invalid = "The start price can't be below the floor.";
    else if (secs < 60n) invalid = "Let the price fall over at least a minute.";
    else if (r < 300n || r > 86_400n) invalid = "The reclaim window is between 5 minutes and 24 hours.";
    else {
      const decay = sp === fp ? 1n : (sp - fp) / secs || 1n;
      parsed = { supply: s, startPrice: sp, floorPrice: fp, decay, reclaimAfter: r };
    }
  } catch {
    invalid = "Use plain numbers: whole lots, prices in ETH, hours and minutes.";
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;
    try {
      setStatus({ kind: "working", text: "Waiting for your wallet…" });
      const from: Hex = await connect();
      await switchTo(chain);
      setStatus({ kind: "working", text: "Confirm the sale in your wallet…" });
      const hash = await sendCreateSale(chain, from, {
        supply: parsed.supply,
        startPrice: parsed.startPrice,
        floorPrice: parsed.floorPrice,
        decayPerSecond: parsed.decay,
        startTime: nowSeconds(),
        reclaimAfter: parsed.reclaimAfter,
      });
      setStatus({ kind: "working", text: `Sent. Waiting for ${chains[chain].name}…` });
      const saleId = await waitForSale(chain, hash);
      router.push(`/sale/${saleId}`);
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof WalletError ? err.message : "Something failed before the sale was created. Nothing was sent; try again." });
    }
  };

  const busy = status.kind === "working";
  return (
    <form onSubmit={submit} className="mt-6 grid max-w-[40rem] gap-5 rounded-lg border border-divider bg-surface-raised/80 p-4 sm:p-6">
      <fieldset disabled={busy}>
        <legend className="text-body font-semibold">Create it on</legend>
        <p className="text-small text-text-muted">Reactive opens it on the other chain with the same numbers.</p>
        <div className="mt-2 grid grid-cols-2 overflow-hidden rounded-md border border-border">
          {(["base", "unichain"] as const).map((k) => (
            <label key={k} className={`flex min-h-11 cursor-pointer items-center justify-center px-2 text-small font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${chain === k ? "bg-surface-ink text-text-on-ink" : "hover:bg-surface"}`}>
              <input type="radio" name="chain" value={k} checked={chain === k} onChange={() => setChain(k)} className="sr-only" />
              {chains[k].name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="text-body font-semibold">Lots in the sale<input className={field} inputMode="numeric" value={supply} onChange={(e) => setSupply(e.target.value)} disabled={busy} /></label>
        <label className="text-body font-semibold">Reclaim window (minutes)<input className={field} inputMode="numeric" value={reclaim} onChange={(e) => setReclaim(e.target.value)} disabled={busy} /></label>
        <label className="text-body font-semibold">Start price (ETH)<input className={field} inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} disabled={busy} /></label>
        <label className="text-body font-semibold">Floor price (ETH)<input className={field} inputMode="decimal" value={floor} onChange={(e) => setFloor(e.target.value)} disabled={busy} /></label>
        <label className="text-body font-semibold sm:col-span-2">Hours to reach the floor<input className={field} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} disabled={busy} /></label>
      </div>
      <p className="text-body text-text-muted lg:text-small" aria-live="polite">
        {parsed ? (
          <>The price starts at <span className="num text-text">{eth(parsed.startPrice, 6)} ETH</span> the second it opens and falls <span className="num text-text">{eth(parsed.decay, 9)} ETH</span> every second until <span className="num text-text">{eth(parsed.floorPrice, 6)} ETH</span>. One count on Reactive Lasna covers both chains: never more than <span className="num text-text">{parsed.supply.toString()}</span> lots.</>
        ) : (
          <span className="text-danger">{invalid}</span>
        )}
      </p>
      <button type="submit" disabled={!parsed || busy} className="min-h-12 rounded-md bg-accent px-4 text-body font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-accent-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? status.text : `Create the sale on ${chains[chain].name}`}
      </button>
      {status.kind === "error" && <p role="alert" className="rounded-md border border-danger/40 px-3 py-2 text-small text-danger">{status.text}</p>}
      <p className="text-small text-text-muted">Testnet only. Creating a sale costs only gas; you&apos;re the seller and can withdraw proceeds on each chain.</p>
    </form>
  );
}
