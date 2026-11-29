"use client";

import { createPublicClient, encodeFunctionData, http, parseEventLogs, toHex, type Hex } from "viem";
import { deskAbi } from "./abi";
import { chains, type ChainKey } from "./deployment";

type Eip1193 = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, cb: (...args: unknown[]) => void) => void;
};

export function provider(): Eip1193 | null {
  if (typeof window === "undefined") return null;
  return ((window as unknown as { ethereum?: Eip1193 }).ethereum ?? null) as Eip1193 | null;
}

export async function connect(): Promise<Hex> {
  const p = provider();
  if (!p) throw new WalletError("No browser wallet found. Install one (MetaMask, Rabby, Coinbase Wallet) to bid.");
  const accounts = (await p.request({ method: "eth_requestAccounts" })) as Hex[];
  if (!accounts[0]) throw new WalletError("The wallet returned no account.");
  return accounts[0];
}

export async function switchTo(key: ChainKey): Promise<void> {
  const p = provider();
  if (!p) throw new WalletError("No browser wallet found.");
  const c = chains[key];
  const chainId = toHex(c.id);
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw asWalletError(e);
    await p.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: c.name,
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [c.walletRpc],
          blockExplorerUrls: [c.explorer],
        },
      ],
    });
  }
}

export type PlacedBid = { chain: ChainKey; txHash: Hex; bidId: string; paid: bigint; placedAt: number };

/** Sends bid(saleId) with `value`; the desk keeps this second's price and returns the rest in the same tx. */
export async function sendBid(key: ChainKey, from: Hex, saleId: Hex, value: bigint): Promise<Hex> {
  const p = provider();
  if (!p) throw new WalletError("No browser wallet found.");
  const data = encodeFunctionData({ abi: deskAbi, functionName: "bid", args: [BigInt(saleId)] });
  try {
    return (await p.request({
      method: "eth_sendTransaction",
      params: [{ from, to: chains[key].desk, data, value: toHex(value) }],
    })) as Hex;
  } catch (e) {
    throw asWalletError(e);
  }
}

/** Takes back a bid still unsettled after the sale's reclaim window. Returns the transaction hash. */
export async function sendReclaim(key: ChainKey, from: Hex, bidId: string): Promise<Hex> {
  const p = provider();
  if (!p) throw new WalletError("No browser wallet found.");
  const data = encodeFunctionData({ abi: deskAbi, functionName: "reclaim", args: [BigInt(bidId)] });
  try {
    return (await p.request({ method: "eth_sendTransaction", params: [{ from, to: chains[key].desk, data }] })) as Hex;
  } catch (e) {
    throw asWalletError(e);
  }
}

export async function waitForReceipt(key: ChainKey, hash: Hex): Promise<void> {
  const client = createPublicClient({ transport: http(chains[key].rpc) });
  const r = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success") throw new WalletError("The transaction reverted on chain.");
}

export type NewSale = { supply: bigint; startPrice: bigint; floorPrice: bigint; decayPerSecond: bigint; startTime: bigint; reclaimAfter: bigint };

/** Sends createSale on `key`; returns the transaction hash. */
export async function sendCreateSale(key: ChainKey, from: Hex, p: NewSale): Promise<Hex> {
  const provider_ = provider();
  if (!provider_) throw new WalletError("No browser wallet found.");
  const data = encodeFunctionData({ abi: deskAbi, functionName: "createSale", args: [p] });
  try {
    return (await provider_.request({ method: "eth_sendTransaction", params: [{ from, to: chains[key].desk, data }] })) as Hex;
  } catch (e) {
    throw asWalletError(e);
  }
}

/** Waits for createSale to land and returns the new sale id from its SaleCreated log. */
export async function waitForSale(key: ChainKey, hash: Hex): Promise<Hex> {
  const client = createPublicClient({ transport: http(chains[key].rpc) });
  const r = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success") throw new WalletError("createSale reverted on chain. Check the numbers and try again.");
  const [created] = parseEventLogs({ abi: deskAbi, eventName: "SaleCreated", logs: r.logs });
  if (!created) throw new WalletError("The transaction landed but created no sale.");
  return toHex(created.args.saleId, { size: 32 });
}

/** Gas one bid used on either desk (measured on Base and Unichain Sepolia, 2026-11-29). */
export const BID_GAS = 174_133n;

/** An estimate of a bid's network fee: the chain's gas price now times a bid's measured gas. */
export async function bidFee(key: ChainKey): Promise<bigint> {
  const client = createPublicClient({ transport: http(chains[key].rpc) });
  return (await client.getGasPrice()) * BID_GAS;
}

/** Reads the sale's state on `key` right before signing, so a sale that just sold out is never bid into blind. */
export async function assertOpen(key: ChainKey, saleId: Hex): Promise<void> {
  const client = createPublicClient({ transport: http(chains[key].rpc) });
  const sale = await client.readContract({ address: chains[key].desk, abi: deskAbi, functionName: "sale", args: [BigInt(saleId)] });
  if (sale.state === 3) throw new WalletError(`This sale sold out a moment ago and ${chains[key].name} has closed it. Nothing was sent.`);
  if (sale.state !== 2) throw new WalletError(`This sale isn't open on ${chains[key].name} yet. Nothing was sent; try again in a few seconds.`);
}

export async function waitForBid(key: ChainKey, txHash: Hex): Promise<PlacedBid> {
  const client = createPublicClient({ transport: http(chains[key].rpc) });
  const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 120_000 });
  if (receipt.status !== "success") throw new WalletError("The bid transaction reverted on chain. Nothing was taken.");
  const [placed] = parseEventLogs({ abi: deskAbi, eventName: "BidPlaced", logs: receipt.logs });
  if (!placed) throw new WalletError("The transaction landed but carried no bid.");
  return {
    chain: key,
    txHash,
    bidId: placed.args.bidId.toString(),
    paid: placed.args.paid,
    placedAt: Number(placed.args.placedAt),
  };
}

export class WalletError extends Error {
  /** True when the person declined in their wallet: not a failure, nothing was sent. */
  cancelled = false;
}

function asWalletError(e: unknown): WalletError {
  const code = (e as { code?: number }).code;
  if (code === 4001) {
    const w = new WalletError("You cancelled in the wallet. Nothing was sent.");
    w.cancelled = true;
    return w;
  }
  const msg = (e as { message?: string }).message ?? String(e);
  if (/revert/i.test(msg)) return new WalletError("The chain refused this transaction (the sale may have just sold out or closed). Nothing was taken.");
  if (/insufficient funds/i.test(msg)) return new WalletError("Not enough testnet ETH in this wallet for the bid and its gas.");
  return new WalletError(msg.split("\n")[0]);
}
