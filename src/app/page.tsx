import { cacheLife } from "next/cache";
import { SaleBoard } from "@/components/sale-board";
import { SiteFooter, SiteHeader } from "@/components/chrome";
import { featuredSale } from "@/lib/deployment";
import { readSale } from "@/lib/read-sale";

// The first screen arrives filled: the sheet's last real read, labelled with when it was taken. The client then
// reads the chains every 2 s. "minutes" keeps this read in the prerendered HTML (revalidated each minute).
async function featured() {
  "use cache";
  cacheLife("minutes");
  return readSale(featuredSale.saleId, featuredSale.fromBlock);
}

export default async function Home() {
  const view = await featured();
  return (
    <>
      <SiteHeader current="sale" />
      <main className="mx-auto max-w-page px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <div className="max-w-[46rem]">
          <h1 className="display text-[clamp(2.25rem,1.9rem+1.6vw,3.25rem)] leading-[1.05] text-balance">Never one unit too many.</h1>
          <p className="mt-2 text-lede text-pretty text-text-muted">
            <span className="text-text">One supply sells on two chains at once, and every losing bid comes back on its own chain.</span>{" "}
            Bids land on Base Sepolia or Unichain Sepolia; one reactive contract on Reactive Lasna counts every lot.
          </p>
        </div>
        <div className="mt-6">
          {"error" in view ? (
            <p role="alert" className="rounded-lg border border-danger/40 bg-surface-raised p-4 text-body text-danger">
              Couldn&apos;t read the sale from the chains ({view.error}). The page tries again on the next visit; the
              contracts are linked below.
            </p>
          ) : (
            <SaleBoard initial={view} />
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
