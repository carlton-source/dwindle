import type { BidRow, Note } from "@/lib/read-sale";
import { chainLetter } from "./chain";
import { chains, lasna, txUrl } from "@/lib/deployment";
import { serial } from "@/lib/format";

/** A bid's serial from Lasna's decision, or from its settlement when the decision isn't read yet. */
export function serialOf(b: BidRow): number {
  return b.decision?.filled ? b.decision.serial : b.settlement?.filled ? b.settlement.serial : 0;
}

// The signature component: the whole supply as one uncut press sheet, ten notes to a row. Each note is framed like a
// banknote, with its serial printed bottom-right. Unsold notes are printed but unnumbered in ink: the serial is there
// in the muted tint. A note is decided on Lasna first (dashed frame, serial in outline), then stamped when its lot is
// minted on the buyer's chain (serial inked in numbering-machine red over that chain's guilloche underprint).
// Crop marks sit at the sheet's corners; a short last row is trimmed paper, not empty notes.
export function Sheet({
  notes,
  fresh,
  mine,
  digits,
  label = "The sheet: one numbered lot per unit of supply",
}: {
  notes: Note[];
  fresh: ReadonlySet<number>;
  /** The connected bidder's own serial, outlined in ink. */
  mine?: number;
  /** Serial width; defaults to the sheet's own size. */
  digits?: number;
  label?: string;
}) {
  const width = digits ?? Math.max(3, String(notes.length).length);
  return (
    <div className="relative p-2.5">
      <CropMarks />
      <ol aria-label={label} className="grid grid-cols-10 gap-px">
        {notes.map((n) => (
          <li key={n.serial} className="bg-surface-raised shadow-[0_0_0_1px_var(--color-divider)]">
            <NoteCell n={n} width={width} fresh={fresh.has(n.serial)} mine={mine === n.serial} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function CropMarks() {
  const m = "absolute bg-text/45";
  return (
    <span aria-hidden>
      <span className={`${m} top-2.5 left-0 h-px w-1.5`} />
      <span className={`${m} top-0 left-2.5 h-1.5 w-px`} />
      <span className={`${m} top-2.5 right-0 h-px w-1.5`} />
      <span className={`${m} top-0 right-2.5 h-1.5 w-px`} />
      <span className={`${m} bottom-2.5 left-0 h-px w-1.5`} />
      <span className={`${m} bottom-0 left-2.5 h-1.5 w-px`} />
      <span className={`${m} right-0 bottom-2.5 h-px w-1.5`} />
      <span className={`${m} right-2.5 bottom-0 h-1.5 w-px`} />
    </span>
  );
}

function NoteCell({ n, width, fresh, mine }: { n: Note; width: number; fresh: boolean; mine: boolean }) {
  const s = serial(n.serial, width);
  const chain = n.chain ? chains[n.chain] : null;
  const tint = n.chain === "base" ? "underprint-base" : n.chain === "unichain" ? "underprint-unichain" : "";
  const taken = n.state !== "unsold";
  const label =
    (n.state === "unsold"
      ? `Lot ${s}: unsold`
      : n.state === "decided"
        ? `Lot ${s}: decided on Reactive Lasna for ${chain?.name}, settling`
        : n.state === "voided"
          ? `Lot ${s}: voided, the bid was reclaimed before its fill arrived`
          : `Lot ${s}: sold on ${chain?.name}, minted`) + (mine ? " (yours)" : "");

  const body = (
    <span
      className={[
        "relative flex h-10 flex-col items-center justify-center gap-0.5 sm:block sm:h-11",
        n.state === "settled" || n.state === "decided" ? tint : "",
        fresh ? "press-in" : "",
      ].join(" ")}
    >
      {/* the note's printed frame: one hairline, two on a sold note where there is room */}
      <span
        aria-hidden
        className={[
          "pointer-events-none absolute inset-[3px] border",
          n.state === "settled" ? "border-text/35" : n.state === "decided" ? "border-dashed border-accent/70" : "border-divider",
          mine ? "border-2 border-text" : "",
        ].join(" ")}
      />
      {n.state === "settled" && <span aria-hidden className="pointer-events-none absolute inset-[6px] hidden border border-text/15 sm:block" />}

      {taken && (
        <span aria-hidden className="relative text-label leading-none font-semibold text-text max-[359px]:hidden sm:absolute sm:top-[7px] sm:left-[8px]">
          {n.state === "voided" ? "" : n.chain ? chainLetter[n.chain] : ""}
        </span>
      )}
      {n.state === "voided" && (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[18deg] text-label font-bold tracking-[0.12em] text-text-muted">VOID</span>
        </span>
      )}
      <span
        className={[
          "num relative text-label leading-none sm:absolute sm:right-[8px] sm:bottom-[7px]",
          n.state === "unsold" ? "text-text-muted" : "font-bold text-accent sm:text-small",
          n.state === "decided" ? "[-webkit-text-stroke:0.75px_var(--color-accent)] [color:transparent]" : "",
          n.state === "voided" ? "font-normal text-text-muted line-through opacity-60" : "",
          fresh ? "stamp-in" : "",
        ].join(" ")}
      >
        {s}
      </span>
    </span>
  );

  const href =
    n.state === "settled" && chain && n.settleTx
      ? txUrl(chain.explorer, n.settleTx)
      : n.decisionTx
        ? txUrl(lasna.explorer, n.decisionTx)
        : null;
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className="block transition-[filter] duration-150 hover:brightness-95 focus-visible:relative focus-visible:z-10"
    >
      {body}
    </a>
  ) : (
    <span aria-label={label} title={label} className="block">
      {body}
    </span>
  );
}
