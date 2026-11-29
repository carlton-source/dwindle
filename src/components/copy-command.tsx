"use client";

import { useState } from "react";

/** A shell command a reader can copy: scrolls sideways on a phone, with a fade that says there is more. */
export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2000);
  };
  return (
    <div className="mt-2 flex items-stretch rounded-[4px] border border-divider bg-surface-raised/90">
      <div className="relative min-w-0 flex-1">
        <pre className="overflow-x-auto px-3 py-2.5 text-small">
          <code className="num">{command}</code>
        </pre>
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface-raised to-transparent" />
      </div>
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-11 min-w-16 shrink-0 items-center justify-center border-l border-divider px-3 text-small font-semibold transition-colors hover:bg-surface"
      >
        <span aria-live="polite">{copied === "done" ? "Copied" : copied === "failed" ? "Select it" : "Copy"}</span>
      </button>
    </div>
  );
}
