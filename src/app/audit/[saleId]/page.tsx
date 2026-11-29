import { connection } from "next/server";
import { Suspense } from "react";
import { SiteFooter, SiteHeader } from "@/components/chrome";
import { auditSale } from "@/lib/audit";
import { chains, featuredSale, lasna, txUrl } from "@/lib/deployment";
import { serial, shortHex, utc } from "@/lib/format";
import { readSale } from "@/lib/read-sale";

export const metadata = {
  title: "Serial audit · Dwindle",
  description: "Every serial of a Dwindle sale, checked against both chains: decided once on Reactive Lasna, minted on exactly one chain.",
};

export default function AuditPage({ params }: { params: Promise<{ saleId: string }> }) {
  return (
    <>
      <SiteHeader current="audit" />
      <main className="mx-auto max-w-page px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <h1 className="text-h1 font-bold tracking-tight text-balance">Serial audit</h1>
        <p className="mt-2 max-w-[65ch] text-body text-pretty text-text-muted">
          Rebuilt from the chains, not from this site: Reactive Lasna&apos;s decisions say which serial went to which bid,
          and each chain&apos;s lot contract says which serials exist there. The claim holds when every serial was
          decided once and exists on exactly one chain, owned by its bidder.
        </p>
        <Suspense fallback={<p className="mt-8 text-body text-text-muted">Reading both chains and Reactive Lasna…</p>}>
          <AuditResult params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function AuditResult({ params }: { params: Promise<{ saleId: string }> }) {
  const { saleId } = await params;
  await connection();
  if (!/^0x[0-9a-fA-F]{64}$/.test(saleId)) {
    return <p role="alert" className="mt-8 text-body text-danger">That isn&apos;t a sale id. A sale id is 32 bytes of hex.</p>;
  }
  const from = saleId.toLowerCase() === featuredSale.saleId ? featuredSale.fromBlock : undefined;
  const view = await readSale(saleId as `0x${string}`, from, Number.MAX_SAFE_INTEGER);
  if ("error" in view) {
    return <p role="alert" className="mt-8 text-body text-danger">Couldn&apos;t read the sale from the chains ({view.error}). Reload to try again.</p>;
  }
  const audit = await auditSale(view);
  return (
    <>
      <section aria-labelledby="verdict" className="mt-8 rounded-lg border border-divider bg-surface-raised/80 p-4 sm:p-5">
        <h2 id="verdict" className={`text-h2 font-semibold ${audit.pass ? "text-text" : "text-danger"}`}>
          Sale No. {view.saleNo}: {audit.pass ? "the claim holds" : "check failed"}
        </h2>
        <ul className="mt-3 grid gap-1.5 text-body lg:text-small">
          {audit.checks.map((c) => (
            <li key={c.label} className="flex gap-2">
              <span className={`num w-10 shrink-0 font-bold ${c.ok ? "text-success" : "text-danger"}`}>{c.ok ? "PASS" : "FAIL"}</span>
              <span>{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-small text-text-muted">
          Checked at <time className="num" dateTime={audit.checkedAt}>{utc(Math.floor(Date.parse(audit.checkedAt) / 1000))}</time>,
          Lasna block <span className="num">{Number(view.heads.lasna).toLocaleString("en-US")}</span>. Reload to check again.
        </p>
      </section>
      <div className="mt-6 overflow-x-auto rounded-lg border border-divider bg-surface-raised/80">
        <table aria-label="Every serial, its decision and its owner on each chain" className="w-full min-w-[40rem] text-left text-small">
          <thead className="text-text-muted">
            <tr>
              {["Serial", "Decided for", "Owner on Base Sepolia", "Owner on Unichain Sepolia", "Lasna decision", "Result"].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-semibold first:pl-4">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {audit.rows.map((r) => {
              const n = view.notes[r.serial - 1];
              return (
                <tr key={r.serial} className="border-t border-divider">
                  <td className="num px-3 py-2 pl-4 font-bold text-accent">{serial(r.serial)}</td>
                  <td className="px-3 py-2">{r.decidedFor ? chains[r.decidedFor].short : "—"}</td>
                  <td className="num px-3 py-2">{r.owner.base ? shortHex(r.owner.base) : "none"}</td>
                  <td className="num px-3 py-2">{r.owner.unichain ? shortHex(r.owner.unichain) : "none"}</td>
                  <td className="px-3 py-2">
                    {n?.decisionTx ? (
                      <a className="inline-flex min-h-11 items-center underline" href={txUrl(lasna.explorer, n.decisionTx)} target="_blank" rel="noreferrer">
                        decision
                      </a>
                    ) : "—"}
                  </td>
                  <td className={`px-3 py-2 ${r.ok ? "" : "font-semibold text-danger"}`}>
                    {r.ok ? (r.voided ? "voided, never minted" : r.serial > view.sold ? "unsold, nothing minted" : r.owner.base || r.owner.unichain ? "one lot, owner is the bidder" : "decided, settling") : r.problem}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-small text-text-muted">
        Re-run it yourself: <code className="num">node contracts/script/audit.mjs {view.saleId}</code> in the{" "}
        <a className="underline" href="https://github.com/carlton-source/dwindle">repository</a>.
      </p>
    </>
  );
}
