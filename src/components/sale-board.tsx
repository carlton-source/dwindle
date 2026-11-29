"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Hex } from "viem";
import { addressUrl, chains, lasna, lotUrl, txUrl, type ChainKey } from "@/lib/deployment";
import { eth, serial, shortHex, utcDay } from "@/lib/format";
import { priceAt, type BidRow, type SaleView } from "@/lib/read-sale";
import { connect, sendBid, sendReclaim, switchTo, waitForBid, waitForReceipt, WalletError, type PlacedBid } from "@/lib/wallet";
import { chainLetter, Sheet } from "./sheet";

const POLL_MS = 2000;
const STALE_MS = 15_000;

export function SaleBoard({ initial }: { initial: SaleView }) {
  const [view, setView] = useState(initial);
  const [readOk, setReadOk] = useState(true);
  const [lastGood, setLastGood] = useState(Date.parse(initial.readAt));
  // Starts from the server read time (stable for the prerender), then ticks with the real clock.
  const [now, setNow] = useState(() => Math.floor(Date.parse(initial.readAt) / 1000));
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const prevSettled = useRef(new Set(initial.notes.filter((n) => n.state === "settled").map((n) => n.serial)));

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(`/api/sale/${initial.saleId}`, { cache: "no-store" });
          const v = (await r.json()) as SaleView | { error: string };
          if (!stop && !("error" in v)) {
            const settledNow = v.notes.filter((n) => n.state === "settled").map((n) => n.serial);
            const newly = settledNow.filter((s) => !prevSettled.current.has(s));
            prevSettled.current = new Set(settledNow);
            setFresh(new Set(newly));
            setView(v);
            setReadOk(true);
            setLastGood(Date.parse(v.readAt));
          } else if (!stop) setReadOk(false);
        } catch {
          if (!stop) setReadOk(false);
        }
      }
      if (!stop) timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [initial.saleId]);

  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const price = priceAt(view.params, now);
  const age = Math.max(0, now - Math.floor(lastGood / 1000));
  const stale = !readOk && age * 1000 > STALE_MS;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <section aria-labelledby="sheet-title" className="order-2 lg:order-none">
        <SheetPanel view={view} fresh={fresh} age={age} stale={stale} />
      </section>
      <aside aria-labelledby="buy-title" className="order-1 lg:order-none">
        <BuyPanel view={view} price={price} now={now} />
      </aside>
    </div>
  );
}

// ------------------------------------------------------------------ the sheet and its record

function SheetPanel({ view, fresh, age, stale }: { view: SaleView; fresh: ReadonlySet<number>; age: number; stale: boolean }) {
  const origin = view.originChainId === chains.base.id ? chains.base : chains.unichain;
  return (
    <div className="rounded-lg border border-divider bg-surface-raised/85 p-4 shadow-[0_1px_2px_oklch(0.255_0.035_172/0.05)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="sheet-title" className="text-h2 font-semibold">
            Sale No. {view.saleNo}
          </h2>
          <p className="mt-1 text-small text-text-muted">
            Created on {origin.name} · opened {utcDay(view.params.startTime)} · reclaim after {view.params.reclaimAfter / 60} min
          </p>
        </div>
        <LiveChip age={age} stale={stale} lasnaBlock={view.heads.lasna} />
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <p className="text-small text-text-muted">
          <span className="block text-[clamp(2rem,1.7rem+1.2vw,2.75rem)] leading-none font-semibold tracking-tight text-text tabular-nums">
            {view.sold}
            <span className="text-text-muted"> / {view.supply}</span>
          </span>
          <span className="mt-1.5 block">lots sold, counted once on Reactive Lasna</span>
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-small" aria-label="Sold by chain">
          <ChainCount k="base" n={view.counts.base} />
          <ChainCount k="unichain" n={view.counts.unichain} />
          <li className="flex items-center gap-1.5 whitespace-nowrap text-text-muted">
            <span className="tabular-nums text-text">{view.counts.refunded + view.counts.reclaimed}</span> returned
          </li>
        </ul>
      </div>

      <div className="mt-4">
        <Sheet notes={view.notes} fresh={fresh} />
      </div>
      <Audit view={view} />
      <Fills bids={view.bids} saleId={view.saleId} saleNo={view.saleNo} />
    </div>
  );
}

function ChainMark({ k, size = "sm" }: { k: ChainKey; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={`${k === "base" ? "underprint-base" : "underprint-unichain"} inline-flex shrink-0 items-center justify-center rounded-[3px] border border-border font-semibold text-text ${size === "md" ? "size-6 text-small" : "size-[1.125rem] text-label"}`}
    >
      {chainLetter[k]}
    </span>
  );
}

function ChainCount({ k, n }: { k: ChainKey; n: number }) {
  return (
    <li className="flex items-center gap-1.5 whitespace-nowrap">
      <ChainMark k={k} />
      <span className="tabular-nums">{n}</span>
      <span className="text-text-muted">on {chains[k].short}</span>
    </li>
  );
}

function LiveChip({ age, stale, lasnaBlock }: { age: number; stale: boolean; lasnaBlock: string }) {
  return (
    <p
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-small ${stale ? "border-warning/50 text-warning" : "border-divider text-text-muted"}`}
      title={`Reactive Lasna block ${Number(lasnaBlock).toLocaleString("en-US")}`}
    >
      <span aria-hidden className="relative flex size-2">
        {!stale && <span className="absolute inline-flex size-full rounded-full bg-success opacity-60 motion-safe:animate-ping" />}
        <span className={`relative inline-flex size-2 rounded-full ${stale ? "bg-warning" : "bg-success"}`} />
      </span>
      {stale ? `Reconnecting · last read ${age} s ago` : `Live · read ${age < 2 ? "just now" : `${age} s ago`}`}
    </p>
  );
}

/** A check on the sheet itself: serials 1..sold each decided once, on at most one chain. */
function Audit({ view }: { view: SaleView }) {
  const taken = view.notes.filter((n) => n.state !== "unsold");
  const ok = taken.length === view.sold && taken.every((n) => n.serial <= view.sold);
  const settling = taken.filter((n) => n.state === "decided").length;
  const voided = taken.filter((n) => n.state === "voided").length;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-small">
      <p className={ok ? "text-text-muted" : "font-semibold text-danger"}>
        {view.sold === 0
          ? `No lot sold yet. The first bid on either chain takes No. ${serial(1)}.`
          : ok
            ? `No. ${serial(1)}–${serial(view.sold)}: no gaps, no repeats, each on one chain`
            : `Check failed: Lasna counts ${view.sold} sold, the sheet shows ${taken.length}`}
        {settling > 0 ? ` · ${settling} settling` : ""}
        {voided > 0 ? ` · ${voided} voided` : ""}
      </p>
      <a href={`/audit/${view.saleId}`} className="inline-flex min-h-11 items-center font-semibold underline decoration-1 underline-offset-4 hover:decoration-2">
        Audit every serial on both chains
      </a>
    </div>
  );
}

function resultOf(b: BidRow) {
  if (b.voided) return { word: "Voided", tone: "muted" as const };
  if (b.reclaimed) return { word: "Reclaimed", tone: "back" as const };
  if (b.settlement) return b.settlement.filled ? { word: "Minted", tone: "ink" as const } : { word: "Refunded", tone: "back" as const };
  if (b.decision) return { word: "Settling", tone: "muted" as const };
  return { word: "Waiting", tone: "muted" as const };
}

/** Where a settlement can be seen: its transaction when known (recent), else the minted lot, else the desk. */
function settleHref(b: BidRow, saleNo: number): string {
  const c = chains[b.chain];
  if (b.settlement?.tx) return txUrl(c.explorer, b.settlement.tx);
  if (b.settlement?.filled) return lotUrl(c.explorer, c.desk, String(saleNo * 1_000_000 + b.settlement.serial));
  return addressUrl(c.explorer, c.desk);
}

function Fills({ bids, saleId, saleNo }: { bids: BidRow[]; saleId: string; saleNo: number }) {
  if (bids.length === 0) {
    return (
      <p className="mt-6 border-t border-divider pt-5 text-body text-text-muted lg:text-small">
        No bids yet. Each bid from either chain appears here with its three transactions: the bid, Lasna&apos;s decision, the settlement.
      </p>
    );
  }
  const shown = bids.slice(0, 6);
  return (
    <div className="mt-6 border-t border-divider pt-5">
      <h3 className="text-h3 font-semibold">Latest bids</h3>
      <ol className="mt-2" aria-label="Latest bids, newest first">
        {shown.map((b) => {
          const c = chains[b.chain];
          const r = resultOf(b);
          const secs = b.settlement?.at !== undefined ? b.settlement.at - b.placedAt : undefined;
          return (
            <li key={`${b.chain}:${b.bidId}`} className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-divider py-2 first:border-t-0 sm:grid-cols-[3.25rem_8rem_7rem_minmax(0,1fr)_auto]">
              <span className="num text-small font-bold text-accent">{b.decision?.filled ? serial(b.decision.serial) : "—"}</span>
              <span className="flex items-center gap-2 text-small">
                <ChainMark k={b.chain} />
                {c.short}
              </span>
              <span className="hidden text-small sm:block">
                <span className={r.tone === "ink" ? "text-text" : r.tone === "back" ? "text-warning" : "text-text-muted"}>{r.word}</span>
              </span>
              <span className="hidden text-small text-text-muted tabular-nums sm:block">
                {secs !== undefined ? `settled in ${secs} s` : r.word === "Settling" ? "decided, settling" : ""}
              </span>
              <span className="flex justify-end gap-1 text-small">
                <HopLink href={b.bidTx ? txUrl(c.explorer, b.bidTx) : addressUrl(c.explorer, c.desk)} label={`Bid ${b.bidId} on ${c.name}`}>Bid</HopLink>
                {b.decision && <HopLink href={txUrl(lasna.explorer, b.decision.tx)} label="Decision on Reactive Lasna">Lasna</HopLink>}
                {b.settlement && <HopLink href={settleHref(b, saleNo)} label={b.settlement.tx ? `Settlement on ${c.name}` : `Lot on ${c.name}`}>{b.settlement.tx ? "Settle" : "Lot"}</HopLink>}
              </span>
            </li>
          );
        })}
      </ol>
      {bids.length > shown.length && (
        <p className="mt-2 text-small text-text-muted">
          {bids.length - shown.length === 1 ? "1 earlier bid is" : `${bids.length - shown.length} earlier bids are`} in the{" "}
          <a className="underline underline-offset-4" href={`/audit/${saleId}`}>audit</a>.
        </p>
      )}
    </div>
  );
}

function HopLink({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`${label} (opens explorer)`}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-1.5 text-text-muted underline decoration-1 underline-offset-4 transition-colors hover:bg-surface hover:text-text"
    >
      {children}
    </a>
  );
}

// ------------------------------------------------------------------ buying

type Phase =
  | { kind: "idle" }
  | { kind: "signing"; chain: ChainKey }
  | { kind: "sent"; chain: ChainKey; hash: Hex }
  | { kind: "placed"; bid: PlacedBid }
  | { kind: "error"; text: string };

function PriceDigits({ wei }: { wei: bigint }) {
  const full = eth(wei, 9);
  const steady = full.slice(0, -3);
  const ticking = full.slice(-3);
  return (
    <span className="tabular-nums">
      {steady}
      <span className="text-text-muted">{ticking}</span>
    </span>
  );
}

function Curve({ view, now }: { view: SaleView; now: number }) {
  const p = view.params;
  const start = BigInt(p.startPrice);
  const floor = BigInt(p.floorPrice);
  const decay = BigInt(p.decayPerSecond);
  const floorAt = p.startTime + Number((start - floor + decay - 1n) / decay);
  const x = Math.min(1, Math.max(0, (now - p.startTime) / Math.max(1, floorAt - p.startTime)));
  return (
    <figure className="mt-3">
      <svg viewBox="0 0 200 48" className="h-12 w-full overflow-visible" role="img" aria-label={`The price falls in a straight line from ${eth(start, 4)} to ${eth(floor, 4)} ETH, reaching the floor on ${utcDay(floorAt)}. Now ${Math.round(x * 100)}% of the way.`}>
        <line x1="0" y1="44" x2="200" y2="44" stroke="var(--color-divider)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <line x1="0" y1="4" x2={x * 200} y2={4 + x * 40} stroke="var(--color-text)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <line x1={x * 200} y1={4 + x * 40} x2="200" y2="44" stroke="var(--color-border)" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <circle cx={x * 200} cy={4 + x * 40} r="3" fill="var(--color-accent)" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-label text-text-muted">
        <span className="tabular-nums">{eth(start, 4)}</span>
        <span className="tabular-nums">floor {eth(floor, 4)} · {utcDay(floorAt).split(",")[0]}</span>
      </figcaption>
    </figure>
  );
}

function Spinner() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 motion-safe:animate-spin">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function BuyPanel({ view, price, now }: { view: SaleView; price: bigint; now: number }) {
  const [chain, setChain] = useState<ChainKey>("base");
  const [account, setAccount] = useState<Hex | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const open = view.state[chain] === "active" && !view.closed;
  const busy = phase.kind === "signing" || phase.kind === "sent";
  const decay = BigInt(view.params.decayPerSecond);

  const mine = useMemo(() => {
    if (phase.kind !== "placed") return null;
    return view.bids.find((b) => b.chain === phase.bid.chain && b.bidId === phase.bid.bidId) ?? null;
  }, [phase, view.bids]);

  const bid = useCallback(async () => {
    try {
      setPhase({ kind: "signing", chain });
      const from = account ?? (await connect());
      setAccount(from);
      await switchTo(chain);
      const value = priceAt(view.params, Math.floor(Date.now() / 1000));
      const hash = await sendBid(chain, from, view.saleId, value);
      setPhase({ kind: "sent", chain, hash });
      setPhase({ kind: "placed", bid: await waitForBid(chain, hash) });
    } catch (e) {
      setPhase({ kind: "error", text: e instanceof WalletError ? e.message : "Something failed before the bid was sent. Nothing was taken; try again." });
    }
  }, [account, chain, view.params, view.saleId]);

  const label = !open
    ? view.closed || view.state[chain] === "closed"
      ? "Sold out"
      : `Opening on ${chains[chain].name}…`
    : busy
      ? phase.kind === "signing"
        ? "Confirm in your wallet"
        : `Placing on ${chains[chain].short}`
      : account
        ? `Bid for 1 lot on ${chains[chain].short}`
        : "Connect wallet to bid";

  return (
    <div className="rounded-lg border border-divider bg-surface-raised p-4 shadow-[0_1px_2px_oklch(0.255_0.035_172/0.05),0_8px_24px_-12px_oklch(0.255_0.035_172/0.18)] sm:p-6">
      <h2 id="buy-title" className="text-h3 font-semibold">Buy a lot</h2>
      <p className="mt-3 text-small text-text-muted">Price this second</p>
      <p className="mt-1 text-[clamp(2rem,1.8rem+0.8vw,2.375rem)] leading-none font-semibold tracking-tight" aria-live="off">
        <PriceDigits wei={price} />
        <span className="ml-1.5 text-body font-semibold text-text-muted">ETH</span>
      </p>
      <p className="mt-2 text-small text-text-muted">
        Falls <span className="tabular-nums text-text">{eth(decay, 9)}</span> ETH every second.
      </p>
      <Curve view={view} now={now} />

      <fieldset className="mt-5" disabled={busy}>
        <legend className="text-small text-text-muted">Bid from</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-md border border-border p-1">
          {(["base", "unichain"] as const).map((k) => (
            <label
              key={k}
              className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[5px] px-2 text-body font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                chain === k ? "bg-surface-ink text-text-on-ink" : "text-text hover:bg-surface"
              }`}
            >
              <input type="radio" name="chain" value={k} checked={chain === k} onChange={() => setChain(k)} className="sr-only" />
              <span className={chain === k ? "rounded-[4px] bg-surface-raised p-px" : ""}>
                <ChainMark k={k} />
              </span>
              {chains[k].short}
              <span className="sr-only"> ({chains[k].name})</span>
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="button"
        onClick={bid}
        disabled={busy || !open}
        className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-md bg-accent px-4 text-body font-semibold text-white shadow-[0_1px_0_oklch(1_0_0/0.15)_inset] transition-[background-color,transform] duration-150 hover:bg-accent-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-accent/55"
      >
        {busy && <Spinner />}
        {label}
      </button>
      <p className="mt-3 text-small text-text-muted">
        You pay the price of the second your bid lands, at most {eth(price, 6)} ETH. If the sheet sells out first, it comes back on{" "}
        {chains[chain].name}.
      </p>

      {phase.kind === "error" && (
        <div role="alert" className="mt-4 flex items-start justify-between gap-3 rounded-md border border-danger/40 bg-danger/5 px-3 py-2.5 text-small text-danger">
          <span>{phase.text}</span>
          <button type="button" onClick={() => setPhase({ kind: "idle" })} className="shrink-0 font-semibold underline underline-offset-4">
            Dismiss
          </button>
        </div>
      )}
      {(phase.kind === "sent" || phase.kind === "placed") && (
        <Tracker
          chain={phase.kind === "sent" ? phase.chain : phase.bid.chain}
          hash={phase.kind === "sent" ? phase.hash : phase.bid.txHash}
          placed={phase.kind === "placed" ? phase.bid : null}
          row={mine}
          now={now}
          reclaimAfter={view.params.reclaimAfter}
          account={account}
          onAgain={() => setPhase({ kind: "idle" })}
        />
      )}
    </div>
  );
}

type StepState = "done" | "active" | "waiting";

function StepIcon({ s }: { s: StepState }) {
  if (s === "active") return <span className="text-text"><Spinner /></span>;
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4">
      {s === "done" ? (
        <>
          <circle cx="8" cy="8" r="7.5" fill="var(--color-text)" />
          <path d="M4.75 8.25 7 10.5l4.25-4.75" fill="none" stroke="var(--color-surface-raised)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <circle cx="8" cy="8" r="6.75" fill="none" stroke="var(--color-border)" strokeWidth="1.5" />
      )}
    </svg>
  );
}

function Tracker({
  chain,
  hash,
  placed,
  row,
  now,
  reclaimAfter,
  account,
  onAgain,
}: {
  chain: ChainKey;
  hash: Hex;
  placed: PlacedBid | null;
  row: BidRow | null;
  now: number;
  reclaimAfter: number;
  account: Hex | null;
  onAgain: () => void;
}) {
  const c = chains[chain];
  const d = row?.decision;
  const s = row?.settlement;
  const [reclaim, setReclaim] = useState<{ state: "idle" | "working" | "done" | "error"; text?: string }>({ state: "idle" });
  const since = placed ? Math.max(0, now - placed.placedAt) : 0;
  const steps: { label: string; state: StepState; value: React.ReactNode }[] = [
    {
      label: `Placed on ${c.short}`,
      state: placed ? "done" : "active",
      value: <a className="num underline underline-offset-4" href={txUrl(c.explorer, hash)} target="_blank" rel="noreferrer">{shortHex(hash)}</a>,
    },
    {
      label: "Decided on Lasna",
      state: d ? "done" : placed ? "active" : "waiting",
      value: d ? (
        <a className="underline underline-offset-4" href={txUrl(lasna.explorer, d.tx)} target="_blank" rel="noreferrer">
          {d.filled ? <>No. <span className="num">{serial(d.serial)}</span></> : "sold out"}
        </a>
      ) : placed ? <span className="tabular-nums text-text-muted">{since} s</span> : null,
    },
    {
      label: `Settled on ${c.short}`,
      state: s ? "done" : d ? "active" : "waiting",
      value: s ? (
        <a className="underline underline-offset-4" href={s.tx ? txUrl(c.explorer, s.tx) : addressUrl(c.explorer, c.desk)} target="_blank" rel="noreferrer">
          {s.filled ? "lot minted" : "ETH returned"}
        </a>
      ) : null,
    },
  ];
  const reclaimableIn = placed ? placed.placedAt + reclaimAfter - now : reclaimAfter;
  const stranded = placed && !s && !row?.reclaimed && reclaim.state !== "done";
  const takeBack = async () => {
    if (!account || !placed) return;
    try {
      setReclaim({ state: "working", text: "Confirm in your wallet" });
      await switchTo(chain);
      const h = await sendReclaim(chain, account, placed.bidId);
      setReclaim({ state: "working", text: `Returning on ${c.short}` });
      await waitForReceipt(chain, h);
      setReclaim({ state: "done", text: `Your ${eth(placed.paid, 6)} ETH is back on ${c.name}.` });
    } catch (e) {
      setReclaim({ state: "error", text: e instanceof WalletError ? e.message : "The reclaim didn't go through. Nothing changed; try again." });
    }
  };

  return (
    <div className="mt-5 border-t border-divider pt-4" aria-live="polite">
      <h3 className="text-small font-semibold">Your bid</h3>
      <ol className="mt-2 grid gap-0.5">
        {steps.map((st) => (
          <li key={st.label} className="flex min-h-9 items-center gap-2.5 text-small">
            <StepIcon s={st.state} />
            <span className={st.state === "waiting" ? "text-text-muted" : "text-text"}>{st.label}</span>
            <span className="ml-auto text-right">{st.value}</span>
          </li>
        ))}
      </ol>

      {s?.filled && placed && (
        <div className="mt-4 flex items-center gap-4 rounded-md border border-border bg-surface p-3">
          <span className={`${chain === "base" ? "underprint-base" : "underprint-unichain"} stamp-in flex h-14 w-24 shrink-0 flex-col items-center justify-center rounded-[3px] border border-border`}>
            <span className="text-label font-semibold text-text">{chainLetter[chain]}</span>
            <span className="num text-h3 leading-none font-bold text-accent">{serial(s.serial)}</span>
          </span>
          <span className="text-small">
            <span className="block font-semibold">Lot No. {serial(s.serial)} is yours</span>
            <span className="block text-text-muted">Minted on {c.name} for {eth(placed.paid, 6)} ETH.</span>
          </span>
        </div>
      )}
      {s && !s.filled && (
        <p className="mt-3 text-small text-warning">The sheet sold out first. Your ETH came back on {c.name}.</p>
      )}
      {row?.reclaimed && <p className="mt-3 text-small text-warning">Reclaimed: your ETH came back on {c.name}.</p>}

      {stranded && (
        <div className="mt-3">
          {reclaimableIn > 0 ? (
            <p className="text-small text-text-muted">
              Not settled yet. If it still isn&apos;t in {Math.ceil(reclaimableIn / 60)} min, you can take your ETH back here.
            </p>
          ) : (
            <button
              type="button"
              onClick={takeBack}
              disabled={reclaim.state === "working"}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-border px-4 text-body font-semibold transition-colors hover:bg-surface disabled:opacity-60"
            >
              {reclaim.state === "working" && <Spinner />}
              {reclaim.state === "working" ? reclaim.text : `Take back ${eth(placed.paid, 6)} ETH`}
            </button>
          )}
        </div>
      )}
      {reclaim.state === "done" && <p className="mt-3 text-small text-warning">{reclaim.text}</p>}
      {reclaim.state === "error" && <p role="alert" className="mt-3 text-small text-danger">{reclaim.text}</p>}

      {s && (
        <button type="button" onClick={onAgain} className="mt-3 inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4">
          Bid again
        </button>
      )}
    </div>
  );
}
