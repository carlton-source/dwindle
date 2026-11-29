"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatUnits, type Hex } from "viem";
import { addressUrl, chains, demoWallets, lasna, lotUrl, txUrl, type ChainKey } from "@/lib/deployment";
import { eth, serial, shortHex, utc, utcDay } from "@/lib/format";
import { priceAt, type BidRow, type SaleView } from "@/lib/read-sale";
import { assertOpen, bidFee, connect, sendBid, sendReclaim, switchTo, waitForBid, waitForReceipt, WalletError, type PlacedBid } from "@/lib/wallet";
import { ChainMark, ChainPicker } from "./chain";
import { panel } from "./panel";
import { serialOf, Sheet } from "./sheet";

const POLL_MS = 2000;
const POLL_FAST_MS = 800; // while the visitor's own bid is between placed and settled
const STALE_MS = 15_000;

/** ETH to three significant digits, never rounding a non-zero amount to "0.0000". */
export function ethSig(wei: bigint | string): string {
  const v = Number(formatUnits(typeof wei === "string" ? BigInt(wei) : wei, 18));
  return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(v);
}

/** ETH rounded up at `digits` decimals: an upper bound a label can promise ("at most"). */
function ethCeil(wei: bigint, digits = 6): string {
  const unit = 10n ** BigInt(18 - digits);
  return eth(((wei + unit - 1n) / unit) * unit, digits);
}

type MyBid = { chain: ChainKey; bidId: string } | null;

export function SaleBoard({ initial, titled = false }: { initial: SaleView; titled?: boolean }) {
  const [view, setView] = useState(initial);
  const [readOk, setReadOk] = useState(true);
  const [reads, setReads] = useState(0);
  const [lastGood, setLastGood] = useState(Date.parse(initial.readAt));
  // Starts from the server read time (stable for the prerender), then ticks with the real clock.
  const [now, setNow] = useState(() => Math.floor(Date.parse(initial.readAt) / 1000));
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const [myBid, setMyBid] = useState<MyBid>(null);
  const fast = useRef(false);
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
            setReads((n) => n + 1);
            setLastGood(Date.parse(v.readAt));
          } else if (!stop) setReadOk(false);
        } catch {
          if (!stop) setReadOk(false);
        }
      }
      if (!stop) timer = setTimeout(tick, fast.current ? POLL_FAST_MS : POLL_MS);
    };
    // The server snapshot can be up to a few minutes old (it is cached and labelled with its read time): read once at
    // once, then on the interval.
    timer = setTimeout(tick, 0);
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
  const myRow = myBid ? (view.bids.find((b) => b.chain === myBid.chain && b.bidId === myBid.bidId) ?? null) : null;
  const mine = myRow ? serialOf(myRow) || undefined : undefined;
  const inFlight = Boolean(myBid) && !(myRow?.settlement || myRow?.reclaimed);
  useEffect(() => {
    fast.current = inFlight;
  }, [inFlight]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-6">
      <section id="sheet" aria-labelledby="sheet-title" className="order-2 scroll-mt-4 lg:order-none">
        <SheetPanel view={view} fresh={fresh} age={age} stale={stale} reads={reads} titled={titled} mine={mine} />
      </section>
      <aside aria-labelledby="buy-title" className="order-1 lg:sticky lg:top-6 lg:order-none">
        <BuyPanel view={view} price={price} now={now} onPlaced={setMyBid} />
      </aside>
    </div>
  );
}

// ------------------------------------------------------------------ the sheet and its record

function statusOf(view: SaleView): "Open" | "Sold out" | "Opening" {
  if (view.closed) return "Sold out";
  return view.state.base === "active" && view.state.unichain === "active" ? "Open" : "Opening";
}

/** The sale's state as a rubber stamp in ink: square, letterspaced, never a coloured pill. */
function StatusStamp({ view }: { view: SaleView }) {
  return (
    <span className="inline-flex items-center rounded-[2px] border border-text px-1.5 py-px text-label font-bold tracking-[0.12em] text-text uppercase">
      {statusOf(view)}
    </span>
  );
}

function SheetPanel({
  view,
  fresh,
  age,
  stale,
  reads,
  titled,
  mine,
}: {
  view: SaleView;
  fresh: ReadonlySet<number>;
  age: number;
  stale: boolean;
  reads: number;
  titled: boolean;
  mine?: number;
}) {
  const origin = view.originChainId === chains.base.id ? chains.base : chains.unichain;
  return (
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          {titled ? (
            <h2 id="sheet-title" className="sr-only">
              The sheet
            </h2>
          ) : (
            <h2 id="sheet-title" className="display text-h2">
              Sale No. {view.saleNo}
            </h2>
          )}
          <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-text-muted ${titled ? "" : "mt-1.5"}`}>
            <StatusStamp view={view} />
            <span className="tnum">
              Created on {origin.short} · opened {utcDay(view.params.startTime)}
            </span>
          </p>
        </div>
        <ReadLine age={age} stale={stale} reads={reads} readAt={view.readAt} lasnaBlock={view.heads.lasna} />
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <p className="text-body text-text-muted lg:text-small">
          <span className="num block text-[clamp(2rem,1.7rem+1.2vw,2.75rem)] leading-none font-semibold tracking-tight text-text">
            {view.sold}
            <span className="text-text-muted">/{view.supply}</span>
          </span>
          <span className="mt-1.5 block">lots sold, counted once on Reactive Lasna</span>
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-small" aria-label="Sold by chain">
          <ChainCount k="base" n={view.counts.base} />
          <ChainCount k="unichain" n={view.counts.unichain} />
          <li className="flex items-center gap-1.5 whitespace-nowrap text-text-muted">
            <span className="tnum font-semibold text-text">{view.counts.refunded + view.counts.reclaimed}</span> returned
          </li>
        </ul>
      </div>

      <div className="-mx-2.5 mt-3">
        <Sheet notes={view.notes} fresh={fresh} mine={mine} />
      </div>
      <Audit view={view} />
      <Fills view={view} />
    </div>
  );
}

function ChainCount({ k, n }: { k: ChainKey; n: number }) {
  return (
    <li className="flex items-center gap-1.5 whitespace-nowrap">
      <ChainMark k={k} />
      <span className="tnum font-semibold">{n}</span>
      <span className="text-text-muted">on {chains[k].short}</span>
    </li>
  );
}

/** When the numbers were read, and from which Lasna block: the page is a reading of the chains, labelled as one. */
function ReadLine({ age, stale, reads, readAt, lasnaBlock }: { age: number; stale: boolean; reads: number; readAt: string; lasnaBlock: string }) {
  const t = Math.floor(Date.parse(readAt) / 1000);
  return (
    <p className={`text-small sm:text-right ${stale ? "text-warning" : "text-text-muted"}`}>
      {stale ? (
        <>Reconnecting · last read {age} s ago</>
      ) : (
        <>
          As of{" "}
          <span key={reads} className="tnum read-flash inline-block text-text">
            {utc(t)}
          </span>
        </>
      )}
      <span className="tnum block text-label">Lasna block {Number(lasnaBlock).toLocaleString("en-US")}</span>
    </p>
  );
}

/** A check on the sheet itself: serials 1..sold each taken once, on one chain. */
function Audit({ view }: { view: SaleView }) {
  const taken = view.notes.filter((n) => n.state !== "unsold");
  const broken = taken.length > view.sold || taken.some((n) => n.serial > view.sold);
  const reading = !broken && taken.length < view.sold;
  const settling = taken.filter((n) => n.state === "decided").length;
  const voided = taken.filter((n) => n.state === "voided").length;
  return (
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-small">
      <p className={`tnum text-body lg:text-small ${broken ? "font-semibold text-danger" : "text-text-muted"}`}>
        {view.sold === 0
          ? `No lot sold yet. The first bid on either chain takes No. ${serial(1)}.`
          : broken
            ? `Check failed: ${view.sold} sold, the sheet shows ${taken.length}`
            : reading
              ? `Reading ${view.sold - taken.length} more decision${view.sold - taken.length === 1 ? "" : "s"} from Lasna…`
              : `No. ${serial(1)}–${serial(view.sold)}: no gaps, no repeats, each on one chain`}
        {settling > 0 ? ` · ${settling} settling` : ""}
        {voided > 0 ? ` · ${voided} voided` : ""}
        {view.catchingUp ? " · Lasna read catching up" : ""}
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

/** The third hop of a bid: where its mint, refund or reclaim can be seen. One short word per kind. */
function settleLink(b: BidRow, saleNo: number): { href: string; text: string } | null {
  const c = chains[b.chain];
  if (b.reclaimed) return { href: b.reclaimed.tx ? txUrl(c.explorer, b.reclaimed.tx) : addressUrl(c.explorer, c.desk), text: "Refund" };
  if (!b.settlement) return null;
  if (b.settlement.tx) return { href: txUrl(c.explorer, b.settlement.tx), text: b.settlement.filled ? "Mint" : "Refund" };
  if (b.settlement.filled && b.settlement.serial)
    return { href: lotUrl(c.explorer, c.desk, String(saleNo * 1_000_000 + b.settlement.serial)), text: "Mint" };
  return { href: addressUrl(c.explorer, c.desk), text: b.settlement.filled ? "Mint" : "Refund" };
}

const secs = (to: number | undefined, from: number) => (to !== undefined && from > 0 ? Math.max(0, to - from) : undefined);
const dur = (s: number | undefined) => (s === undefined ? "—" : s === 0 ? "<1 s" : `${s} s`);

function Fills({ view }: { view: SaleView }) {
  const bids = view.bids;
  if (bids.length === 0) {
    return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-5">
        <p className="text-body text-text-muted lg:text-small">No bids yet. Each bid appears here with its three transactions.</p>
        <a href="#buy-title" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          Be the first to bid
        </a>
      </div>
    );
  }
  const shown = bids.slice(0, 6);
  // Phones: two lines per bid (serial · result / chain · links). From 640 px: one row of five columns.
  const grid =
    "grid grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'s_r'_'c_t'] gap-x-3 sm:grid-cols-[3.5rem_8.5rem_6rem_minmax(0,1fr)_auto] sm:[grid-template-areas:'s_c_r_d_t']";
  return (
    <div className="mt-5 border-t border-divider pt-5">
      <h3 className="text-h3 font-semibold">Latest bids</h3>
      <div role="table" aria-label="Latest bids, newest first" className="mt-2 text-small">
        <div role="row" className={`${grid} hidden pb-1 text-label text-text-muted sm:grid`}>
          <span role="columnheader" className="[grid-area:s]">Serial</span>
          <span role="columnheader" className="[grid-area:c]">Chain</span>
          <span role="columnheader" className="[grid-area:r]">Result</span>
          <span role="columnheader" className="[grid-area:d]" title="Seconds from the bid's block to Lasna's decision, and to the settlement on its chain">
            Decided · settled
          </span>
          <span role="columnheader" className="[grid-area:t] pr-1 text-right">Transactions</span>
        </div>
        {shown.map((b) => {
          const c = chains[b.chain];
          const r = resultOf(b);
          const dec = secs(b.decision?.at, b.placedAt);
          const set = secs(b.settlement?.at, b.placedAt);
          const ser = serialOf(b);
          const pending = !ser && (b.settlement?.filled || (b.decision?.filled && !b.settlement));
          const tone = r.tone === "ink" ? "text-text" : r.tone === "back" ? "text-warning" : "text-text-muted";
          const s = settleLink(b, view.saleNo);
          return (
            <div role="row" key={`${b.chain}:${b.bidId}`} className={`${grid} items-center border-t border-divider pt-1.5 sm:min-h-11 sm:pt-0`}>
              <span role="cell" className="flex items-baseline gap-1 [grid-area:s]" title={pending ? "Reading this bid's serial from Lasna" : undefined}>
                {ser ? (
                  <>
                    <span className="text-text sm:hidden">No.</span>
                    <span className="num font-bold text-accent">{serial(ser)}</span>
                  </>
                ) : (
                  <span className="num text-text-muted">{pending ? "···" : "—"}</span>
                )}
                {demoWallets.has(b.bidder.toLowerCase()) && <span className="ml-1.5 text-label text-text-muted sm:hidden">demo</span>}
              </span>
              <span role="cell" className="flex min-w-0 items-center gap-x-2 [grid-area:c]">
                <ChainMark k={b.chain} />
                <span className="truncate">{c.short}</span>
                {demoWallets.has(b.bidder.toLowerCase()) && <span className="hidden text-label text-text-muted sm:inline">demo</span>}
              </span>
              <span role="cell" className={`text-right [grid-area:r] sm:text-left ${tone}`}>
                {r.word}
                {set !== undefined && <span className="tnum text-text-muted sm:hidden"> · {dur(set)}</span>}
              </span>
              <span role="cell" className="tnum hidden text-text-muted [grid-area:d] sm:block">
                {dec === undefined && set === undefined ? "—" : `${dur(dec)} · ${dur(set)}`}
              </span>
              <span role="cell" className="flex justify-end [grid-area:t]">
                <HopLink href={b.bidTx ? txUrl(c.explorer, b.bidTx) : addressUrl(c.explorer, c.desk)} label={`Bid ${b.bidId} on ${c.name}`}>
                  Bid
                </HopLink>
                {b.decision ? (
                  <HopLink href={txUrl(lasna.explorer, b.decision.tx)} label="Decision on Reactive Lasna">
                    Lasna
                  </HopLink>
                ) : (
                  <HopSlot />
                )}
                {s ? (
                  <HopLink href={s.href} label={`${s.text} on ${c.name}`}>
                    {s.text}
                  </HopLink>
                ) : (
                  <HopSlot />
                )}
              </span>
            </div>
          );
        })}
      </div>
      {bids.length > shown.length && (
        <p className="tnum mt-2 text-body text-text-muted lg:text-small">
          {bids.length - shown.length === 1 ? "1 earlier bid is" : `${bids.length - shown.length} earlier bids are`} in the{" "}
          <a className="underline underline-offset-4" href={`/audit/${view.saleId}`}>
            audit
          </a>
          .
        </p>
      )}
    </div>
  );
}

// Fixed-width slots, so Bid / Lasna / Mint line up down the column whichever hops exist yet.
const hop = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[4px] px-1.5 sm:w-[3.25rem] sm:px-0";

function HopLink({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`${label} (opens explorer)`}
      className={`${hop} text-text-muted decoration-1 underline-offset-4 transition-colors hover:bg-surface hover:text-text hover:underline`}
    >
      {children}
    </a>
  );
}

function HopSlot() {
  return (
    <span aria-hidden className={`${hop} text-divider`}>
      —
    </span>
  );
}

// ------------------------------------------------------------------ buying

type Phase =
  | { kind: "idle" }
  | { kind: "signing"; chain: ChainKey }
  | { kind: "sent"; chain: ChainKey; hash: Hex }
  | { kind: "placed"; bid: PlacedBid }
  | { kind: "error"; text: string; cancelled: boolean };

function PriceDigits({ wei }: { wei: bigint }) {
  const full = eth(wei, 9);
  return (
    <span className="num">
      {full.slice(0, -3)}
      <span className="text-[0.55em] text-text-muted">{full.slice(-3)}</span>
    </span>
  );
}

/**
 * The price so far, in ink, and the next stretch of the schedule, dashed, with each sold lot where it landed. The
 * window is opening → now plus a quarter more (at least a minute), so fills stay readable on a week-long sale; the
 * caption carries the whole schedule: opening price and day, floor and the day it is reached.
 */
function PriceChart({ view, now, price }: { view: SaleView; now: number; price: bigint }) {
  const p = view.params;
  const start = BigInt(p.startPrice);
  const floor = BigInt(p.floorPrice);
  const decay = BigInt(p.decayPerSecond);
  const t0 = p.startTime;
  const tFloor = decay > 0n ? t0 + Number((start - floor) / decay) : t0;
  const ahead = Math.max(60, Math.round((now - t0) / 4));
  const tEnd = now >= tFloor ? Math.max(now, t0 + 60) : Math.min(tFloor, now + ahead);
  const W = 320;
  const H = 96;
  const padY = 8;
  const ethOf = (wei: bigint) => Number(formatUnits(wei, 18));
  const hi = ethOf(start);
  const lo = ethOf(priceAt(p, tEnd));
  const x = (t: number) => ((Math.min(Math.max(t, t0), tEnd) - t0) / Math.max(tEnd - t0, 1)) * W;
  const y = (v: number) => padY + (1 - (v - lo) / Math.max(hi - lo, 1e-18)) * (H - 2 * padY);
  const fills = view.bids.filter((b) => b.settlement?.filled || b.decision?.filled);
  const nowX = x(now);
  const nowY = y(ethOf(price));
  const floorX = x(tFloor);
  const ran = now < tFloor ? `M0 ${y(hi)} L${nowX} ${nowY}` : `M0 ${y(hi)} L${floorX} ${y(ethOf(floor))} L${nowX} ${y(ethOf(floor))}`;
  const next = now < tFloor ? `M${nowX} ${nowY} L${x(tEnd)} ${y(lo)}` : "";
  const day = (t: number) => utcDay(t).split(",")[0];
  return (
    <figure className="mt-4">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-24 w-full"
          role="img"
          aria-label={`Price since opening: ${ethSig(start)} ETH at opening, ${ethSig(price)} ETH now, ${fills.length} lots sold along the way. The floor of ${ethSig(floor)} ETH is reached on ${day(tFloor)}.`}
        >
          <line x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} stroke="var(--color-divider)" vectorEffect="non-scaling-stroke" />
          {next && <path d={next} fill="none" stroke="var(--color-border)" strokeWidth="1.25" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
          <path d={ran} fill="none" stroke="var(--color-text)" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
          {fills.map((b) => {
            const px = x(b.placedAt);
            const py = y(ethOf(BigInt(b.paidWei)));
            return (
              <line
                key={`${b.chain}:${b.bidId}`}
                x1={px}
                y1={py - 8}
                x2={px}
                y2={py + 8}
                stroke={b.chain === "base" ? "var(--color-base)" : "var(--color-unichain)"}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              >
                <title>{`No. ${serial(serialOf(b))} · ${chains[b.chain].short} · ${ethSig(b.paidWei)} ETH`}</title>
              </line>
            );
          })}
        </svg>
        <span
          aria-hidden
          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface-raised bg-text"
          style={{ left: `${(nowX / W) * 100}%`, top: `${(nowY / H) * 100}%` }}
        />
      </div>
      <figcaption className="tnum mt-1.5 grid grid-cols-1 gap-x-3 gap-y-1 text-label text-text-muted min-[360px]:grid-cols-2">
        <span>
          Opened at {ethSig(start)} ETH
          <span className="block">on {day(t0)}</span>
        </span>
        <span className="min-[360px]:text-right">
          Floor {ethSig(floor)} ETH
          <span className="block">{now >= tFloor ? `reached ${day(tFloor)}` : `on ${day(tFloor)}`}</span>
        </span>
      </figcaption>
      <p className="mt-1.5 flex items-center gap-1.5 text-label text-text-muted">
        <span aria-hidden className="inline-block h-3 w-0.5 bg-base" />
        <span aria-hidden className="inline-block h-3 w-0.5 bg-unichain" />
        each lot sold, by chain
        <span aria-hidden className="ml-2 inline-block w-4 border-t border-dashed border-border" />
        the price ahead
      </p>
    </figure>
  );
}

export function Spinner() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 motion-safe:animate-spin">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ClosedPanel({ view, children }: { view: SaleView; children?: React.ReactNode }) {
  // The last lot's row waits until its serial is read; a sale can show sold out a moment before that.
  const last = view.sold > 0 ? view.bids.find((b) => serialOf(b) === view.sold) : undefined;
  const returned = view.counts.refunded + view.counts.reclaimed;
  return (
    <div className={panel}>
      <h2 id="buy-title" className="display text-h2">
        Sold out
      </h2>
      <p className="tnum mt-2 text-body">
        All {view.supply} lots are sold. Both chains have closed the sale; a new bid is refused and takes nothing.
      </p>
      <dl className="tnum mt-4 grid gap-2 border-t border-divider pt-3 text-small">
        {last && (
          <div className="flex justify-between gap-3">
            <dt className="whitespace-nowrap text-text-muted">Last lot</dt>
            <dd className="text-right">
              No. {serial(view.sold)} on {chains[last.chain].short} at {ethSig(last.paidWei)} ETH
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="whitespace-nowrap text-text-muted">Bids returned</dt>
          <dd className="text-right">{returned}, each on its own chain</dd>
        </div>
      </dl>
      <a href={`/audit/${view.saleId}`} className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Audit every serial on both chains
      </a>
      {children}
    </div>
  );
}

function useBidFee(chain: ChainKey) {
  const [fee, setFee] = useState<{ chain: ChainKey; wei: bigint } | null>(null);
  useEffect(() => {
    let live = true;
    bidFee(chain)
      .then((wei) => live && setFee({ chain, wei }))
      .catch(() => live && setFee(null));
    return () => {
      live = false;
    };
  }, [chain]);
  return fee?.chain === chain ? fee.wei : null;
}

function BuyPanel({ view, price, now, onPlaced }: { view: SaleView; price: bigint; now: number; onPlaced: (b: MyBid) => void }) {
  const [chain, setChain] = useState<ChainKey>("base");
  const [account, setAccount] = useState<Hex | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const busy = phase.kind === "signing" || phase.kind === "sent";
  const open = view.state[chain] === "active" && !view.closed;
  const decayGwei = Number(formatUnits(BigInt(view.params.decayPerSecond), 9));
  const fee = useBidFee(chain);

  const mine = useMemo(() => {
    if (phase.kind !== "placed") return null;
    return view.bids.find((b) => b.chain === phase.bid.chain && b.bidId === phase.bid.bidId) ?? null;
  }, [phase, view.bids]);

  const bid = useCallback(async () => {
    if (busy) return;
    try {
      setPhase({ kind: "signing", chain });
      const from = account ?? (await connect());
      setAccount(from);
      await switchTo(chain);
      await assertOpen(chain, view.saleId);
      const value = priceAt(view.params, Math.floor(Date.now() / 1000));
      const hash = await sendBid(chain, from, view.saleId, value);
      setPhase({ kind: "sent", chain, hash });
      const placed = await waitForBid(chain, hash);
      setPhase({ kind: "placed", bid: placed });
      onPlaced({ chain: placed.chain, bidId: placed.bidId });
    } catch (e) {
      const w = e instanceof WalletError ? e : null;
      setPhase({ kind: "error", text: w?.message ?? "Something failed before the bid was sent. Nothing was taken; try again.", cancelled: w?.cancelled ?? false });
    }
  }, [account, busy, chain, onPlaced, view.params, view.saleId]);

  const again = () => {
    setPhase({ kind: "idle" });
    onPlaced(null);
  };

  const tracker =
    phase.kind === "sent" || phase.kind === "placed" ? (
      <Tracker
        chain={phase.kind === "sent" ? phase.chain : phase.bid.chain}
        hash={phase.kind === "sent" ? phase.hash : phase.bid.txHash}
        placed={phase.kind === "placed" ? phase.bid : null}
        row={mine}
        now={now}
        saleNo={view.saleNo}
        reclaimAfter={view.params.reclaimAfter}
        account={account}
        onAgain={again}
      />
    ) : null;

  // A sale can close while your bid is in flight: the panel says so, and keeps following your bid to its end.
  if (view.closed) return <ClosedPanel view={view}>{tracker}</ClosedPanel>;

  const label = !open
    ? `Opening on ${chains[chain].name}…`
    : phase.kind === "signing"
      ? "Confirm in your wallet"
      : account
        ? `Bid at most ${ethCeil(price)} ETH on ${chains[chain].short}`
        : "Connect wallet to bid";

  return (
    <div className={panel}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="buy-title" className="text-h3 font-semibold">
          Buy a lot
        </h2>
        <a href="#sheet" className="tnum text-small text-text-muted underline-offset-4 hover:underline lg:hidden">
          {view.sold} of {view.supply} sold
        </a>
      </div>
      <p className="mt-3 text-small text-text-muted">Price this second</p>
      <p className="mt-1 text-[clamp(2rem,1.8rem+0.8vw,2.375rem)] leading-none font-semibold tracking-tight" aria-live="off">
        <PriceDigits wei={price} />
        <span className="ml-1.5 text-body font-semibold text-text-muted">ETH</span>
      </p>
      <p className="tnum mt-2 text-body text-text-muted lg:text-small">
        Falls {new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(decayGwei)} gwei every second, to a floor of {ethSig(view.params.floorPrice)}{" "}
        ETH.
      </p>

      {/* While a bid is in flight its three steps take the place of the chart and the button, so they stay in view. */}
      {tracker ?? (
        <>
          <PriceChart view={view} now={now} price={price} />
          <div className="mt-5">
            <ChainPicker value={chain} onChange={setChain} disabled={busy} legend="Bid from" />
          </div>
          <button
            type="button"
            onClick={bid}
            disabled={!open}
            aria-disabled={busy}
            className={`mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[6px] px-4 text-body font-semibold transition-[background-color,transform] duration-150 ${
              open ? "bg-accent text-white hover:bg-accent-strong active:scale-[0.98]" : "cursor-not-allowed border border-border text-text-muted"
            } ${busy ? "cursor-progress" : ""}`}
          >
            {busy && <Spinner />}
            {label}
          </button>
          <p className="tnum mt-2 flex flex-wrap justify-between gap-x-3 text-label text-text-muted">
            <span>{account ? <>Connected {shortHex(account)}</> : "MetaMask, Rabby or any browser wallet"}</span>
            {fee !== null && <span>+ network fee, about {ethSig(fee)} ETH</span>}
          </p>
          {phase.kind === "error" && (
            <div
              role={phase.cancelled ? "status" : "alert"}
              className={`mt-3 flex items-center justify-between gap-3 rounded-[4px] border px-3 text-small ${phase.cancelled ? "border-divider text-text-muted" : "border-danger/40 text-danger"}`}
            >
              <span className="py-2">{phase.text}</span>
              <button type="button" onClick={() => setPhase({ kind: "idle" })} className="inline-flex min-h-11 shrink-0 items-center font-semibold underline underline-offset-4">
                Dismiss
              </button>
            </div>
          )}
          <p className="mt-3 text-body text-text-muted lg:text-small">
            You pay the price of the second your bid lands, and anything above it comes straight back. If the sheet sells out first, your ETH comes back
            on {chains[chain].name}.
          </p>
        </>
      )}
    </div>
  );
}

type StepState = "done" | "active" | "waiting";

/** Step glyphs drawn as the note itself: a dashed blank while waiting, a framed note on the chain's underprint once done. */
function StepIcon({ s, chain }: { s: StepState; chain: ChainKey }) {
  if (s === "active")
    return (
      <span className="inline-flex w-5 justify-center text-text">
        <Spinner />
      </span>
    );
  return (
    <span
      aria-hidden
      className={`relative block h-3.5 w-5 shrink-0 rounded-[1px] border ${s === "done" ? `${chain === "base" ? "underprint-base" : "underprint-unichain"} border-text/70` : "border-dashed border-border"}`}
    >
      {s === "done" && <span className="absolute inset-[2px] border border-text/30" />}
    </span>
  );
}

function Tracker({
  chain,
  hash,
  placed,
  row,
  now,
  saleNo,
  reclaimAfter,
  account,
  onAgain,
}: {
  chain: ChainKey;
  hash: Hex;
  placed: PlacedBid | null;
  row: BidRow | null;
  now: number;
  saleNo: number;
  reclaimAfter: number;
  account: Hex | null;
  onAgain: () => void;
}) {
  const c = chains[chain];
  const d = row?.decision;
  const s = row?.settlement;
  const [reclaim, setReclaim] = useState<{ state: "idle" | "working" | "done" | "error"; text?: string }>({ state: "idle" });
  const since = placed ? Math.max(0, now - placed.placedAt) : 0;
  const serialNo = row ? serialOf(row) : 0;
  const settle = row ? settleLink(row, saleNo) : null;
  const steps: { label: string; state: StepState; value: React.ReactNode }[] = [
    {
      label: `Placed on ${c.short}`,
      state: placed ? "done" : "active",
      value: (
        <a className="num underline underline-offset-4" href={txUrl(c.explorer, hash)} target="_blank" rel="noreferrer">
          {shortHex(hash)}
        </a>
      ),
    },
    {
      label: "Decided on Lasna",
      state: d || s ? "done" : placed ? "active" : "waiting",
      value: d ? (
        <a className="underline underline-offset-4" href={txUrl(lasna.explorer, d.tx)} target="_blank" rel="noreferrer">
          {d.filled ? (
            <>
              No. <span className="num font-bold text-accent">{serial(d.serial)}</span>
            </>
          ) : (
            "sold out"
          )}
        </a>
      ) : s?.filled && serialNo ? (
        <span>
          No. <span className="num font-bold text-accent">{serial(serialNo)}</span>
        </span>
      ) : placed && !s ? (
        <span className="tnum text-text-muted">{since} s</span>
      ) : null,
    },
    {
      label: `Settled on ${c.short}`,
      state: s ? "done" : d ? "active" : "waiting",
      value:
        s && settle ? (
          <a className="underline underline-offset-4" href={settle.href} target="_blank" rel="noreferrer">
            {s.filled ? (serialNo ? "lot minted" : "minted · reading its number") : "ETH returned"}
          </a>
        ) : null,
    },
  ];
  const reclaimableIn = placed ? placed.placedAt + reclaimAfter - now : reclaimAfter;
  const stranded = placed && !s && !row?.reclaimed && reclaim.state !== "done";
  const takeBack = async () => {
    if (!account || !placed || reclaim.state === "working") return;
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
  const finished = Boolean(s || row?.reclaimed || reclaim.state === "done");

  return (
    <div className="mt-5 border-t border-divider pt-4" aria-live="polite">
      <h3 className="text-small font-semibold">{finished ? "Your bid" : "Your bid is on its way"}</h3>
      <ol className="mt-2 grid gap-0.5">
        {steps.map((st) => (
          <li key={st.label} className="flex min-h-9 items-center gap-2.5 text-small">
            <StepIcon s={st.state} chain={chain} />
            <span className={st.state === "waiting" ? "text-text-muted" : "text-text"}>{st.label}</span>
            <span className="ml-auto text-right">{st.value}</span>
          </li>
        ))}
      </ol>

      {s?.filled && placed && serialNo > 0 && (
        <div className="mt-4 flex items-center gap-4 rounded-[4px] border border-border bg-surface p-3">
          <span className={`${chain === "base" ? "underprint-base" : "underprint-unichain"} relative block h-14 w-24 shrink-0 rounded-[2px] border border-border`}>
            <span aria-hidden className="absolute inset-[3px] border border-text/35" />
            <span aria-hidden className="absolute inset-[6px] border border-text/15" />
            <span className="absolute top-[7px] left-[9px] text-label font-semibold text-text">{chain === "base" ? "B" : "U"}</span>
            <span className="num stamp-in absolute right-[9px] bottom-[6px] text-h3 leading-none font-bold text-accent">{serial(serialNo)}</span>
          </span>
          <span className="tnum text-small">
            <span className="block font-semibold">Lot No. {serial(serialNo)} is yours</span>
            <span className="block text-text-muted">
              Minted on {c.name} for {eth(placed.paid, 6)} ETH. It&apos;s outlined on the sheet.
            </span>
          </span>
        </div>
      )}
      {s && !s.filled && <p className="mt-3 text-small text-warning">The sheet sold out first. Your ETH came back on {c.name}.</p>}
      {row?.reclaimed && <p className="mt-3 text-small text-warning">Reclaimed: your ETH came back on {c.name}.</p>}

      {stranded && (
        <div className="mt-3">
          {reclaimableIn > 0 ? (
            <p className="tnum text-small text-text-muted">
              Usually a few seconds. If it still isn&apos;t settled in {Math.ceil(reclaimableIn / 60)} min, you can take your ETH back here.
            </p>
          ) : (
            <button
              type="button"
              onClick={takeBack}
              aria-disabled={reclaim.state === "working"}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[6px] border border-text px-4 text-body font-semibold transition-colors hover:bg-surface"
            >
              {reclaim.state === "working" && <Spinner />}
              {reclaim.state === "working" ? reclaim.text : `Take back ${eth(placed.paid, 6)} ETH`}
            </button>
          )}
        </div>
      )}
      {reclaim.state === "done" && <p className="mt-3 text-small text-warning">{reclaim.text}</p>}
      {reclaim.state === "error" && (
        <p role="alert" className="mt-3 text-small text-danger">
          {reclaim.text}
        </p>
      )}

      {finished && (
        <button type="button" onClick={onAgain} className="mt-3 inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4">
          Bid again
        </button>
      )}
    </div>
  );
}
