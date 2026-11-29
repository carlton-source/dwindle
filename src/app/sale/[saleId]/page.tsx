import { connection } from "next/server";
import { Suspense } from "react";
import { BoardSkeleton } from "@/components/board-skeleton";
import { SiteFooter, SiteHeader } from "@/components/chrome";
import { NotASale } from "@/components/not-a-sale";
import { SaleBoard } from "@/components/sale-board";
import { featuredSale } from "@/lib/deployment";
import { readSale } from "@/lib/read-sale";
import { Opening } from "./opening";

export const metadata = { title: "Sale · Dwindle" };

export default function SalePage({ params }: { params: Promise<{ saleId: string }> }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-page px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <Suspense fallback={<BoardSkeleton label="Reading the sale from Base Sepolia, Unichain Sepolia and Reactive Lasna…" />}>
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
    return <NotASale title="That isn’t a sale id." body="A sale id is 0x followed by 64 hexadecimal characters, as in the link a sale's creator shares." />;
  }
  const from = saleId.toLowerCase() === featuredSale.saleId ? featuredSale.fromBlock : undefined;
  const view = await readSale(saleId as `0x${string}`, from);
  if ("error" in view) {
    return <Opening saleId={saleId} retrying={!view.error.includes("not registered")} />;
  }
  return (
    <>
      <h1 className="display text-h1">Sale No. {view.saleNo}</h1>
      <p className="mt-2 mb-6 max-w-[65ch] text-body text-text-muted">One supply on Base Sepolia and Unichain Sepolia, counted once on Reactive Lasna.</p>
      <SaleBoard initial={view} titled />
    </>
  );
}
