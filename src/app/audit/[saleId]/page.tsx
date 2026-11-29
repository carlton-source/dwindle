import { connection } from "next/server";
import { Suspense } from "react";
import { SiteFooter, SiteHeader } from "@/components/chrome";
import { auditSale } from "@/lib/audit";
import { chains, featuredSale, lasna, txUrl } from "@/lib/deployment";
import Link from "next/link";
import { NotASale } from "@/components/not-a-sale";
import { panel } from "@/components/panel";
import { CopyCommand } from "@/components/copy-command";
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
        <h1 className="display text-h1 text-balance">Serial audit</h1>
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
    return <NotASale title="That isn’t a sale id." body="A sale id is 0x followed by 64 hexadecimal characters." />;
  }
  const from = saleId.toLowerCase() === featuredSale.saleId ? featuredSale.fromBlock : undefined;
  const view = await readSale(saleId as `0x${string}`, from, Number.MAX_SAFE_INTEGER);
  if ("error" in view) {
    return <NotASale title="Couldn’t read this sale right now." body={`The chains didn't answer (${view.error}). Reload in a moment.`} />;
  }
  const audit = await auditSale(view);
  const saleHref = view.saleId === featuredSale.saleId ? "/" : `/sale/${view.saleId}`;
  const resultOf = (r: (typeof audit.rows)[number]) =>
    r.ok
      ? r.voided
        ? "voided, never minted"
        : r.serial > view.sold
          ? "next serial: unsold, nothing minted"
          : r.owner.base || r.owner.unichain
            ? "one lot, owned by its bidder"
            : "decided, settling"
      : (r.problem ?? "check failed");
  const ownerOf = (r: (typeof audit.rows)[number]) => {
    const on = (["base", "unichain"] as const).filter((k) => r.owner[k]);
    if (on.length === 0) return <span className="text-text-muted">none on either chain</span>;
    return on.map((k, i) => (
      <span key={k}>
        {i > 0 && " and "}
        <span className="num whitespace-nowrap">{shortHex(r.owner[k]!)}</span> on {chains[k].short}
      </span>
    ));
  };
  const sold = (r: (typeof audit.rows)[number]) => r.serial <= view.sold && !r.voided;
  return (
    <>
      <section aria-labelledby="verdict" className={`relative mt-8 overflow-hidden ${panel}`}>
        {/* the rosette as a seal on a passing verdict */}
        {audit.pass && (
          // eslint-disable-next-line @next/next/no-img-element -- a decorative SVG at a fixed size
          <img src="/guilloche.svg" alt="" aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-64 opacity-[0.55] sm:-top-10 sm:-right-10" />
        )}
        <h2 id="verdict" className={`display relative text-h2 ${audit.pass ? "text-text" : "text-danger"}`}>
          Sale No. {view.saleNo}: {audit.pass ? "the claim holds" : "check failed"}
        </h2>
        <Link href={saleHref} className="relative mt-1 inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4">
          Open Sale No. {view.saleNo}
        </Link>
        <ul className="relative mt-2 grid gap-1.5 text-body lg:text-small">
          {audit.checks.map((c) => (
            <li key={c.label} className="flex gap-2">
              <span className={`num w-10 shrink-0 font-bold ${c.ok ? "text-success" : "text-danger"}`}>{c.ok ? "PASS" : "FAIL"}</span>
              <span className="tnum">{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="tnum relative mt-3 text-small text-text-muted">
          Checked at <time dateTime={audit.checkedAt}>{utc(Math.floor(Date.parse(audit.checkedAt) / 1000))}</time>, Lasna block{" "}
          {Number(view.heads.lasna).toLocaleString("en-US")}. Reload to check again.
        </p>
      </section>

      <h2 className="mt-8 text-h3 font-semibold">Every serial</h2>
      {/* Phones: one card per serial, verdict first. */}
      <ol aria-label="Every serial, its decision and its owner" className="mt-2 grid rounded-[4px] border border-divider bg-surface-raised/90 sm:hidden">
        {audit.rows.map((r) => {
          const n = view.notes[r.serial - 1];
          return (
            <li key={r.serial} className="border-t border-divider px-4 py-3 first:border-t-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className={`num shrink-0 font-bold whitespace-nowrap ${sold(r) ? "text-accent" : "text-text-muted"}`}>No. {serial(r.serial)}</span>
                <span className={`text-right text-small ${r.ok ? "text-text" : "font-semibold text-danger"}`}>{resultOf(r)}</span>
              </div>
              <dl className="mt-1.5 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-small">
                <dt className="text-text-muted">Decided for</dt>
                <dd>{r.decidedFor ? chains[r.decidedFor].name : "—"}</dd>
                <dt className="text-text-muted">Owner</dt>
                <dd>{ownerOf(r)}</dd>
                <dt className="text-text-muted">Decision</dt>
                <dd>
                  {n?.decisionTx ? (
                    <a className="num inline-flex min-h-11 items-center underline underline-offset-4" href={txUrl(lasna.explorer, n.decisionTx)} target="_blank" rel="noreferrer">
                      {shortHex(n.decisionTx)}
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </dl>
            </li>
          );
        })}
      </ol>
      {/* From 640 px: the full table. */}
      <div className="mt-2 hidden overflow-x-auto rounded-[4px] border border-divider bg-surface-raised/90 sm:block">
        <table aria-label="Every serial, its decision and its owner on each chain" className="w-full min-w-[40rem] text-left text-small">
          <thead className="text-text-muted">
            <tr>
              {["Serial", "Decided for", "Owner on Base Sepolia", "Owner on Unichain Sepolia", "Lasna decision", "Result"].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 text-label font-semibold first:pl-4">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {audit.rows.map((r) => {
              const n = view.notes[r.serial - 1];
              return (
                <tr key={r.serial} className="border-t border-divider">
                  <td className={`num px-3 py-2 pl-4 font-bold ${sold(r) ? "text-accent" : "font-normal text-text-muted"}`}>{serial(r.serial)}</td>
                  <td className="px-3 py-2">{r.decidedFor ? chains[r.decidedFor].short : "—"}</td>
                  <td className="num px-3 py-2 whitespace-nowrap">{r.owner.base ? shortHex(r.owner.base) : <span className="text-text-muted">none</span>}</td>
                  <td className="num px-3 py-2 whitespace-nowrap">{r.owner.unichain ? shortHex(r.owner.unichain) : <span className="text-text-muted">none</span>}</td>
                  <td className="px-3 py-2">
                    {n?.decisionTx ? (
                      <a
                        className="num inline-flex min-h-10 items-center text-text-muted underline-offset-4 hover:text-text hover:underline"
                        href={txUrl(lasna.explorer, n.decisionTx)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {shortHex(n.decisionTx)}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={`px-3 py-2 ${r.ok ? "" : "font-semibold text-danger"}`}>{resultOf(r)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-small text-text-muted">
        Re-run it yourself from the{" "}
        <a className="underline underline-offset-4" href="https://github.com/carlton-source/dwindle">
          repository
        </a>
        :
      </p>
      <CopyCommand command={`node contracts/script/audit.mjs ${view.saleId}`} />
    </>
  );
}
