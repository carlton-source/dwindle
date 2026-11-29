// Dev-only browser wallet for verifying the UI end to end (never shipped to the app).
// A local JSON-RPC signer holding one testnet key from .env; a page script exposes it as window.ethereum.
// Usage: node scripts/dev-wallet.mjs [BIDDER_4] [port=8799]
// In the browser (Playwright addInitScript): see WALLET_SHIM below, printed on start.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createWalletClient, http, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8").split("\n").filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => {
    const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1)];
  }),
);
const who = process.argv[2] || "BIDDER_4";
const port = Number(process.argv[3] || 8799);
const account = privateKeyToAccount(env[`${who}_PRIVATE_KEY`]);
const rpcs = { 84532: env.BASE_SEPOLIA_RPC, 1301: env.UNICHAIN_SEPOLIA_RPC };
let chainId = 84532;
let rejectNext = false;

const handle = async ({ method, params = [] }) => {
  switch (method) {
    case "eth_requestAccounts":
    case "eth_accounts":
      return [account.address];
    case "eth_chainId":
      return toHex(chainId);
    case "wallet_switchEthereumChain": {
      const id = Number(params[0].chainId);
      if (!rpcs[id]) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 });
      chainId = id;
      return null;
    }
    case "wallet_addEthereumChain":
      return null;
    case "dev_rejectNext":
      rejectNext = true;
      return true;
    case "eth_sendTransaction": {
      if (rejectNext) { rejectNext = false; throw Object.assign(new Error("User rejected the request."), { code: 4001 }); }
      const tx = params[0];
      const client = createWalletClient({ account, transport: http(rpcs[chainId]) });
      return client.sendTransaction({
        chain: { id: chainId, name: String(chainId), nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpcs[chainId]] } } },
        to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n,
        gas: 400_000n, // a fixed limit skips estimation, like a wallet whose user confirms quickly
      });
    }
    default:
      throw Object.assign(new Error(`dev wallet: ${method} not supported`), { code: 4200 });
  }
};

createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") return res.end();
  let body = "";
  for await (const c of req) body += c;
  try {
    const result = await handle(JSON.parse(body));
    res.end(JSON.stringify({ result }));
  } catch (e) {
    res.end(JSON.stringify({ error: { code: e.code ?? -32000, message: e.message.split("\n")[0] } }));
  }
}).listen(port, "127.0.0.1", () => console.log(`dev wallet ${account.address} on http://127.0.0.1:${port}`));

export const WALLET_SHIM = `window.ethereum = { isDevWallet: true, request: async (a) => {
  const r = await fetch("http://127.0.0.1:${port}", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; throw e; } return j.result; } };`;
