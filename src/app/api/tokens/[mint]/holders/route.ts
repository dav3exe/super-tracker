import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getTopHoldersWithOwners } from "@/server/services/top-holders";

/** GET /api/tokens/:mint/holders: the largest holders, each classified. Public. */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  return handle(
    request,
    { name: "holders", rateLimit: LIMITS.standard, cacheSeconds: 120 },
    async () => {
      const mint = solanaAddressSchema.parse((await ctx.params).mint);
      return getTopHoldersWithOwners(mint);
    }
  );
}
