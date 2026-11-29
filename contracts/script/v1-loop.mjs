// v1 loop: create a sale on Base Sepolia, wait for Reactive to open it on both chains, then bid once on each chain
// and wait for both settlements. Captures every hash and the latency of each hop.
// Usage (from contracts/): node script/v1-loop.mjs [supply=5]
// Writes docs/evidence/v1/loop-<UTC>.{json,md}. Exit 0 = both loops closed.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8").split("\n").filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => {
    const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)];
  }),
);
const outDir = join(root, "docs/evidence/v1");
const dep = JSON.parse(readFileSync(join(outDir, "deployment.json"), "utf8"));
const SUPPLY = Number(process.argv[2] || 5);
const TIMEOUT_MS = 180_000;

const base = { name: "Base Sepolia", id: 84532, rpc: env.BASE_SEPOLIA_RPC, desk: dep.deskBase.address, ex: "https://sepolia.basescan.org/tx/" };
const uni = { name: "Unichain Sepolia", id: 1301, rpc: env.UNICHAIN_SEPOLIA_RPC, desk: dep.deskUnichain.address, ex: "https://sepolia.uniscan.xyz/tx/" };
const lasna = { rpc: env.LASNA_RPC, book: dep.book.address, ex: "https://lasna.reactscan.net/tx/" };

const cast = (args) => execFileSync("cast", args).toString().trim();
const topic = (sig) => cast(["keccak", sig]);
const T = {
  created: topic("SaleCreated(uint256,address,uint256,uint256,uint256,uint256,uint256,uint256)"),
  activated: topic("SaleActivated(uint256,uint64,bool)"),
  placed: topic("BidPlaced(uint256,uint256,address,uint256,uint256)"),
  settled: topic("Settled(uint256,uint256,address,bool,uint256,uint256)"),
  registered: topic("SaleRegistered(uint256,uint64,uint256,uint256)"),
  decision: topic("Decision(uint256,uint256,uint256,bool,uint256,uint256,uint256)"),
};

async function rpc(url, method, params) {
  for (let a = 0; ; a++) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = await r.json();
      if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
      return j.result;
    } catch (e) { if (a >= 4) throw e; await new Promise((r) => setTimeout(r, 500 * (a + 1))); }
  }
}
const hex = (n) => "0x" + BigInt(n).toString(16);
const num = (h) => Number(BigInt(h));
const word = (data, i) => BigInt("0x" + data.slice(2 + 64 * i, 2 + 64 * (i + 1)));
const pad = (v) => "0x" + BigInt(v).toString(16).padStart(64, "0");
const head = async (url) => num(await rpc(url, "eth_blockNumber", []));
const ts = async (url, blockHex) => num((await rpc(url, "eth_getBlockByNumber", [blockHex, false])).timestamp);

/** Polls for the first log matching address + topics from `from`, in 900-block pages. */
async function waitLog(url, address, topics, from, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < TIMEOUT_MS) {
    const h = await head(url);
    for (let f = from; f <= h; f += 900) {
      const logs = await rpc(url, "eth_getLogs", [{ address, topics, fromBlock: hex(f), toBlock: hex(Math.min(h, f + 899)) }]);
      if (logs.length) return { log: logs[0], seenMs: Date.now() };
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`timed out waiting for ${label}`);
}

function send(chain, key, sig, args, value) {
  const a = ["send", chain.desk, sig, ...args, "--rpc-url", chain.rpc, "--private-key", key, "--json"];
  if (value) a.push("--value", value);
  const r = JSON.parse(cast(a));
  if (r.status !== "0x1") throw new Error(`${sig} reverted on ${chain.name}: ${r.transactionHash}`);
  return r;
}

const start = { base: await head(base.rpc), uni: await head(uni.rpc), lasna: await head(lasna.rpc) };
const now = Math.floor(Date.now() / 1000);
const params = `(${SUPPLY},1000000000000000,100000000000000,1000000000000,${now},600)`; // 0.001 → 0.0001 ETH, −0.000001 ETH/s, reclaim after 10 min

// 1. create on Base, wait for the book to register and both desks to activate
const createdAt = Date.now();
const create = send(base, env.DEPLOYER_PRIVATE_KEY, "createSale((uint256,uint256,uint256,uint256,uint256,uint256))", [params]);
const createdLog = create.logs.find((l) => l.topics[0] === T.created);
const saleId = createdLog.topics[1];
console.log(`sale ${saleId.slice(0, 12)}… created on Base: ${create.transactionHash}`);
const reg = await waitLog(lasna.rpc, lasna.book, [T.registered, saleId], start.lasna, "SaleRegistered");
const actBase = await waitLog(base.rpc, base.desk, [T.activated, saleId], start.base, "SaleActivated on Base");
const actUni = await waitLog(uni.rpc, uni.desk, [T.activated, saleId], start.uni, "SaleActivated on Unichain");
console.log(`registered on Lasna ${reg.log.transactionHash}; active on Base ${actBase.log.transactionHash}, Unichain ${actUni.log.transactionHash}`);

// 2. one bid on each chain, at this second's price
const bidOne = async (chain, key, label) => {
  const price = BigInt(cast(["call", chain.desk, "priceNow(uint256)(uint256)", saleId, "--rpc-url", chain.rpc]).split(" ")[0]);
  const t = Date.now();
  const r = send(chain, key, "bid(uint256)", [saleId], price.toString());
  const placed = r.logs.find((l) => l.topics[0] === T.placed);
  const bidId = placed.topics[1];
  const dec = await waitLog(lasna.rpc, lasna.book, [T.decision, pad(chain.id), saleId, bidId], start.lasna, `Decision ${label}`);
  const set = await waitLog(chain.rpc, chain.desk, [T.settled, bidId], chain === base ? start.base : start.uni, `Settled ${label}`);
  const placedTs = await ts(chain.rpc, placed.blockNumber);
  const decTs = await ts(lasna.rpc, dec.log.blockNumber);
  const setTs = await ts(chain.rpc, set.log.blockNumber);
  return {
    chain: chain.name, chainId: chain.id, bidId: num(bidId), price: price.toString(),
    filled: word(set.log.data, 0) === 1n, serial: Number(word(set.log.data, 1)), tokenId: word(set.log.data, 2).toString(),
    bidTx: r.transactionHash, lasnaTx: dec.log.transactionHash, settleTx: set.log.transactionHash,
    placedTs, decidedTs: decTs, settledTs: setTs,
    settleLatencyS: setTs - placedTs, wallClockMs: set.seenMs - t,
  };
};
const results = [await bidOne(base, env.BIDDER_1_PRIVATE_KEY, "Base"), await bidOne(uni, env.BIDDER_2_PRIVATE_KEY, "Unichain")];

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "Z";
const ok = results.every((r) => r.filled) && new Set(results.map((r) => r.serial)).size === results.length;
const report = { stamp, ok, saleId, supply: SUPPLY, deployment: dep,
  creation: { createTx: create.transactionHash, registerTx: reg.log.transactionHash, activateBaseTx: actBase.log.transactionHash, activateUniTx: actUni.log.transactionHash, wallClockMs: actUni.seenMs - createdAt },
  bids: results };
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, `loop-${stamp}.json`), JSON.stringify(report, null, 2));
const link = (ex, h) => `[${h.slice(0, 10)}](${ex}${h})`;
const md = [
  `# v1 loop ${stamp} — ${ok ? "PASS" : "FAIL"}`, "",
  `Sale \`${saleId}\` (supply ${SUPPLY}) created on Base Sepolia and opened on both chains through Reactive Lasna.`, "",
  `| Step | Transaction |`, `|---|---|`,
  `| createSale on Base Sepolia | ${link(base.ex, create.transactionHash)} |`,
  `| registered on Lasna | ${link(lasna.ex, reg.log.transactionHash)} |`,
  `| activated on Base Sepolia (callback) | ${link(base.ex, actBase.log.transactionHash)} |`,
  `| registered on Unichain Sepolia (callback) | ${link(uni.ex, actUni.log.transactionHash)} |`, "",
  `| Chain | Bid | Result | Serial | Lot token | Settle latency (block ts) | Wall clock | Bid tx | Lasna decision | Settlement |`,
  `|---|---|---|---|---|---|---|---|---|---|`,
  ...results.map((r) => `| ${r.chain} | ${r.bidId} | ${r.filled ? "filled" : "refunded"} | ${r.serial} | ${r.tokenId} | ${r.settleLatencyS} s | ${(r.wallClockMs / 1000).toFixed(1)} s | ${link(r.chainId === 84532 ? base.ex : uni.ex, r.bidTx)} | ${link(lasna.ex, r.lasnaTx)} | ${link(r.chainId === 84532 ? base.ex : uni.ex, r.settleTx)} |`),
].join("\n");
writeFileSync(join(outDir, `loop-${stamp}.md`), md + "\n");
console.log(md);
process.exit(ok ? 0 : 1);
