"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Hex } from "viem";
import { chains, lasna, txUrl, type ChainKey } from "@/lib/deployment";
import { eth, seconds, serial, shortHex, utc, utcDay } from "@/lib/format";
import { priceAt, type BidRow, type SaleView } from "@/lib/read-sale";
import { connect, sendBid, sendReclaim, switchTo, waitForBid, waitForReceipt, WalletError, type PlacedBid } from "@/lib/wallet";
import { Sheet } from "./sheet";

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

  // Live reads: every 2 s while the tab is visible.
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
            setLastGood(Date.now());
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

  // The price is a pure function of the second: tick it locally with the contract's formula.
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const price = priceAt(view.params, now);
  const stale = !readOk && now * 1000 - lastGood > STALE_MS;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[18rem_minmax(0,1fr)_18rem] lg:items-start">
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <PriceNow view={view} price={price} />
        <SaleFacts view={view} now={now} />
      </div>
      <section
        aria-labelledby="sheet-title"
        className="order-3 rounded-lg border border-divider bg-surface-raised/80 p-4 sm:p-5 lg:order-none"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="sheet-title" className="text-h2 font-semibold">
            Sale No. {view.saleNo} · one sheet, two chains
          </h2>
          <p className="num text-small">
            <span className="font-bold">{view.sold}</span> / {view.supply} sold
          </p>
        </div>
        <div className="mt-4">
          <Sheet notes={view.notes} fresh={fresh} />
        </div>
        <Legend />
        <Audit view={view} />
        <FillsTable bids={view.bids} />
        <ReadStamp view={view} stale={stale} />
      </section>
      <BidPanel view={view} price={price} now={now} />
    </div>
  );
}

// ------------------------------------------------------------------ price

function floorTime(p: SaleView["params"]) {
  const start = BigInt(p.startPrice);
  const floor = BigInt(p.floorPrice);
  const decay = BigInt(p.decayPerSecond);
  return p.startTime + Number((start - floor + decay - 1n) / decay);
}

/** First on every screen: the price of this second. */
function PriceNow({ view, price }: { view: SaleView; price: bigint }) {
  const p = view.params;
  return (
    <section aria-labelledby="price-title" className="order-1 rounded-lg border border-divider bg-surface-raised/80 p-4 sm:p-5 lg:order-none">
      <h2 id="price-title" className="text-h3 font-semibold">
        Price this second
      </h2>
      <p className="num mt-2 text-[clamp(1.75rem,1.6rem+0.6vw,1.875rem)] leading-none font-bold" aria-live="off">
        {eth(price, 9)}
        <span className="ml-1.5 text-small font-semibold">ETH</span>
      </p>
      <p className="mt-2 text-body text-text-muted lg:text-small">
        Falls <span className="num text-text">{eth(BigInt(p.decayPerSecond), 9)} ETH</span> every second, to a floor of{" "}
        <span className="num text-text">{eth(BigInt(p.floorPrice), 4)} ETH</span> on {utcDay(floorTime(p))}.
      </p>
    </section>
  );
}

/** The curve and the sale's facts. Beside the price on desktop; after the sheet on phones. */
function SaleFacts({ view, now }: { view: SaleView; now: number }) {
  const p = view.params;
  const start = BigInt(p.startPrice);
  const floor = BigInt(p.floorPrice);
  const floorAt = floorTime(p);
  const progress = floorAt > p.startTime ? Math.min(1, Math.max(0, (now - p.startTime) / (floorAt - p.startTime))) : 1;
  const origin = view.originChainId === chains.base.id ? chains.base : chains.unichain;
  const rows: [string, React.ReactNode][] = [
    ["Opened", <span key="o" className="num">{utcDay(p.startTime)}</span>],
    ["Start price", <span key="s" className="num">{eth(start, 4)} ETH</span>],
    ["Created on", origin.name],
    ["Reclaim after", `${p.reclaimAfter / 60} minutes unsettled`],
    ["Sold", <span key="d" className="tabular-nums">{view.counts.base} on Base · {view.counts.unichain} on Unichain</span>],
    ["Bids returned", <span key="r" className="tabular-nums">{view.counts.refunded + view.counts.reclaimed}</span>],
  ];
  return (
    <section aria-labelledby="facts-title" className="order-4 rounded-lg border border-divider bg-surface-raised/80 p-4 sm:p-5 lg:order-none">
      <h2 id="facts-title" className="text-h3 font-semibold">
        The sale
      </h2>
      <svg viewBox="0 0 100 40" className="mt-3 h-20 w-full" role="img" aria-label={`Price falls from ${eth(start, 4)} to ${eth(floor, 4)} ETH; now ${Math.round(progress * 100)}% of the way`}>
        <line x1="0" y1="39.5" x2="100" y2="39.5" stroke="var(--color-divider)" strokeWidth="0.5" />
        <polyline points="0,2 100,36" fill="none" stroke="var(--color-text)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <circle cx={progress * 100} cy={2 + progress * 34} r="1.6" fill="var(--color-accent)" />
      </svg>
      <dl className="mt-3 text-body lg:text-small">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-t border-divider py-2">
            <dt className="text-text-muted">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ------------------------------------------------------------------ sheet furniture

function Legend() {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-body text-text-muted lg:text-small" aria-label="How to read the sheet">
      <li className="flex items-center gap-2">
        <span aria-hidden className="underprint-base inline-flex size-4 items-center justify-center rounded-[2px] border border-border text-[0.6875rem] font-bold text-text">B</span>
        Sold on Base Sepolia
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden className="underprint-unichain inline-flex size-4 items-center justify-center rounded-[2px] border border-border text-[0.6875rem] font-bold text-text">U</span>
        Sold on Unichain Sepolia
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden className="inline-block size-4 rounded-[2px] border border-dashed border-border" />
        Decided, settling
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden className="inline-block size-4 rounded-[2px] border border-divider bg-surface-raised" />
        Unsold
      </li>
    </ul>
  );
}

/** Checks the sheet itself: serials 1..sold each decided exactly once, minted on at most one chain. */
function Audit({ view }: { view: SaleView }) {
  const taken = view.notes.filter((n) => n.state !== "unsold");
  const contiguous = taken.length === view.sold && taken.every((n) => n.serial <= view.sold);
  const voided = taken.filter((n) => n.state === "voided").length;
  const settling = taken.filter((n) => n.state === "decided").length;
  if (view.sold === 0) {
    return <p className="mt-3 text-body text-text-muted lg:text-small">No unit sold yet. The first bid on either chain takes serial {serial(1)}.</p>;
  }
  return (
    <p className={`num mt-3 text-body lg:text-small ${contiguous ? "text-text" : "text-danger"}`}>
      {contiguous
        ? `Serials ${serial(1)}–${serial(view.sold)}: no gaps, no repeats, each on one chain`
        : `Check failed: Lasna counts ${view.sold} sold, the sheet shows ${taken.length}`}
      {settling > 0 ? ` · ${settling} settling` : ""}
      {voided > 0 ? ` · ${voided} voided (reclaimed first)` : ""}{" "}
      <a href={`/audit/${view.saleId}`} className="font-sans whitespace-nowrap underline">
        Check every serial on both chains
      </a>
    </p>
  );
}

function FillsTable({ bids }: { bids: BidRow[] }) {
  if (bids.length === 0) {
    return (
      <p className="mt-5 border-t border-divider pt-4 text-body text-text-muted lg:text-small">
        No bids yet. Bids from either chain appear here with each hop&apos;s transaction.
      </p>
    );
  }
  return (
    <div className="mt-5 -mx-4 overflow-x-auto border-t border-divider sm:-mx-5">
      <table aria-label="Latest bids, newest first, with the seconds each hop took" className="w-full min-w-[32rem] text-left text-small">
        <thead className="text-text-muted">
          <tr>
            {["Serial", "Chain", "Result", "Decided", "Settled", "Transactions"].map((h) => (
              <th key={h} scope="col" className="px-2.5 py-2 font-semibold first:pl-4 sm:first:pl-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bids.slice(0, 8).map((b) => {
            const c = chains[b.chain];
            const result = b.voided
              ? "voided"
              : b.reclaimed
                ? "reclaimed"
                : b.settlement
                  ? b.settlement.filled
                    ? "filled"
                    : "refunded"
                  : b.decision
                    ? "settling"
                    : "waiting";
            return (
              <tr key={`${b.chain}:${b.bidId}`} className="border-t border-divider">
                <td className="num px-2.5 py-2 font-bold text-accent sm:pl-5">
                  {b.decision?.filled ? serial(b.decision.serial) : "—"}
                </td>
                <td className="px-2.5 py-2">{c.short}</td>
                <td className="px-2.5 py-2">
                  <ResultWord result={result} />
                </td>
                <td className="num px-2.5 py-2">{seconds(b.decision?.at !== undefined ? Math.max(0, b.decision.at - b.placedAt) : undefined)}</td>
                <td className="num px-2.5 py-2">{seconds(b.settlement?.at !== undefined ? b.settlement.at - b.placedAt : undefined)}</td>
                <td className="num px-2.5 py-2 whitespace-nowrap">
                  <a className="inline-flex min-h-11 min-w-11 items-center justify-center underline" href={txUrl(c.explorer, b.bidTx)} target="_blank" rel="noreferrer">
                    bid
                  </a>
                  {b.decision && (
                    <>
                      {" · "}
                      <a className="inline-flex min-h-11 min-w-11 items-center justify-center underline" href={txUrl(lasna.explorer, b.decision.tx)} target="_blank" rel="noreferrer">
                        Lasna
                      </a>
                    </>
                  )}
                  {b.settlement && (
                    <>
                      {" · "}
                      <a className="inline-flex min-h-11 min-w-11 items-center justify-center underline" href={txUrl(c.explorer, b.settlement.tx)} target="_blank" rel="noreferrer">
                        settle
                      </a>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-4 pt-2 text-small text-text-muted sm:px-5">
        Seconds count from the block the bid landed in. Lasna and the L2s keep separate clocks, so a decision can read 0 s.
      </p>
    </div>
  );
}

function ResultWord({ result }: { result: string }) {
  const cls =
    result === "filled"
      ? "border-text/40 text-text"
      : result === "refunded" || result === "reclaimed"
        ? "border-warning/50 text-warning"
        : result === "voided"
          ? "border-border text-text-muted"
          : "border-dashed border-border text-text-muted";
  return <span className={`rounded-[3px] border px-1.5 py-0.5 text-label font-semibold ${cls}`}>{result}</span>;
}

function ReadStamp({ view, stale }: { view: SaleView; stale: boolean }) {
  return (
    <p className={`mt-4 text-small ${stale ? "text-danger" : "text-text-muted"}`}>
      {stale ? "Can't reach the chains right now. Showing the last read, from " : "Read from chain at "}
      <time className="num" dateTime={view.readAt}>
        {utc(Math.floor(Date.parse(view.readAt) / 1000))}
      </time>
      {" · Lasna block "}
      <span className="num">{Number(view.heads.lasna).toLocaleString("en-US")}</span>
    </p>
  );
}

// ------------------------------------------------------------------ bidding

type Step =
  | { kind: "idle" }
  | { kind: "working"; text: string }
  | { kind: "error"; text: string }
  | { kind: "placed"; bid: PlacedBid };

function BidPanel({ view, price, now }: { view: SaleView; price: bigint; now: number }) {
  const [chain, setChain] = useState<ChainKey>("base");
  const [account, setAccount] = useState<Hex | null>(null);
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const open = view.state[chain] === "active" && !view.closed;
  const busy = step.kind === "working";

  const mine = useMemo(() => {
    if (step.kind !== "placed") return null;
    return view.bids.find((b) => b.chain === step.bid.chain && b.bidId === step.bid.bidId) ?? null;
  }, [step, view.bids]);

  const bid = useCallback(async () => {
    try {
      setStep({ kind: "working", text: "Waiting for your wallet…" });
      const from = account ?? (await connect());
      setAccount(from);
      setStep({ kind: "working", text: `Switching your wallet to ${chains[chain].name}…` });
      await switchTo(chain);
      setStep({ kind: "working", text: "Confirm the bid in your wallet…" });
      const value = priceAt(view.params, Math.floor(Date.now() / 1000));
      const hash = await sendBid(chain, from, view.saleId, value);
      setStep({ kind: "working", text: `Sent. Waiting for ${chains[chain].name} to include it…` });
      const placed = await waitForBid(chain, hash);
      setStep({ kind: "placed", bid: placed });
    } catch (e) {
      setStep({ kind: "error", text: e instanceof WalletError ? e.message : "Something failed before the bid was sent. Nothing was taken; try again." });
    }
  }, [account, chain, view.params, view.saleId]);

  return (
    <section aria-labelledby="bid-title" className="order-2 rounded-lg border border-divider bg-surface-raised/80 p-4 sm:p-5 lg:order-none">
      <h2 id="bid-title" className="text-h3 font-semibold">
        Place a bid
      </h2>
      <fieldset className="mt-3" disabled={busy}>
        <legend className="text-body text-text-muted lg:text-small">Bid from</legend>
        <div className="mt-1.5 grid grid-cols-2 overflow-hidden rounded-md border border-border">
          {(["base", "unichain"] as const).map((k) => (
            <label
              key={k}
              className={`flex min-h-11 cursor-pointer items-center justify-center px-2 text-small font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                chain === k ? "bg-surface-ink text-text-on-ink" : "hover:bg-surface"
              }`}
            >
              <input type="radio" name="chain" value={k} checked={chain === k} onChange={() => setChain(k)} className="sr-only" />
              {chains[k].name}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-4 text-body text-text-muted lg:text-small">You pay the price of the second your bid lands, at most</p>
      <p className="num mt-1 text-h3 font-bold">{eth(price, 9)} ETH</p>
      <button
        type="button"
        onClick={bid}
        disabled={busy || !open}
        className="mt-4 min-h-12 w-full rounded-md bg-accent px-4 text-body font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-accent-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {!open
          ? view.closed || view.state[chain] === "closed"
            ? "Sold out: this sale is closed"
            : `Opening on ${chains[chain].name}…`
          : busy ? step.text : account ? `Bid for 1 lot on ${chains[chain].short}` : "Connect wallet and bid"}
      </button>
      <p className="mt-3 text-body text-text-muted lg:text-small">
        Testnet ETH only. If the sheet sells out first, your ETH comes back on {chains[chain].name}. If nothing settles in{" "}
        {view.params.reclaimAfter / 60} minutes, you can take it back yourself.
      </p>
      {step.kind === "error" && (
        <p role="alert" className="mt-3 rounded-md border border-danger/40 px-3 py-2 text-small text-danger">
          {step.text}
        </p>
      )}
      {step.kind === "placed" && (
        <YourBid placed={step.bid} row={mine} now={now} reclaimAfter={view.params.reclaimAfter} account={account} />
      )}
    </section>
  );
}

function YourBid({
  placed,
  row,
  now,
  reclaimAfter,
  account,
}: {
  placed: PlacedBid;
  row: BidRow | null;
  now: number;
  reclaimAfter: number;
  account: Hex | null;
}) {
  const c = chains[placed.chain];
  const d = row?.decision;
  const s = row?.settlement;
  const waited = now - placed.placedAt;
  const [reclaim, setReclaim] = useState<{ state: "idle" | "working" | "done" | "error"; text?: string }>({ state: "idle" });
  const reclaimableIn = placed.placedAt + reclaimAfter - now;
  const open = !s && !row?.reclaimed;
  const takeBack = async () => {
    if (!account) return;
    try {
      setReclaim({ state: "working", text: "Confirm in your wallet…" });
      await switchTo(placed.chain);
      const hash = await sendReclaim(placed.chain, account, placed.bidId);
      setReclaim({ state: "working", text: `Sent. Waiting for ${c.name}…` });
      await waitForReceipt(placed.chain, hash);
      setReclaim({ state: "done", text: `Your ${eth(placed.paid, 9)} ETH is back on ${c.name}.` });
    } catch (e) {
      setReclaim({ state: "error", text: e instanceof WalletError ? e.message : "The reclaim didn't go through. Nothing changed; try again." });
    }
  };
  return (
    <div className="mt-5 border-t border-divider pt-4" aria-live="polite">
      <h3 className="text-body font-semibold lg:text-small">Your bid</h3>
      <ol className="mt-2 text-body lg:text-small">
        <li className="flex justify-between gap-3 border-t border-divider py-2">
          <span>Placed on {c.short}</span>
          <a className="num underline" href={txUrl(c.explorer, placed.txHash)} target="_blank" rel="noreferrer">
            {shortHex(placed.txHash)}
          </a>
        </li>
        <li className="flex justify-between gap-3 border-t border-divider py-2">
          <span>Decided on Lasna (final)</span>
          {d ? (
            <a className="num font-bold underline" href={txUrl(lasna.explorer, d.tx)} target="_blank" rel="noreferrer">
              {d.filled ? `serial ${serial(d.serial)}` : "sold out: refund"}
            </a>
          ) : (
            <span className="num text-text-muted">waiting · {waited} s</span>
          )}
        </li>
        <li className="flex justify-between gap-3 border-t border-divider py-2">
          <span>Settled on {c.short}</span>
          {s ? (
            <a className="num font-bold text-accent underline" href={txUrl(c.explorer, s.tx)} target="_blank" rel="noreferrer">
              {s.filled ? `Lot ${serial(s.serial)} minted` : "ETH returned"}
            </a>
          ) : (
            <span className="num text-text-muted">{d ? "settling" : "—"}</span>
          )}
        </li>
      </ol>
      {open && reclaim.state !== "done" && (
        <div className="mt-3">
          {reclaimableIn > 0 ? (
            <p className="text-small text-text-muted">
              Not settled yet. If it still isn&apos;t in <span className="num">{Math.ceil(reclaimableIn / 60)} min</span>, you can take your ETH back here.
            </p>
          ) : (
            <button
              type="button"
              onClick={takeBack}
              disabled={reclaim.state === "working"}
              className="min-h-11 w-full rounded-md border border-border px-4 text-body font-semibold transition-colors hover:bg-surface disabled:opacity-50"
            >
              {reclaim.state === "working" ? reclaim.text : `Take back ${eth(placed.paid, 9)} ETH`}
            </button>
          )}
        </div>
      )}
      {row?.reclaimed && <p className="mt-3 text-small text-warning">Reclaimed: your ETH came back on {c.name}.</p>}
      {reclaim.state === "done" && <p className="mt-3 text-small text-warning">{reclaim.text}</p>}
      {reclaim.state === "error" && (
        <p role="alert" className="mt-3 text-small text-danger">
          {reclaim.text}
        </p>
      )}
    </div>
  );
}
