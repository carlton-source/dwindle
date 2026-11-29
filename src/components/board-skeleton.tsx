import { panel } from "./panel";

/** Loading, shaped like the board it becomes: blank framed notes on the sheet, and the buy panel's frame. */
export function BoardSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-6">
      <div className={`order-2 lg:order-none ${panel}`}>
        <p className="text-small text-text-muted">{label}</p>
        <div className="mt-5 grid grid-cols-10 gap-px p-2.5 opacity-70 motion-safe:animate-pulse">
          {Array.from({ length: 100 }, (_, i) => (
            <span key={i} className="relative h-10 bg-surface-raised shadow-[0_0_0_1px_var(--color-divider)] sm:h-11">
              <span className="absolute inset-[3px] border border-divider" />
            </span>
          ))}
        </div>
      </div>
      <div className={`order-1 min-h-[26rem] lg:order-none ${panel}`}>
        <p className="text-h3 font-semibold">Buy a lot</p>
        <p className="mt-3 text-small text-text-muted">Price this second</p>
        <div aria-hidden className="mt-2 h-9 w-56 max-w-full rounded-[3px] bg-divider motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
