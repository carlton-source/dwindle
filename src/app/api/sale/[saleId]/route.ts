import { featuredSale } from "@/lib/deployment";
import { readSale } from "@/lib/read-sale";

// Live poll target for the sale page. Reads all three chains on every request (no cache):
// the page labels each read with its own time.
export async function GET(_req: Request, ctx: { params: Promise<{ saleId: string }> }) {
  const { saleId } = await ctx.params;
  if (!/^0x[0-9a-fA-F]{64}$/.test(saleId)) {
    return Response.json({ error: "A sale id is 32 bytes of hex.", readAt: new Date().toISOString() }, { status: 400 });
  }
  const from = saleId.toLowerCase() === featuredSale.saleId ? featuredSale.fromBlock : undefined;
  const view = await readSale(saleId as `0x${string}`, from);
  // Not registered on Lasna yet is an answer (404: a sale that is opening, or no sale); anything else is an RPC failure.
  const status = !("error" in view) ? 200 : view.error.includes("not registered") ? 404 : 502;
  return Response.json(view, { status, headers: { "cache-control": "no-store" } });
}
