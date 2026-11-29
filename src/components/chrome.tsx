import Link from "next/link";
import { addressUrl, chains, featuredSale, lasna } from "@/lib/deployment";
import site from "@/lib/site.json";
import { Logo } from "./logo";

type Page = "sale" | "audit" | "create";

export function SiteHeader({ current }: { current?: Page }) {
  const item = (href: string, label: string, key: Page) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={`inline-flex min-h-11 items-center text-small underline-offset-4 hover:underline ${current === key ? "font-semibold underline" : "opacity-85"}`}
    >
      {label}
    </Link>
  );
  return (
    <header className="bg-surface-ink text-text-on-ink">
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-1 px-4 py-1 sm:px-6">
        <Link href="/" aria-label={`${site.name}, the live sale`} className="inline-flex min-h-11 items-center">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex flex-wrap gap-x-5">
          {item("/", "Live sale", "sale")}
          {item(`/audit/${featuredSale.saleId}`, "Serial audit", "audit")}
          {item("/create", "Create a sale", "create")}
        </nav>
        <span className="ml-auto hidden text-label opacity-80 md:inline">Testnets: Base Sepolia · Unichain Sepolia · Reactive Lasna</span>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-divider">
      <div className="mx-auto grid max-w-page gap-1 px-4 py-6 text-small text-text-muted sm:px-6">
        <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-text">
          <Logo />
          <span className="text-small text-text-muted">{site.thesis.split(":")[0]}.</span>
        </p>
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
  );
}
