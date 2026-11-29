"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Shown until Reactive Lasna has registered a just-created sale; refreshes into the live board when it has.
export function Opening({ saleId }: { saleId: string }) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(async () => {
      setSeconds((s) => s + 2);
      const r = await fetch(`/api/sale/${saleId}`, { cache: "no-store" }).catch(() => null);
      if (r?.ok) router.refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [router, saleId]);
  return (
    <p aria-live="polite" className="mt-6 rounded-lg border border-dashed border-border bg-surface-raised/80 p-4 text-body">
      Waiting for Reactive Lasna to register this sale and open it on both chains… <span className="num text-text-muted">{seconds} s</span>
    </p>
  );
}
