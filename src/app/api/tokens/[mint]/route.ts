import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getTokenOverview } from "@/server/services/token-overview";

/** GET /api/tokens/:mint: price, supply, safety facts and trading stats. Public. */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  return handle(
    request,
    { name: "token", rateLimit: LIMITS.standard, cacheSeconds: 15 },
    async () => {
      const mint = solanaAddressSchema.parse((await ctx.params).mint);
      return getTokenOverview(mint);
    }
  );
}
