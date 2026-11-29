import { cacheLife } from "next/cache";
import { SaleBoard } from "@/components/sale-board";
import { addressUrl, chains, featuredSale, lasna } from "@/lib/deployment";
import { readSale } from "@/lib/read-sale";
import site from "@/lib/site.json";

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
      <header className="bg-surface-ink text-text-on-ink">
        <div className="mx-auto flex max-w-page items-center gap-6 px-4 py-3 sm:px-6">
          <span className="text-h3 font-bold tracking-tight">{site.name}</span>
          <span className="ml-auto text-label opacity-80">Testnets: Base Sepolia · Unichain Sepolia · Reactive Lasna</span>
        </div>
      </header>
      <main className="mx-auto max-w-page px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <div className="max-w-[60rem]">
          <h1 className="text-h1 font-bold tracking-tight text-balance">Never one unit too many.</h1>
          <p className="mt-2 text-lede text-pretty">
            One supply sells on two chains at once, and every losing bid comes back on its own chain.
          </p>
          <p className="mt-2 max-w-[65ch] text-body text-pretty text-text-muted">{site.lede}</p>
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
      <footer className="border-t border-divider">
        <div className="mx-auto grid max-w-page gap-1 px-4 py-6 text-small text-text-muted sm:px-6">
          <p>
            Contracts:{" "}
            <a className="underline" href={addressUrl(lasna.explorer, lasna.book)} target="_blank" rel="noreferrer">
              DwindleBook on Reactive Lasna
            </a>
            {" · "}
            <a className="underline" href={addressUrl(chains.base.explorer, chains.base.desk)} target="_blank" rel="noreferrer">
              DwindleDesk on Base Sepolia
            </a>
            {" · "}
            <a className="underline" href={addressUrl(chains.unichain.explorer, chains.unichain.desk)} target="_blank" rel="noreferrer">
              DwindleDesk on Unichain Sepolia
            </a>
          </p>
          <p>Testnet only, unaudited. Demo bids from the project&apos;s own wallets are labelled as such in the repository.</p>
        </div>
      </footer>
    </>
  );
}
