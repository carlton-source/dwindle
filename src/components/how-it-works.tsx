import type { CSSProperties } from "react";
import type { Hex } from "viem";
import { chains, lasna, lotUrl, txUrl, type ChainKey } from "@/lib/deployment";
import { eth, serial, shortHex, utc } from "@/lib/format";
import { exampleSale, losing, pinned, reclaimTx, repo, winning, type Route, type RouteStep } from "@/lib/route-example";
import { chainLetter, ChainMark } from "./chain";
import { MotionScene } from "./motion-scene";
import { panel } from "./panel";

// How one count serves two chains, shown on a real race: two bids for the last lot of Sale No. 3, one on each chain,
// drawn as a sequence diagram with three lifelines (Base Sepolia, Reactive Lasna in the middle, Unichain Sepolia), in
// the order Lasna decided them. Events are dated by their own chain's block (chains' clocks differ by a second, so no
// times are compared across chains). Then the terms of a bid, each with its proof. Server-rendered: link previews and
// readers without JavaScript get the whole diagram; MotionScene only replays it.

type Lane = ChainKey | "lasna";
const laneIndex: Record<Lane, number> = { base: 0, lasna: 1, unichain: 2 };
const laneName: Record<Lane, string> = { base: chains.base.name, lasna: lasna.name, unichain: chains.unichain.name };
const laneShort: Record<Lane, string> = { base: chains.base.short, lasna: "Lasna", unichain: chains.unichain.short };
const explorerOf = (l: Lane) => (l === "lasna" ? lasna.explorer : chains[l].explorer);
const n = (x: number) => x.toLocaleString("en-US");
const beat = (b: number) => ({ "--b": b }) as CSSProperties;

function TxLink({ lane, tx }: { lane: Lane; tx: Hex }) {
  return (
    <a
      href={txUrl(explorerOf(lane), tx)}
      target="_blank"
      rel="noreferrer"
      aria-label={`Transaction ${shortHex(tx)} on ${laneName[lane]} (opens explorer)`}
      className="num -my-2 inline-flex min-h-11 items-center text-label text-text-muted underline decoration-1 underline-offset-4 hover:text-text"
    >
      {shortHex(tx)}
    </a>
  );
}

/** Where an event happened: its chain's block, the full timestamp on hover. */
function BlockRef({ lane, step }: { lane: Lane; step: RouteStep }) {
  return (
    <span className="tnum" title={`${laneName[lane]} block ${n(step.block)}, ${utc(step.at)} on that chain's clock`}>
      {laneShort[lane]} block {n(step.block)}
    </span>
  );
}

/** A note from the sheet: printed and stamped for a minted lot, blank with REFUND across it for a returned bid. */
function MiniNote({ r }: { r: Route }) {
  if (r.serial === 0)
    return (
      <span aria-hidden className="relative block h-11 w-[4.5rem] shrink-0 bg-surface-raised shadow-[0_0_0_1px_var(--color-divider)]">
        <span className="absolute inset-[3px] border border-divider" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[14deg] border border-warning px-1 text-label font-bold tracking-[0.12em] text-warning">REFUND</span>
        </span>
      </span>
    );
  return (
    <span
      aria-hidden
      className={`${r.chain === "base" ? "underprint-base" : "underprint-unichain"} relative block h-11 w-[4.5rem] shrink-0 shadow-[0_0_0_1px_var(--color-divider)]`}
    >
      <span className="absolute inset-[3px] border border-text/35" />
      <span className="absolute inset-[6px] border border-text/15" />
      <span className="absolute top-[6px] left-[8px] text-label leading-none font-semibold">{chainLetter[r.chain]}</span>
      <span data-stamp className="num absolute right-[8px] bottom-[6px] text-small leading-none font-bold text-accent">
        {serial(r.serial)}
      </span>
    </span>
  );
}

type Event = { key: string; lane: Lane; beat: number; kind: string; tone?: "back"; step: RouteStep; body: React.ReactNode; note?: Route };

const won = winning;
const lost = losing;
const events: Event[] = [
  {
    key: "won-bid",
    lane: won.chain,
    beat: 0,
    kind: `Bid ${won.bidId} placed`,
    step: won.placed,
    body: (
      <>
        <span className="tnum">{eth(won.paidWei, 9)}</span> ETH held by the desk
      </>
    ),
  },
  {
    key: "lost-bid",
    lane: lost.chain,
    beat: 0,
    kind: `Bid ${lost.bidId} placed`,
    step: lost.placed,
    body: (
      <>
        <span className="tnum">{eth(lost.paidWei, 9)}</span> ETH held by the desk
      </>
    ),
  },
  {
    key: "won-dec",
    lane: "lasna",
    beat: 2,
    kind: "Decided",
    step: won.decided,
    body: (
      <>
        {chains[won.chain].short} bid {won.bidId} gets No. <span className="num font-bold text-accent">{serial(won.serial)}</span>, the last of{" "}
        {exampleSale.supply}
      </>
    ),
  },
  {
    key: "lost-dec",
    lane: "lasna",
    beat: 3,
    kind: "Decided, one block later",
    step: lost.decided,
    body: (
      <>
        {chains[lost.chain].short} bid {lost.bidId}: refund, the count is full
      </>
    ),
  },
  {
    key: "won-set",
    lane: won.chain,
    beat: 5,
    kind: `Minted, ${won.settled.at - won.placed.at} s after the bid`,
    step: won.settled,
    note: won,
    body: <>Lot No. {serial(won.serial)} to the bidder</>,
  },
  {
    key: "lost-set",
    lane: lost.chain,
    beat: 5,
    kind: `Refunded, ${lost.settled.at - lost.placed.at} s after the bid`,
    tone: "back",
    step: lost.settled,
    note: lost,
    body: (
      <>
        <span className="tnum">{eth(lost.paidWei, 9)}</span> ETH back on {chains[lost.chain].short}
      </>
    ),
  },
];

const hops: { key: string; from: Lane; to: Lane; beat: number; label: string }[] = [
  { key: "won-log", from: won.chain, to: "lasna", beat: 1, label: "log delivered" },
  { key: "lost-log", from: lost.chain, to: "lasna", beat: 1, label: "log delivered" },
  { key: "won-cb", from: "lasna", to: won.chain, beat: 4, label: `callback to ${chains[won.chain].short}` },
  { key: "lost-cb", from: "lasna", to: lost.chain, beat: 4, label: `callback to ${chains[lost.chain].short}` },
];

/** One event on a lifeline: a printed slip. Settlements carry the note they printed, or didn't. */
function Slip({ e }: { e: Event }) {
  return (
    <div className="rounded-[3px] border border-border bg-surface-raised px-3 pt-2 pb-1">
      <div className={e.note ? "flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-3" : ""}>
        {e.note && <MiniNote r={e.note} />}
        <div className="min-w-0">
          <p className={`text-label font-semibold tracking-[0.06em] uppercase ${e.tone === "back" ? "text-warning" : "text-text"}`}>{e.kind}</p>
          <p className="mt-1 text-small leading-snug text-pretty">{e.body}</p>
        </div>
      </div>
      <p className="mt-0.5 flex flex-wrap items-center justify-between gap-x-3 text-label text-text-muted">
        <BlockRef lane={e.lane} step={e.step} />
        <TxLink lane={e.lane} tx={e.step.tx} />
      </p>
    </div>
  );
}

/** Lasna has no mark of ours to use: a small ink diamond, the hub both chains report to. */
function HubMark() {
  return (
    <span aria-hidden className="inline-flex size-[1.125rem] shrink-0 items-center justify-center">
      <span className="size-2.5 rotate-45 bg-text" />
    </span>
  );
}

const LaneMark = ({ lane }: { lane: Lane }) => (lane === "lasna" ? <HubMark /> : <ChainMark k={lane} />);

function LaneHead({ lane }: { lane: Lane }) {
  return (
    <div className="text-center">
      <p className="flex items-center justify-center gap-2 font-semibold">
        <LaneMark lane={lane} />
        {laneName[lane]}
      </p>
      <p className="mt-0.5 text-label text-text-muted">{lane === "lasna" ? "DwindleBook: the one count" : "DwindleDesk: bids, mints, refunds"}</p>
    </div>
  );
}

// Desktop rows: heads, the two bids, their logs, Lasna's two decisions, the two callbacks, the two settlements.
const rowOf = (beatNo: number) => [2, 3, 4, 5, 6, 7][beatNo];

/** An arrow between lifelines, from one lane's centre to the other's, with its caption just above the line. */
function Hop({ from, to, label, beat: b }: { from: Lane; to: Lane; label: string; beat: number }) {
  const a = laneIndex[from];
  const z = laneIndex[to];
  const rightward = z > a;
  return (
    <div
      data-beat
      className="flex h-12 flex-col justify-end pb-2"
      style={{ ...beat(b), gridRow: rowOf(b), gridColumn: `${Math.min(a, z) * 2 + 2} / ${Math.max(a, z) * 2 + 2}` }}
    >
      <span className="px-2 text-center text-label text-text-muted">{label}</span>
      <span aria-hidden data-draw className={`relative mt-1 block h-px bg-text ${rightward ? "mr-2 origin-left" : "ml-2 origin-right"}`}>
        <svg viewBox="0 0 8 8" className={`absolute top-1/2 size-2 -translate-y-1/2 ${rightward ? "-right-px" : "-left-px rotate-180"}`}>
          <path d="M0 0 8 4 0 8z" fill="var(--color-text)" />
        </svg>
      </span>
    </div>
  );
}

function Diagram() {
  return (
    <div className="relative hidden md:block" style={{ "--lead": "450ms" } as CSSProperties}>
      {[1, 3, 5].map((c) => (
        <span key={c} aria-hidden data-lifeline className="absolute top-16 bottom-0 w-px origin-top bg-divider" style={{ left: `${(c / 6) * 100}%` }} />
      ))}
      <div className="relative grid grid-cols-6 gap-y-1">
        {(["base", "lasna", "unichain"] as const).map((l) => (
          <div key={l} className="col-span-2 h-16 px-2" style={{ gridRow: 1, gridColumnStart: laneIndex[l] * 2 + 1 }}>
            <LaneHead lane={l} />
          </div>
        ))}
        {events.map((e) => (
          <div
            key={e.key}
            data-beat
            className="col-span-2 px-3 lg:px-5"
            style={{ ...beat(e.beat), gridRow: rowOf(e.beat), gridColumnStart: laneIndex[e.lane] * 2 + 1 }}
          >
            <Slip e={e} />
          </div>
        ))}
        {hops.map((h) => (
          <Hop key={h.key} from={h.from} to={h.to} label={h.label} beat={h.beat} />
        ))}
      </div>
    </div>
  );
}

/** Phones: the same race as one vertical timeline in Lasna's order, the lane named on every step. */
function Timeline() {
  const between: Record<number, string> = { 2: "Both logs go to Lasna, which decides them in order", 5: "Each answer goes back to the bid's own chain" };
  return (
    <ol className="grid md:hidden" style={{ "--lead": "0ms", "--gap": "380ms" } as CSSProperties}>
      {events.map((e, i) => {
        const caption = i > 0 && events[i - 1].beat !== e.beat ? between[e.beat] : undefined;
        return (
          <li key={e.key} data-beat style={beat(i)}>
            {caption && (
              <p className="flex items-center gap-2 py-2 pl-[0.5625rem] text-label text-text-muted">
                <span aria-hidden className="h-6 w-px bg-text" />
                {caption}
              </p>
            )}
            <p className={`mb-1 flex items-center gap-1.5 text-label font-semibold ${i > 0 && !caption ? "mt-3" : ""}`}>
              <LaneMark lane={e.lane} />
              {laneName[e.lane]}
            </p>
            <Slip e={e} />
          </li>
        );
      })}
    </ol>
  );
}

const ext = "underline decoration-1 underline-offset-4 hover:decoration-2";
// Proof links: full-height targets on touch, one per line.
const proofLink = `${ext} inline-flex min-h-11 items-center sm:min-h-0 sm:py-px`;

function Term({ i, children, proof }: { i: number; children: React.ReactNode; proof: React.ReactNode }) {
  return (
    <li data-beat style={beat(i)} className="grid gap-x-8 gap-y-1 border-b border-divider py-3.5 sm:grid-cols-[minmax(0,1fr)_15rem]">
      <p className="text-body text-pretty lg:text-small">{children}</p>
      <p className="num flex flex-col text-label sm:items-end sm:text-right">{proof}</p>
    </li>
  );
}

export function HowItWorks({ reclaimMinutes, exampleLot }: { reclaimMinutes: number | null; exampleLot: { saleNo: number; serial: number; chain: ChainKey } | null }) {
  const lotToken = exampleLot ? String(exampleLot.saleNo * 1_000_000 + exampleLot.serial) : null;
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="mt-14 scroll-mt-12 sm:mt-20">
      <div className="max-w-[46rem]">
        <h2 id="how-title" className="display text-h2 text-balance">
          How one count serves two chains
        </h2>
        <p className="mt-2 text-lede text-pretty text-text-muted">
          <span className="text-text">Each chain takes its own bids, but neither decides them.</span> Every bid&apos;s log goes to one contract on
          Reactive Lasna, which keeps the only count: the bid gets the next serial or, once the count is full, a refund. The answer goes back to
          the chain the bid came from.
        </p>
      </div>

      <figure className={`mt-6 ${panel}`}>
        <figcaption className="mb-5 max-w-[46rem] text-small text-pretty">
          <span className="font-semibold">The race for the last lot of Sale No. {exampleSale.saleNo}.</span>{" "}
          <span className="text-text-muted">
            Two bids, one on each chain, for lot {serial(exampleSale.supply)} of {exampleSale.supply}. Lasna decided them one block apart: the first
            took the lot, the second was refunded.
          </span>
        </figcaption>
        <MotionScene replay="Replay the race" threshold={0.25}>
          <Diagram />
          <Timeline />
        </MotionScene>
        <p className="mt-5 border-t border-divider pt-4 text-small text-pretty text-text-muted">
          Real transactions from{" "}
          <a className={ext} href={`/sale/${exampleSale.saleId}`}>
            Sale No. {exampleSale.saleNo}
          </a>
          , sold out by one burst of {exampleSale.bidsFired} bids from the project&apos;s own wallets on 29 Nov. Each event is dated by its own
          chain&apos;s block, linked to its transaction; seconds are measured on the bid&apos;s own chain.{" "}
          <a className={ext} href={`${repo}/blob/main/${exampleSale.record}`} target="_blank" rel="noreferrer">
            All {exampleSale.bidsFired} bids
          </a>
          .
        </p>
      </figure>

      <div className="mt-10">
        <h3 className="display text-h3">The terms of a bid, and their proof</h3>
        <MotionScene threshold={0.2}>
          <ol className="mt-3 border-t border-text" style={{ "--gap": "70ms" } as CSSProperties}>
            <Term
              i={0}
              proof={
                <a className={proofLink} href={`${pinned}/contracts/src/DwindleDesk.sol#L185-L199`} target="_blank" rel="noreferrer">
                  DwindleDesk.bid() L185–199
                </a>
              }
            >
              <span className="font-semibold">You pay the price of the second your bid lands.</span>{" "}
              <span className="text-text-muted">Anything you sent above it comes back in the same transaction.</span>
            </Term>
            <Term
              i={1}
              proof={
                <>
                  <a className={proofLink} href={`/audit/${exampleSale.saleId}`}>
                    Audit, Sale No. {exampleSale.saleNo}
                  </a>
                  <a className={proofLink} href={`${pinned}/contracts/test/DwindleInvariant.t.sol#L114-L150`} target="_blank" rel="noreferrer">
                    4 invariants
                  </a>
                </>
              }
            >
              <span className="font-semibold">Every bid ends filled or refunded, on the chain it came from.</span>{" "}
              <span className="text-text-muted">No serial is printed twice, and none past the supply, however the two chains&apos; bids interleave.</span>
            </Term>
            <Term
              i={2}
              proof={
                <a className={proofLink} href={txUrl(chains.base.explorer, reclaimTx)} target="_blank" rel="noreferrer">
                  Reclaim {shortHex(reclaimTx)}
                </a>
              }
            >
              <span className="font-semibold">If Reactive stalls, your ETH isn&apos;t stuck.</span>{" "}
              <span className="text-text-muted">
                After the sale&apos;s reclaim window{reclaimMinutes ? ` (${reclaimMinutes} min here)` : ""} you can take an unsettled bid back; a fill
                that arrives later is voided.
              </span>
            </Term>
            <Term
              i={3}
              proof={
                exampleLot && lotToken ? (
                  <a className={proofLink} href={lotUrl(chains[exampleLot.chain].explorer, chains[exampleLot.chain].desk, lotToken)} target="_blank" rel="noreferrer">
                    Token {lotToken}
                  </a>
                ) : (
                  <span className="text-text-muted">no lot minted yet</span>
                )
              }
            >
              <span className="font-semibold">You receive an ERC-721 lot</span>{" "}
              <span className="text-text-muted">on the chain you bid from. Its token id is the sale number × 1,000,000 + the serial.</span>
            </Term>
            <Term
              i={4}
              proof={
                <a className={proofLink} href="#buy-title">
                  Fee, under the bid button
                </a>
              }
            >
              <span className="font-semibold">Not covered: the network fee,</span>{" "}
              <span className="text-text-muted">
                shown under the bid button, which no refund returns. And the price only falls, so a bid placed early pays more than one placed later,
                with no rebate.
              </span>
            </Term>
          </ol>
        </MotionScene>
      </div>
    </section>
  );
}
