import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getWalletOverview } from "@/server/services/wallet-overview";

// Reads up to 1,000 transactions, which can take longer than the default limit.
export const maxDuration = 60;

/** GET /api/wallets/:address/overview: holdings and a year of trading PnL. Public. */
export async function GET(request: Request, ctx: { params: Promise<{ address: string }> }) {
  return handle(
    request,
    { name: "wallet", rateLimit: LIMITS.heavy, cacheSeconds: 300 },
    async () => {
      const wallet = solanaAddressSchema.parse((await ctx.params).address);
      return getWalletOverview(wallet);
    }
  );
}
