import { connection } from "next/server";
import { Suspense } from "react";
import { SiteFooter, SiteHeader } from "@/components/chrome";
import { SaleBoard } from "@/components/sale-board";
import { featuredSale } from "@/lib/deployment";
import { readSale } from "@/lib/read-sale";
import { Opening } from "./opening";

export const metadata = { title: "Sale · Dwindle" };

export default function SalePage({ params }: { params: Promise<{ saleId: string }> }) {
  return (
    <>
      <SiteHeader current="sale" />
      <main className="mx-auto max-w-page px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <Suspense fallback={<p className="text-body text-text-muted">Reading the sale from both chains and Reactive Lasna…</p>}>
          <Board params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Board({ params }: { params: Promise<{ saleId: string }> }) {
  const { saleId } = await params;
  await connection();
  if (!/^0x[0-9a-fA-F]{64}$/.test(saleId)) {
    return <p role="alert" className="text-body text-danger">That isn&apos;t a sale id. A sale id is 32 bytes of hex.</p>;
  }
  const from = saleId.toLowerCase() === featuredSale.saleId ? featuredSale.fromBlock : undefined;
  const view = await readSale(saleId as `0x${string}`, from);
  if ("error" in view) {
    return view.error.includes("not registered") ? (
      <Opening saleId={saleId} />
    ) : (
      <p role="alert" className="text-body text-danger">Couldn&apos;t read the sale from the chains ({view.error}). Reload to try again.</p>
    );
  }
  return (
    <>
      <h1 className="text-h1 font-bold tracking-tight">Sale No. {view.saleNo}</h1>
      <p className="mt-2 mb-6 max-w-[65ch] text-body text-text-muted">One supply on Base Sepolia and Unichain Sepolia, counted once on Reactive Lasna.</p>
      <SaleBoard initial={view} />
    </>
  );
}
