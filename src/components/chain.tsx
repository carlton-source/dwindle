import { chains, type ChainKey } from "@/lib/deployment";

export const chainLetter = { base: "B", unichain: "U" } as const;

// Official marks, unchanged: Base "The Square" (github.com/base/brand-kit, logo/TheSquare/Digital/Base_square_blue.svg)
// and the Unichain icon (unichain.org/brand-kit, "Unichain Icon - Vibrant.svg"). Fetched 2026-11-29.
export const BRAND = { base: "#0000FF", unichain: "#F50DB4" } as const;

/** A chain's official mark. `mono` draws it in currentColor (on a filled background). */
export function ChainMark({ k, mono = false, className = "size-[1.125rem]" }: { k: ChainKey; mono?: boolean; className?: string }) {
  const fill = mono ? "currentColor" : BRAND[k];
  return k === "base" ? (
    <svg aria-hidden viewBox="0 0 1280 1280" className={`shrink-0 ${className}`}>
      <path
        fill={fill}
        d="M0,101.12c0-34.64,0-51.95,6.53-65.28,6.25-12.76,16.56-23.07,29.32-29.32C49.17,0,66.48,0,101.12,0h1077.76c34.63,0,51.96,0,65.28,6.53,12.75,6.25,23.06,16.56,29.32,29.32,6.52,13.32,6.52,30.64,6.52,65.28v1077.76c0,34.63,0,51.96-6.52,65.28-6.26,12.75-16.57,23.06-29.32,29.32-13.32,6.52-30.65,6.52-65.28,6.52H101.12c-34.64,0-51.95,0-65.28-6.52-12.76-6.26-23.07-16.57-29.32-29.32-6.53-13.32-6.53-30.65-6.53-65.28V101.12Z"
      />
    </svg>
  ) : (
    <svg aria-hidden viewBox="0 0 245 244" className={`shrink-0 ${className}`}>
      <path
        fill={fill}
        d="M244.729 119.679C178.601 119.679 125.051 66.0743 125.051 0H120.408V119.679H0.729492V124.321C66.8578 124.321 120.408 177.926 120.408 244H125.051V124.321H244.729V119.679Z"
      />
    </svg>
  );
}

/** The one chain control, shared by bidding and creating a sale. */
export function ChainPicker({
  value,
  onChange,
  disabled,
  legend,
  hint,
}: {
  value: ChainKey;
  onChange: (k: ChainKey) => void;
  disabled?: boolean;
  legend: string;
  hint?: string;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="text-small text-text-muted">{legend}</legend>
      {hint && <p className="text-small text-text-muted">{hint}</p>}
      <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-[6px] border border-border p-1">
        {(["base", "unichain"] as const).map((k) => (
          <label
            key={k}
            className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[4px] px-2 text-body font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-text ${
              value === k
                ? k === "base"
                  ? "bg-base/10 text-text shadow-[inset_0_0_0_1px_var(--color-text)]"
                  : "bg-unichain/10 text-text shadow-[inset_0_0_0_1px_var(--color-text)]"
                : "text-text-muted hover:bg-surface hover:text-text"
            }`}
          >
            <input type="radio" name={legend} value={k} checked={value === k} onChange={() => onChange(k)} className="sr-only" />
            <ChainMark k={k} />
            {chains[k].short}
            <span className="sr-only"> ({chains[k].name})</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
