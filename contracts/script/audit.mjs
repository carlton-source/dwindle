// Public serial audit, independent of the website: reads Reactive Lasna's Decision log for a sale and asks each
// chain's DwindleDesk (the lot contract) who owns every serial. Passes when every serial 1..sold was decided once,
// exists on exactly one chain, belongs to the bidder Lasna decided for, and nothing exists past the count.
// Usage (from the repo root): node contracts/script/audit.mjs <saleId> [v2|v1]
import { createPublicClient, http, parseAbi } from "viem";
import { readFileSync } from "node:fs";

const [saleId, version = "v2"] = process.argv.slice(2);
if (!/^0x[0-9a-fA-F]{64}$/.test(saleId ?? "")) { console.error("usage: node contracts/script/audit.mjs <saleId> [v2|v1]"); process.exit(2); }
const dep = JSON.parse(readFileSync(new URL(`../../docs/evidence/${version}/deployment.json`, import.meta.url), "utf8"));
const MC = "0xcA11bde05977b3631167028862bE2a173976CA11";
const L2 = {
  84532: { name: "Base Sepolia", client: createPublicClient({ transport: http("https://base-sepolia-rpc.publicnode.com") }), desk: dep.deskBase.address },
  1301: { name: "Unichain Sepolia", client: createPublicClient({ transport: http("https://unichain-sepolia-rpc.publicnode.com") }), desk: dep.deskUnichain.address },
};
const lasna = createPublicClient({ transport: http("https://lasna-rpc.rnk.dev/") });
const bookAbi = parseAbi([
  "function books(uint256) view returns (uint256 supply, uint256 sold, uint64 saleNo, uint256 originChainId, bool closed)",
  "event Decision(uint256 indexed chainId, uint256 indexed saleId, uint256 indexed bidId, bool filled, uint256 serial, uint256 originBlock, uint256 originTxHash)",
]);
const deskAbi = parseAbi([
  "function ownerOf(uint256) view returns (address)",
  "function bids(uint256) view returns (address bidder, uint256 saleId, uint256 paid, uint256 placedAt, uint8 state)",
]);

const [supply, sold, saleNo] = await lasna.readContract({ address: dep.book.address, abi: bookAbi, functionName: "books", args: [BigInt(saleId)] });
if (saleNo === 0n) { console.error("sale not registered on Lasna"); process.exit(1); }
const deployBlock = (await lasna.getTransactionReceipt({ hash: dep.book.tx })).blockNumber;
const head = await lasna.getBlockNumber();
const decisions = [];
for (let f = deployBlock; f <= head; f += 9000n) {
  const t = f + 8999n < head ? f + 8999n : head;
  decisions.push(...(await lasna.getContractEvents({ address: dep.book.address, abi: bookAbi, eventName: "Decision", args: { saleId: BigInt(saleId) }, fromBlock: f, toBlock: t })));
}
const bySerial = new Map();
for (const d of decisions) if (d.args.filled) {
  const s = Number(d.args.serial);
  bySerial.set(s, [...(bySerial.get(s) ?? []), d]);
}
const upTo = Math.min(Number(supply), Number(sold) + 2);
const ids = Array.from({ length: upTo }, (_, i) => saleNo * 1_000_000n + BigInt(i + 1));
const owners = {};
for (const [id, c] of Object.entries(L2)) {
  const res = await c.client.multicall({ multicallAddress: MC, allowFailure: true, contracts: ids.map((t) => ({ address: c.desk, abi: deskAbi, functionName: "ownerOf", args: [t] })) });
  owners[id] = res.map((r) => (r.status === "success" ? r.result.toLowerCase() : null));
}

let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL  ${msg}`); };
for (let s = 1; s <= upTo; s++) {
  const onBase = owners[84532][s - 1], onUni = owners[1301][s - 1];
  if (s > Number(sold)) { if (onBase || onUni) fail(`serial ${s}: a lot exists past the ${sold} sold`); continue; }
  const ds = bySerial.get(s) ?? [];
  if (ds.length !== 1) { fail(`serial ${s}: decided ${ds.length} times on Lasna`); continue; }
  if (onBase && onUni) { fail(`serial ${s}: minted on both chains`); continue; }
  const chain = Number(ds[0].args.chainId);
  const owner = chain === 84532 ? onBase : onUni;
  const other = chain === 84532 ? onUni : onBase;
  if (other) { fail(`serial ${s}: minted on the chain it wasn't decided for`); continue; }
  if (owner) {
    const [bidder] = await L2[chain].client.readContract({ address: L2[chain].desk, abi: deskAbi, functionName: "bids", args: [ds[0].args.bidId] });
    if (bidder.toLowerCase() !== owner) fail(`serial ${s}: owner ${owner} is not the bidder ${bidder}`);
  }
  console.log(`ok    serial ${String(s).padStart(3, "0")}  decided for ${L2[chain].name.padEnd(16)}  ${owner ? `owned by ${owner}` : "not minted (settling or voided)"}`);
}
console.log(`\nSale No. ${saleNo} (${saleId}): Lasna counts ${sold} of ${supply} sold, ${decisions.filter((d) => d.args.filled).length} fill decisions.`);
console.log(failures === 0 ? "PASS  every serial decided once, on at most one chain, owned by its bidder; nothing past the count" : `FAIL  ${failures} problem(s)`);
process.exit(failures === 0 ? 0 : 1);
