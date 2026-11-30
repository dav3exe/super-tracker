import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getLiquidityLock } from "@/server/services/liquidity-lock";

/** GET /api/tokens/:mint/liquidity: how much pooled liquidity is locked or burned. Public. */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  return handle(
    request,
    { name: "liquidity", rateLimit: LIMITS.standard, cacheSeconds: 600 },
    async () => {
      const mint = solanaAddressSchema.parse((await ctx.params).mint);
      return getLiquidityLock(mint);
    }
  );
}
