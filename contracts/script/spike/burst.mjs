// Spike burst: fire N bids on Base Sepolia and N on Unichain Sepolia at the same moment, wait for every settlement,
// then check the claim "one supply, two chains, never oversold" from on-chain logs and state.
// Usage (from contracts/): node script/spike/burst.mjs [bidsPerChain=15]
// Writes docs/evidence/spike/burst-<UTC>.json and .md. Exit code 0 = every pass criterion held.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8").split("\n").filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => {
    const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)];
  }),
);
const evidenceDir = join(root, "docs/evidence/spike");
const dep = JSON.parse(readFileSync(join(evidenceDir, "deployment.json"), "utf8"));
const PER_CHAIN = Number(process.argv[2] || 15);
const BID_WEI = 100000000000000n; // 0.0001 ETH
const BIDDER_TOPUP = "0.01ether";
const TIMEOUT_MS = 240_000;

const chains = [
  { name: "Base Sepolia", id: 84532, rpc: env.BASE_SEPOLIA_RPC, desk: dep.bidDeskBase.address },
  { name: "Unichain Sepolia", id: 1301, rpc: env.UNICHAIN_SEPOLIA_RPC, desk: dep.bidDeskUnichain.address },
];
const lasna = { rpc: env.LASNA_RPC, book: dep.supplyBook.address };
const bidders = [1, 2, 3, 4].map((i) => ({ addr: env[`BIDDER_${i}_ADDRESS`], key: env[`BIDDER_${i}_PRIVATE_KEY`] }));

const topic = (sig) => execFileSync("cast", ["keccak", sig]).toString().trim();
const T = {
  placed: topic("BidPlaced(uint256,address,uint256,uint256)"),
  settled: topic("Settled(uint256,address,bool,uint256,uint256,uint256)"),
  ignored: topic("SettleIgnored(uint256,uint8)"),
  decision: topic("Decision(uint256,uint256,bool,uint256,uint256,uint256)"),
  duplicate: topic("DuplicateLog(uint256,uint256,uint256,uint256)"),
};

async function rpc(url, method, params) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = await r.json();
      if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
      return j.result;
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
}
const hex = (n) => "0x" + BigInt(n).toString(16);
const num = (h) => Number(BigInt(h));
const word = (data, i) => BigInt("0x" + data.slice(2 + 64 * i, 2 + 64 * (i + 1)));
const blockTs = new Map();
async function ts(url, blockHex) {
  const k = url + blockHex;
  if (!blockTs.has(k)) blockTs.set(k, num((await rpc(url, "eth_getBlockByNumber", [blockHex, false])).timestamp));
  return blockTs.get(k);
}
async function logs(url, address, topic0, fromBlock) {
  const out = [];
  const head = num(await rpc(url, "eth_blockNumber", []));
  for (let from = fromBlock; from <= head; from += 900) {
    const to = Math.min(head, from + 899);
    out.push(...(await rpc(url, "eth_getLogs", [{ address, topics: [topic0], fromBlock: hex(from), toBlock: hex(to) }])));
  }
  return out;
}
const call = (url, to, sig) =>
  execFileSync("cast", ["call", to, sig, "--rpc-url", url]).toString().trim().split(" ")[0];
const cast = (args) => execFileSync("cast", args).toString().trim();

function sendAsync(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("cast", args);
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err || out))));
  });
}

// 1. Top up bidders on both chains.
for (const c of chains) {
  for (const b of bidders) {
    const bal = BigInt(cast(["balance", b.addr, "--rpc-url", c.rpc]));
    if (bal < 3_000_000_000_000_000n) {
      cast(["send", b.addr, "--value", BIDDER_TOPUP, "--rpc-url", c.rpc, "--private-key", env.DEPLOYER_PRIVATE_KEY]);
      console.log(`topped up ${b.addr} on ${c.name}`);
    }
  }
}

// 2. Starting points.
const start = {};
for (const c of chains) start[c.id] = num(await rpc(c.rpc, "eth_blockNumber", []));
start.lasna = num(await rpc(lasna.rpc, "eth_blockNumber", []));
const before = { sold: Number(call(lasna.rpc, lasna.book, "sold()(uint256)")), decided: Number(call(lasna.rpc, lasna.book, "decided()(uint256)")) };
const cap = Number(call(lasna.rpc, lasna.book, "CAP()(uint256)"));
console.log(`book before: sold ${before.sold}/${cap}, decided ${before.decided}`);

// 3. Fire everything at once: explicit nonces, --async so nothing waits on a receipt.
const sends = [];
for (const c of chains) {
  const nonces = await Promise.all(bidders.map((b) => rpc(c.rpc, "eth_getTransactionCount", [b.addr, "pending"]).then(num)));
  for (let i = 0; i < PER_CHAIN; i++) {
    const bi = i % bidders.length;
    const nonce = nonces[bi]++;
    sends.push({ chain: c.id, args: ["send", c.desk, "bid()", "--value", BID_WEI.toString(), "--nonce", String(nonce),
      "--gas-limit", "150000", "--async", "--rpc-url", c.rpc, "--private-key", bidders[bi].key] });
  }
}
const firedAt = Date.now();
const results = await Promise.allSettled(sends.map((s) => sendAsync(s.args)));
const sendErrors = results.filter((r) => r.status === "rejected").map((r) => String(r.reason).slice(0, 200));
console.log(`fired ${sends.length} bids in ${Date.now() - firedAt} ms; send errors: ${sendErrors.length}`);

// 4. Wait until both desks have settled every bid from this run, or time out.
const sentOk = {}; // per chain: sends that did not error
results.forEach((r, i) => { if (r.status === "fulfilled") sentOk[sends[i].chain] = (sentOk[sends[i].chain] || 0) + 1; });
let settled = {};
while (Date.now() - firedAt < TIMEOUT_MS) {
  for (const c of chains) settled[c.id] = (await logs(c.rpc, c.desk, T.settled, start[c.id])).length;
  if (chains.every((c) => settled[c.id] >= (sentOk[c.id] || 0))) break;
  await new Promise((r) => setTimeout(r, 1500));
}
const doneAt = Date.now();

// 5. Collect evidence.
const bids = [];
for (const c of chains) {
  const placed = await logs(c.rpc, c.desk, T.placed, start[c.id]);
  const sett = await logs(c.rpc, c.desk, T.settled, start[c.id]);
  const ign = await logs(c.rpc, c.desk, T.ignored, start[c.id]);
  const byId = new Map(sett.map((l) => [num(l.topics[1]), l]));
  for (const p of placed) {
    const id = num(p.topics[1]);
    const s = byId.get(id);
    const pts = await ts(c.rpc, p.blockNumber);
    const row = { chain: c.name, chainId: c.id, bidId: id, placedTx: p.transactionHash, placedBlock: num(p.blockNumber), placedTs: pts };
    if (s) {
      const sts = await ts(c.rpc, s.blockNumber);
      Object.assign(row, { settledTx: s.transactionHash, settledBlock: num(s.blockNumber), settledTs: sts,
        filled: word(s.data, 0) === 1n, soldAfter: Number(word(s.data, 1)), latencyS: sts - pts });
    }
    bids.push(row);
  }
  c.ignored = ign.length;
}
const decisions = await logs(lasna.rpc, lasna.book, T.decision, start.lasna);
const dups = await logs(lasna.rpc, lasna.book, T.duplicate, start.lasna);
for (const d of decisions) {
  const b = bids.find((x) => x.chainId === num(d.topics[1]) && x.bidId === num(d.topics[2]));
  if (b) { b.lasnaTx = d.transactionHash; b.lasnaTs = await ts(lasna.rpc, d.blockNumber); b.lasnaLagS = b.lasnaTs - b.placedTs; }
}
const after = {
  sold: Number(call(lasna.rpc, lasna.book, "sold()(uint256)")),
  decided: Number(call(lasna.rpc, lasna.book, "decided()(uint256)")),
  duplicates: Number(call(lasna.rpc, lasna.book, "duplicates()(uint256)")),
};

// 6. Verdict.
const totalSent = Object.values(sentOk).reduce((a, b) => a + b, 0);
const settledRows = bids.filter((b) => b.settledTx);
const filled = settledRows.filter((b) => b.filled).length;
const remaining = cap - before.sold;
const expectFilled = Math.min(remaining, totalSent);
const lat = settledRows.map((b) => b.latencyS).sort((a, b) => a - b);
const pct = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : null);
const checks = {
  "every sent bid seen as BidPlaced": bids.length === totalSent,
  "every bid decided exactly once on Lasna": decisions.length === totalSent && after.decided - before.decided === totalSent,
  "no duplicate deliveries": dups.length === 0,
  "every bid settled on its own chain": settledRows.length === totalSent,
  [`filled == min(remaining ${remaining}, sent ${totalSent})`]: filled === expectFilled,
  "global sold never exceeds cap": after.sold <= cap && after.sold === before.sold + expectFilled,
  "no ignored (second) settlements": chains.every((c) => c.ignored === 0),
};
const pass = Object.values(checks).every(Boolean) && sendErrors.length === 0;

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "Z";
const report = { stamp, pass, checks, cap, before, after, perChain: PER_CHAIN, totalSent, sendErrors,
  wallClock: { fireMs: firedAt, allSettledAfterMs: doneAt - firedAt },
  latencySeconds: { n: lat.length, p50: pct(0.5), p90: pct(0.9), max: lat.at(-1) ?? null,
    note: "settled block timestamp minus placed block timestamp, same chain; 1 s timestamp granularity" },
  deployment: dep, bids };
mkdirSync(evidenceDir, { recursive: true });
writeFileSync(join(evidenceDir, `burst-${stamp}.json`), JSON.stringify(report, null, 2));
const ex = { 84532: "https://sepolia.basescan.org/tx/", 1301: "https://sepolia.uniscan.xyz/tx/" };
const md = [
  `# Burst ${stamp} — ${pass ? "PASS" : "FAIL"}`, "",
  `${totalSent} bids fired at once (${PER_CHAIN} per chain) against cap ${cap} (sold before: ${before.sold}). All settled ${((doneAt - firedAt) / 1000).toFixed(1)} s after firing.`, "",
  ...Object.entries(checks).map(([k, v]) => `- [${v ? "x" : " "}] ${k}`), "",
  `Latency (origin block → settlement block, same chain): p50 ${pct(0.5)} s · p90 ${pct(0.9)} s · max ${lat.at(-1)} s over ${lat.length} bids.`, "",
  "| chain | bid | result | sold after | latency s | origin tx | Lasna tx | settlement tx |", "|---|---|---|---|---|---|---|---|",
  ...bids.sort((a, b) => (a.lasnaTs ?? 0) - (b.lasnaTs ?? 0) || a.placedBlock - b.placedBlock).map((b) =>
    `| ${b.chain} | ${b.bidId} | ${b.settledTx ? (b.filled ? "filled" : "refunded") : "UNSETTLED"} | ${b.soldAfter ?? ""} | ${b.latencyS ?? ""} | [${b.placedTx.slice(0, 10)}](${ex[b.chainId]}${b.placedTx}) | ${b.lasnaTx ? `[${b.lasnaTx.slice(0, 10)}](https://lasna.reactscan.net/tx/${b.lasnaTx})` : ""} | ${b.settledTx ? `[${b.settledTx.slice(0, 10)}](${ex[b.chainId]}${b.settledTx})` : ""} |`),
].join("\n");
writeFileSync(join(evidenceDir, `burst-${stamp}.md`), md + "\n");
console.log(md.split("\n").slice(0, 14).join("\n"));
console.log(`\nreport: docs/evidence/spike/burst-${stamp}.{json,md}`);
process.exit(pass ? 0 : 1);
