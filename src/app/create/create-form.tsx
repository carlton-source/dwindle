"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { formatUnits, parseEther, type Hex } from "viem";
import { ChainPicker } from "@/components/chain";
import { panel } from "@/components/panel";
import { Sheet } from "@/components/sheet";
import { chains, type ChainKey } from "@/lib/deployment";
import type { Note } from "@/lib/read-sale";
import { connect, sendCreateSale, switchTo, waitForSale, WalletError } from "@/lib/wallet";

/** The sale opens the second it is created. */
const nowSeconds = () => BigInt(Math.floor(Date.now() / 1000));
const sig = (wei: bigint) => new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 }).format(Number(formatUnits(wei, 18)));

type Field = "supply" | "start" | "floor" | "hours" | "reclaim";

function validate(v: Record<Field, string>) {
  const errors: Partial<Record<Field, string>> = {};
  const isInt = (s: string) => /^\d+$/.test(s.trim());
  const isNum = (s: string) => /^\d*\.?\d+$/.test(s.trim());
  if (!isInt(v.supply) || BigInt(v.supply) < 1n || BigInt(v.supply) > 1_000_000n) errors.supply = "A whole number of lots, 1 to 1,000,000.";
  if (!isNum(v.start)) errors.start = "A price in ETH, like 0.002.";
  if (!isNum(v.floor)) errors.floor = "A price in ETH, like 0.0002.";
  if (!isNum(v.hours) || Number(v.hours) * 3600 < 60) errors.hours = "At least a minute: 0.02 hours or more.";
  if (!isNum(v.reclaim) || Number(v.reclaim) < 5 || Number(v.reclaim) > 1440) errors.reclaim = "Between 5 minutes and 24 hours (1,440).";
  if (!errors.start && !errors.floor) {
    const sp = parseEther(v.start.trim());
    const fp = parseEther(v.floor.trim());
    if (fp <= 0n) errors.floor = "The floor must be above zero.";
    else if (sp < fp) {
      errors.start = "The start price can't be below the floor.";
      errors.floor = "The floor can't be above the start price.";
    }
  }
  if (Object.keys(errors).length) return { errors, parsed: null };
  const sp = parseEther(v.start.trim());
  const fp = parseEther(v.floor.trim());
  const secs = BigInt(Math.round(Number(v.hours) * 3600));
  const decay = sp === fp ? 1n : (sp - fp) / secs || 1n;
  return {
    errors,
    parsed: { supply: BigInt(v.supply), startPrice: sp, floorPrice: fp, decay, reclaimAfter: BigInt(Math.round(Number(v.reclaim) * 60)), secs },
  };
}

function Input({ id, label, value, onChange, error, disabled, mode }: { id: string; label: string; value: string; onChange: (s: string) => void; error?: string; disabled: boolean; mode: "numeric" | "decimal" }) {
  return (
    <div>
      <label htmlFor={id} className="text-body font-semibold">{label}</label>
      <input
        id={id}
        inputMode={mode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={`num mt-1.5 w-full rounded-[6px] border bg-surface-raised px-3 py-2.5 text-body ${error ? "border-danger" : "border-border"}`}
      />
      {error && <p id={`${id}-err`} className="mt-1 text-small text-danger">{error}</p>}
    </div>
  );
}

export function CreateForm() {
  const router = useRouter();
  const uid = useId();
  const [chain, setChain] = useState<ChainKey>("base");
  const [v, setV] = useState<Record<Field, string>>({ supply: "50", start: "0.002", floor: "0.0002", hours: "24", reclaim: "10" });
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "working" | "error"; text?: string; cancelled?: boolean }>({ kind: "idle" });
  const { errors, parsed } = validate(v);
  // The last valid numbers stay in the preview while a field is being fixed, under a notice, instead of collapsing.
  const [lastValid, setLastValid] = useState(v);
  const nErrors = Object.keys(errors).length;
  const set = (k: Field) => (s: string) => {
    setTouched(true);
    const next = { ...v, [k]: s };
    setV(next);
    if (validate(next).parsed) setLastValid(next);
  };
  const busy = status.kind === "working";
  const shown = touched ? errors : {};

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!parsed || busy) return;
    try {
      setStatus({ kind: "working", text: "Confirm in your wallet" });
      const from: Hex = await connect();
      await switchTo(chain);
      const hash = await sendCreateSale(chain, from, {
        supply: parsed.supply,
        startPrice: parsed.startPrice,
        floorPrice: parsed.floorPrice,
        decayPerSecond: parsed.decay,
        startTime: nowSeconds(),
        reclaimAfter: parsed.reclaimAfter,
      });
      setStatus({ kind: "working", text: `Creating on ${chains[chain].short}` });
      const saleId = await waitForSale(chain, hash);
      router.push(`/sale/${saleId}`);
    } catch (err) {
      const w = err instanceof WalletError ? err : null;
      setStatus({ kind: "error", text: w?.message ?? "Something failed before the sale was created. Nothing was sent; try again.", cancelled: w?.cancelled });
    }
  };

  const fallback = parsed ? null : validate(lastValid).parsed;
  const shownSale = parsed ? { parsed, hours: v.hours } : fallback ? { parsed: fallback, hours: lastValid.hours } : null;
  const supplyN = shownSale ? Number(shownSale.parsed.supply) : 0;
  const previewN = Math.min(supplyN, 100);
  const notes: Note[] = Array.from({ length: previewN }, (_, i) => ({ serial: i + 1, state: "unsold" }));
  const noFresh = new Set<number>();
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)] lg:items-start">
      <form onSubmit={submit} noValidate className={`grid gap-5 ${panel}`}>
        <ChainPicker value={chain} onChange={setChain} disabled={busy} legend="Create it on" hint="Reactive opens it on the other chain with the same numbers." />
        <div className="grid gap-5 sm:grid-cols-2">
          <Input id={`${uid}-supply`} label="Lots in the sale" value={v.supply} onChange={set("supply")} error={shown.supply} disabled={busy} mode="numeric" />
          <Input id={`${uid}-reclaim`} label="Reclaim window (minutes)" value={v.reclaim} onChange={set("reclaim")} error={shown.reclaim} disabled={busy} mode="numeric" />
          <Input id={`${uid}-start`} label="Start price (ETH)" value={v.start} onChange={set("start")} error={shown.start} disabled={busy} mode="decimal" />
          <Input id={`${uid}-floor`} label="Floor price (ETH)" value={v.floor} onChange={set("floor")} error={shown.floor} disabled={busy} mode="decimal" />
          <div className="sm:col-span-2">
            <Input id={`${uid}-hours`} label="Hours to reach the floor" value={v.hours} onChange={set("hours")} error={shown.hours} disabled={busy} mode="decimal" />
          </div>
        </div>
        <button
          type="submit"
          aria-disabled={!parsed || busy}
          className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-[6px] px-4 text-body font-semibold transition-[background-color,transform] duration-150 ${
            parsed ? "bg-accent text-white hover:bg-accent-strong active:scale-[0.98]" : "cursor-not-allowed border border-border text-text-muted"
          } ${busy ? "cursor-progress" : ""}`}
        >
          {busy ? status.text : parsed ? `Create the sale on ${chains[chain].name}` : `Fix ${nErrors === 1 ? "1 field" : `${nErrors} fields`} to create`}
        </button>
        {status.kind === "error" && (
          <div role={status.cancelled ? "status" : "alert"} className={`flex items-center justify-between gap-3 rounded-[4px] border px-3 text-small ${status.cancelled ? "border-divider text-text-muted" : "border-danger/40 text-danger"}`}>
            <span className="py-2">{status.text}</span>
            <button type="button" onClick={() => setStatus({ kind: "idle" })} className="inline-flex min-h-11 shrink-0 items-center font-semibold underline underline-offset-4">
              Dismiss
            </button>
          </div>
        )}
        <p className="text-small text-text-muted">Testnet only. Creating a sale costs only gas; you&apos;re the seller and withdraw proceeds on each chain.</p>
      </form>

      <section aria-label="Preview of the sale" className={`${panel} lg:sticky lg:top-6`}>
        <h2 className="display text-h2">Your sale, before it opens</h2>
        {!parsed && (
          <p role="status" className="mt-2 rounded-[4px] border border-danger/40 px-3 py-2 text-small text-danger">
            {shownSale ? "Showing your last valid numbers. " : ""}Fix the marked field{nErrors === 1 ? "" : "s"} to update the preview.
          </p>
        )}
        {shownSale && (
          <div className={parsed ? "" : "opacity-50"}>
            <p className="tnum mt-2 text-body text-text-muted lg:text-small">
              Opens at <span className="text-text">{sig(shownSale.parsed.startPrice)}</span> ETH and falls{" "}
              <span className="text-text">{new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(Number(formatUnits(shownSale.parsed.decay, 9)))}</span> gwei
              every second to <span className="text-text">{sig(shownSale.parsed.floorPrice)}</span> ETH after {shownSale.hours} h. One count on Reactive Lasna: never more than{" "}
              <span className="text-text">{supplyN.toLocaleString("en-US")}</span> lots across both chains.
            </p>
            <div className="-mx-2.5 mt-2">
              <Sheet notes={notes} fresh={noFresh} digits={Math.max(3, String(supplyN).length)} label="Preview: the sale's lots, all unsold" />
            </div>
            {supplyN > 100 && <p className="tnum mt-1 text-small text-text-muted">Showing the first 100 of {supplyN.toLocaleString("en-US")} lots.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
