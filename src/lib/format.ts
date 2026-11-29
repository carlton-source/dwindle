import { formatEther } from "viem";

/** ETH with fixed precision, trailing zeros kept so the ticking digits don't jump. */
export function eth(wei: bigint | string, digits = 7): string {
  const v = typeof wei === "string" ? BigInt(wei) : wei;
  const [i, f = ""] = formatEther(v).split(".");
  return `${i}.${(f + "0".repeat(digits)).slice(0, digits)}`;
}

export function serial(n: number, width = 3): string {
  return String(n).padStart(width, "0");
}

export function shortHex(h: string, head = 6, tail = 4): string {
  return h.length <= head + tail + 1 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}

const utcTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
  hour12: false,
});
const utcDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function utc(unixSeconds: number): string {
  return `${utcTime.format(unixSeconds * 1000)} UTC`;
}

export function utcDay(unixSeconds: number): string {
  return `${utcDate.format(unixSeconds * 1000)}, ${utc(unixSeconds)}`;
}

export function seconds(s: number | undefined): string {
  return s === undefined ? "—" : `${s} s`;
}
