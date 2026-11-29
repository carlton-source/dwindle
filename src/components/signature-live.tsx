"use client";

import { useState } from "react";
import type { LastRead } from "@/lib/last-read";

// Client half: starts from the server's last read, then goes live.
// Subscribe or poll here and call setState with fresh reads; keep the "as of" label true.
export function SignatureLive<T>({ initial, label }: { initial: LastRead<T>; label: string }) {
  const [state] = useState(initial);

  return (
    <section aria-label="Signature component" className="mt-10 rounded-lg border border-border bg-surface-raised p-4 sm:p-6">
      <p className="text-body">
        {state.value === null
          ? "The signature component goes here: the product's own object, drawn in its domain's notation."
          : String(state.value)}
      </p>
      <p className="mt-4 text-small text-text-muted">
        <time dateTime={state.readAt}>{label}</time>
      </p>
    </section>
  );
}
