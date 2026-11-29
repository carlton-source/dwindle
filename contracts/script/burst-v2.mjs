// v2 burst: the spike's experiment (E-2) against the batched book. Creates a sale (supply 10) on Base Sepolia,
// fires 15 bids on each chain at once from the project's four bidder wallets, waits for all 30 settlements and
// reports the claim checks, the callbacks Reactive sent, and bid-block → settlement-block latency per chain.
// Usage (from contracts/): node script/burst-v2.mjs [perChain=15] [supply=10]
// Writes docs/evidence/v2/burst-<UTC>.{json,md}. Exit 0 = every check held.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8").split("\n").filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => {
    const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)];
  }),
);
const outDir = join(root, "docs/evidence/v2");
const dep = JSON.parse(readFileSync(join(outDir, "deployment.json"), "utf8"));
const PER_CHAIN = Number(process.argv[2] || 15);
const SUPPLY = Number(process.argv[3] || 10);
const TIMEOUT_MS = 300_000;

const L2 = [
  { key: "base", name: "Base Sepolia", id: 84532, rpc: "https://base-sepolia-rpc.publicnode.com", sendRpc: env.BASE_SEPOLIA_RPC, desk: dep.deskBase.address, ex: "https://sepolia.basescan.org/tx/" },
  { key: "unichain", name: "Unichain Sepolia", id: 1301, rpc: "https://unichain-sepolia-rpc.publicnode.com", sendRpc: env.UNICHAIN_SEPOLIA_RPC, desk: dep.deskUnichain.address, ex: "https://sepolia.uniscan.xyz/tx/" },
];
const lasna = { rpc: env.LASNA_RPC, book: dep.book.address, ex: "https://lasna.reactscan.net/tx/" };
const bidders = [1, 2, 3, 4].map((i) => ({ addr: env[`BIDDER_${i}_ADDRESS`], key: env[`BIDDER_${i}_PRIVATE_KEY`] }));

const cast = (args) => execFileSync("cast", args).toString().trim();
const topic = (sig) => cast(["keccak", sig]);
const T = {
  created: topic("SaleCreated(uint256,address,uint256,uint256,uint256,uint256,uint256,uint256)"),
  activated: topic("SaleActivated(uint256,uint64,bool)"),
  placed: topic("BidPlaced(uint256,uint256,address,uint256,uint256)"),
  settled: topic("Settled(uint256,uint256,address,bool,uint256,uint256)"),
  batch: topic("BatchSettled(uint256)"),
  closed: topic("SaleClosed(uint256)"),
  decision: topic("Decision(uint256,uint256,uint256,bool,uint256,uint256,uint256)"),
  dispatched: topic("Dispatched(uint256,uint256,bool)"),
  cron: topic("CronSwitched(bool)"),
};

async function rpc(url, method, params) {
  for (let a = 0; ; a++) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = await r.json();
      if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
      return j.result;
    } catch (e) { if (a >= 4) throw e; await new Promise((r) => setTimeout(r, 600 * (a + 1))); }
  }
}
const hex = (n) => "0x" + BigInt(n).toString(16);
const num = (h) => Number(BigInt(h));
const word = (data, i) => BigInt("0x" + data.slice(2 + 64 * i, 2 + 64 * (i + 1)));
const head = async (url) => num(await rpc(url, "eth_blockNumber", []));
const tsCache = new Map();
async function ts(url, blockHex) {
  const k = url + blockHex;
  if (!tsCache.has(k)) tsCache.set(k, num((await rpc(url, "eth_getBlockByNumber", [blockHex, false])).timestamp));
  return tsCache.get(k);
}
async function logs(url, address, topics, from, range = 9000) {
  const h = await head(url);
  const out = [];
  for (let f = from; f <= h; f += range) {
    out.push(...(await rpc(url, "eth_getLogs", [{ address, topics, fromBlock: hex(f), toBlock: hex(Math.min(h, f + range - 1)) }])));
  }
  return out;
}
function sendAsync(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("cast", args);
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err || out))));
  });
}

const start = { base: await head(L2[0].rpc), unichain: await head(L2[1].rpc), lasna: await head(lasna.rpc) };

// 1. a fresh sale, created on Base, opened on both chains by the book
const now = Math.floor(Date.now() / 1000);
const create = JSON.parse(cast(["send", L2[0].desk, "createSale((uint256,uint256,uint256,uint256,uint256,uint256))",
  `(${SUPPLY},100000000000000,10000000000000,1000000000,${now},600)`, "--rpc-url", L2[0].sendRpc, "--private-key", env.DEPLOYER_PRIVATE_KEY, "--json"]));
const saleId = create.logs.find((l) => l.topics[0] === T.created).topics[1];
console.log(`sale ${saleId.slice(0, 14)}… created: ${create.transactionHash}`);
for (const c of L2) {
  const t0 = Date.now();
  while ((await logs(c.rpc, c.desk, [T.activated, saleId], start[c.key], 45000)).length === 0) {
    if (Date.now() - t0 > 120_000) throw new Error(`sale never activated on ${c.name}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
console.log("active on both chains");

// 2. the burst: explicit nonces, --async, all 30 at once
const price = BigInt(cast(["call", L2[0].desk, "priceNow(uint256)(uint256)", saleId, "--rpc-url", L2[0].sendRpc]).split(" ")[0]);
const sends = [];
for (const c of L2) {
  const nonces = await Promise.all(bidders.map((b) => rpc(c.sendRpc, "eth_getTransactionCount", [b.addr, "pending"]).then(num)));
  for (let i = 0; i < PER_CHAIN; i++) {
    const bi = i % bidders.length;
    sends.push({ chain: c.key, args: ["send", c.desk, "bid(uint256)", saleId, "--value", price.toString(), "--nonce", String(nonces[bi]++),
      "--gas-limit", "200000", "--async", "--rpc-url", c.sendRpc, "--private-key", bidders[bi].key] });
  }
}
// All bids fire at once, explicit nonces, as in the spike (E-2). Bids that reach a desk after sell-out are refused.
const firedAt = Date.now();
const results = await Promise.allSettled(sends.map((s) => sendAsync(s.args)));
const sendErrors = results.filter((r) => r.status === "rejected").map((r) => String(r.reason).slice(0, 160));
const sent = results.filter((r) => r.status === "fulfilled").length;
console.log(`fired ${sent} bids in ${Date.now() - firedAt} ms (${sendErrors.length} send errors)`);

// 3. every sent transaction lands as a bid, or is refused by the desk once the sale has closed
const receipts = [];
for (let i = 0; i < sends.length; i++) {
  if (results[i].status !== "fulfilled") continue;
  const c = L2.find((x) => x.key === sends[i].chain);
  const hash = results[i].value.split(/\s+/).pop();
  let r = null;
  for (let a = 0; a < 90 && !r; a++) {
    r = await rpc(c.rpc, "eth_getTransactionReceipt", [hash]);
    if (!r) await new Promise((res) => setTimeout(res, 1000));
  }
  receipts.push({ chain: c.key, hash, status: r ? r.status : "missing", block: r ? num(r.blockNumber) : null });
}
const placedTx = receipts.filter((r) => r.status === "0x1");
const refusedTx = receipts.filter((r) => r.status === "0x0");
const missingTx = receipts.filter((r) => r.status === "missing");

// 4. wait for every placed bid to settle
let settledN = 0;
while (Date.now() - firedAt < TIMEOUT_MS) {
  settledN = 0;
  for (const c of L2) settledN += (await logs(c.rpc, c.desk, [T.settled, null, saleId], start[c.key], 45000)).length;
  if (settledN >= placedTx.length) break;
  await new Promise((r) => setTimeout(r, 1500));
}
const allSettledMs = Date.now() - firedAt;

// 5. evidence
const rows = [];
const callbacks = {};
for (const c of L2) {
  const placed = await logs(c.rpc, c.desk, [T.placed, null, saleId], start[c.key], 45000);
  const settled = await logs(c.rpc, c.desk, [T.settled, null, saleId], start[c.key], 45000);
  const batches = await logs(c.rpc, c.desk, [T.batch], start[c.key], 45000);
  const byBid = new Map(settled.map((l) => [l.topics[1], l]));
  const settleTxs = new Set(settled.map((l) => l.transactionHash));
  callbacks[c.key] = { settleTransactions: settleTxs.size, batchSizes: batches.filter((b) => settleTxs.has(b.transactionHash)).map((b) => Number(word(b.data, 0))) };
  for (const p of placed) {
    const s = byBid.get(p.topics[1]);
    const pts = await ts(c.rpc, p.blockNumber);
    const row = { chain: c.name, chainId: c.id, bidId: num(p.topics[1]), bidTx: p.transactionHash, placedTs: pts };
    if (s) Object.assign(row, { filled: word(s.data, 0) === 1n, serial: Number(word(s.data, 1)), settleTx: s.transactionHash, settledTs: await ts(c.rpc, s.blockNumber), latencyS: (await ts(c.rpc, s.blockNumber)) - pts });
    rows.push(row);
  }
}
const decisions = (await logs(lasna.rpc, lasna.book, [T.decision, null, saleId], start.lasna)).length;
const dispatched = (await logs(lasna.rpc, lasna.book, [T.dispatched], start.lasna)).map((l) => ({ chainId: num(l.topics[1]), count: Number(word(l.data, 0)), batched: word(l.data, 1) === 1n, tx: l.transactionHash }));
const cronSwitches = (await logs(lasna.rpc, lasna.book, [T.cron], start.lasna)).map((l) => ({ on: word(l.data, 0) === 1n, tx: l.transactionHash }));

const settledRows = rows.filter((r) => r.settleTx);
const serials = settledRows.filter((r) => r.filled).map((r) => r.serial).sort((a, b) => a - b);
const lat = (key) => settledRows.filter((r) => r.chainId === (key === "base" ? 84532 : 1301)).map((r) => r.latencyS).sort((a, b) => a - b);
const stats = (a) => (a.length ? { n: a.length, p50: a[Math.floor(a.length / 2)], p90: a[Math.min(a.length - 1, Math.floor(a.length * 0.9))], max: a.at(-1) } : null);
// A refusal is correct only after that chain's desk closed the sale (the book closes both at sell-out).
const closedAt = {};
for (const c of L2) {
  const cl = await logs(c.rpc, c.desk, [T.closed, saleId], start[c.key], 45000);
  closedAt[c.key] = cl.length ? num(cl[0].blockNumber) : null;
}
const placedN = rows.length;
const fills = Math.min(SUPPLY, placedN);
const checks = {
  "every sent transaction landed (placed, or refused by the desk)": missingTx.length === 0 && placedTx.length + refusedTx.length === sent,
  "refusals only after that chain's desk closed the sale": refusedTx.every((r) => closedAt[r.chain] !== null && r.block >= closedAt[r.chain]),
  "every placed bid decided exactly once on Lasna": placedN === placedTx.length && decisions === placedN,
  "every placed bid settled on its own chain": settledRows.length === placedN,
  [`exactly ${fills} filled`]: serials.length === fills,
  [`serials are exactly 1..${fills}, each on one chain`]: serials.every((s, i) => s === i + 1),
  [`${placedN - fills} refunded on their own chains`]: settledRows.filter((r) => !r.filled).length === placedN - fills,
};
const pass = Object.values(checks).every(Boolean) && sendErrors.length === 0;
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "Z";
const report = { stamp, pass, checks, saleId, supply: SUPPLY, perChain: PER_CHAIN, sent, sendErrors, allSettledMs,
  transactions: { placed: placedTx.length, refusedAfterClose: refusedTx.length, missing: missingTx.length, closedAt, receipts },
  latency: { base: stats(lat("base")), unichain: stats(lat("unichain")), note: "settlement block timestamp minus bid block timestamp, same chain, 1 s granularity" },
  callbacks, dispatched, cronSwitches, deployment: dep, bids: rows };
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, `burst-${stamp}.json`), JSON.stringify(report, null, 2));
const s = (x) => (x ? `p50 ${x.p50} s · p90 ${x.p90} s · max ${x.max} s (${x.n} bids)` : "—");
const md = [
  `# v2 burst ${stamp} — ${pass ? "PASS" : "FAIL"}`, "",
  `${sent} bids fired at once (${PER_CHAIN} per chain) against a supply of ${SUPPLY} (sale \`${saleId}\`). ${placedTx.length} were placed; ${refusedTx.length} reached a desk after the sale sold out and closed, and were refused there (no ETH taken, gas only). Every placed bid settled ${(allSettledMs / 1000).toFixed(1)} s after firing.`, "",
  ...Object.entries(checks).map(([k, v]) => `- [${v ? "x" : " "}] ${k}`), "",
  `**Latency (bid block → settlement block):** Base Sepolia ${s(stats(lat("base")))}; Unichain Sepolia ${s(stats(lat("unichain")))}.`, "",
  `**Callbacks:** Base Sepolia ${callbacks.base.settleTransactions} settlement transactions (batches of ${callbacks.base.batchSizes.join(", ") || "—"} + fast path); Unichain Sepolia ${callbacks.unichain.settleTransactions} (batches of ${callbacks.unichain.batchSizes.join(", ") || "—"} + fast path). One-per-bid delivery would have sent ${sent}.`, "",
  `**Cron1 subscription:** ${cronSwitches.map((c) => `${c.on ? "on" : "off"} ([${c.tx.slice(0, 10)}](${lasna.ex}${c.tx}))`).join(" → ") || "never switched on"}.`, "",
  "| chain | bid | result | serial | latency s | bid tx | settlement tx |", "|---|---|---|---|---|---|---|",
  ...rows.sort((a, b) => (a.settledTs ?? 0) - (b.settledTs ?? 0)).map((r) => {
    const ex = r.chainId === 84532 ? L2[0].ex : L2[1].ex;
    return `| ${r.chain} | ${r.bidId} | ${r.settleTx ? (r.filled ? "filled" : "refunded") : "UNSETTLED"} | ${r.filled ? r.serial : ""} | ${r.latencyS ?? ""} | [${r.bidTx.slice(0, 10)}](${ex}${r.bidTx}) | ${r.settleTx ? `[${r.settleTx.slice(0, 10)}](${ex}${r.settleTx})` : ""} |`;
  }),
].join("\n");
writeFileSync(join(outDir, `burst-${stamp}.md`), md + "\n");
console.log(md.split("\n").slice(0, 16).join("\n"));
process.exit(pass ? 0 : 1);
