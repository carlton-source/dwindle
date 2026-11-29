import type { Note } from "@/lib/read-sale";
import { chains, lasna, txUrl } from "@/lib/deployment";
import { serial } from "@/lib/format";

export const chainLetter = { base: "B", unichain: "U" } as const;

// The signature component: the whole supply as one uncut press sheet. Notes meet at hairline cut lines, as on a
// printed sheet before cutting. A note is decided on Lasna first (serial in outline), then stamped when its lot is
// minted on the buyer's chain (serial inked in numbering-machine red over that chain's underprint).
export function Sheet({ notes, fresh }: { notes: Note[]; fresh: ReadonlySet<number> }) {
  const width = Math.max(3, String(notes.length).length);
  return (
    <ol
      aria-label="The sheet: one note per unit, numbered"
      className="grid grid-cols-10 gap-px overflow-hidden rounded-[4px] border border-border bg-divider sm:grid-cols-20 lg:grid-cols-10 xl:grid-cols-20"
    >
      {notes.map((n) => (
        <li key={n.serial} className="bg-surface-raised">
          <NoteCell n={n} width={width} fresh={fresh.has(n.serial)} />
        </li>
      ))}
    </ol>
  );
}

function NoteCell({ n, width, fresh }: { n: Note; width: number; fresh: boolean }) {
  const s = serial(n.serial, width);
  const chain = n.chain ? chains[n.chain] : null;
  const tint = n.chain === "base" ? "underprint-base" : n.chain === "unichain" ? "underprint-unichain" : "";
  const label =
    n.state === "unsold"
      ? `Note ${s}: unsold`
      : n.state === "decided"
        ? `Note ${s}: decided on Reactive Lasna for ${chain?.name}, settling`
        : n.state === "voided"
          ? `Note ${s}: voided, the bid was reclaimed before its fill arrived`
          : `Note ${s}: sold on ${chain?.name}, lot minted`;

  const body = (
    <span
      className={[
        "relative flex h-10 flex-col items-center justify-center gap-0.5 sm:h-11",
        n.state === "settled" ? tint : "",
        n.state === "decided" ? `${tint} outline outline-1 -outline-offset-[3px] outline-dashed outline-accent/60` : "",
      ].join(" ")}
    >
      {n.state !== "unsold" && (
        <span aria-hidden className="text-label leading-none font-semibold text-text">
          {n.state === "voided" ? "Void" : n.chain ? chainLetter[n.chain] : ""}
        </span>
      )}
      <span
        className={[
          "num text-label leading-none",
          n.state === "unsold" ? "text-text-muted/80" : "font-bold text-accent",
          n.state === "decided" ? "[-webkit-text-stroke:0.75px_var(--color-accent)] [color:transparent]" : "",
          n.state === "voided" ? "font-normal text-text-muted line-through" : "",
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
