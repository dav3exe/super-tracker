import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getHolderOrigins } from "@/server/services/holder-origins";

/**
 * GET /api/tokens/:mint/holders/origins: where each top holder's wallet was
 * funded from, and which holders share a funder. Public.
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  return handle(
    request,
    {
      name: "origins",
      rateLimit: LIMITS.heavy,
      // A partial answer shouldn't sit in the CDN while the missing wallets could be retried.
      cacheSeconds: (origins) => (origins.failedLookups > 0 ? 30 : 600),
    },
    async () => {
      const mint = solanaAddressSchema.parse((await ctx.params).mint);
      return getHolderOrigins(mint);
    }
  );
}
