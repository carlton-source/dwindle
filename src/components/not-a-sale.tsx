import Link from "next/link";

/** For an address that isn't a sale: what went wrong, and two ways on. A voided note, the sheet's own sign for "nothing here". */
export function NotASale({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col-reverse gap-8 py-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="max-w-[40rem]">
        <h1 className="display text-h1">{title}</h1>
        <p className="mt-3 text-lede text-text-muted">{body}</p>
        <div className="mt-6 flex flex-wrap gap-x-6">
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            Go to the live sale
          </Link>
          <Link href="/create" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            Create a sale
          </Link>
        </div>
      </div>
      <div aria-hidden className="relative h-24 w-48 shrink-0 bg-surface-raised shadow-[0_0_0_1px_var(--color-divider)] sm:h-28 sm:w-56 lg:mr-12">
        <span className="absolute inset-[5px] border border-text/30" />
        <span className="absolute inset-[9px] border border-text/15" />
        <span className="num absolute right-4 bottom-3 text-h3 text-text-muted line-through opacity-60">000</span>
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[14deg] border-2 border-text-muted px-2 text-h2 font-bold tracking-[0.2em] text-text-muted">VOID</span>
        </span>
      </div>
    </div>
  );
}
