import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getLaunchHistory } from "@/server/services/launch-history";

/**
 * GET /api/tokens/:mint/launch: who bought in the token's first 100
 * transactions, and how many blocks after launch. Public.
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  return handle(
    request,
    { name: "launch", rateLimit: LIMITS.heavy, cacheSeconds: 3600 },
    async () => {
      const mint = solanaAddressSchema.parse((await ctx.params).mint);
      return getLaunchHistory(mint);
    }
  );
}
