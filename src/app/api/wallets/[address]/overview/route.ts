import { z } from "zod";
import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { assertIsTopHolder } from "@/server/services/top-holders";
import { getWalletOverview } from "@/server/services/wallet-overview";

const querySchema = z.object({ mint: solanaAddressSchema });

// Reads up to 1,000 transactions, which can take longer than the default limit.
export const maxDuration = 60;

/**
 * GET /api/wallets/:address/overview?mint=…: holdings and a year of trading
 * PnL, for a wallet that is a top holder of that token. Public.
 */
export async function GET(request: Request, ctx: { params: Promise<{ address: string }> }) {
  return handle(
    request,
    { name: "wallet", rateLimit: LIMITS.heavy, cacheSeconds: 300 },
    async () => {
      const wallet = solanaAddressSchema.parse((await ctx.params).address);
      const { mint } = querySchema.parse({
        mint: new URL(request.url).searchParams.get("mint") ?? "",
      });
      await assertIsTopHolder(mint, wallet);
      return getWalletOverview(wallet);
    }
  );
}
