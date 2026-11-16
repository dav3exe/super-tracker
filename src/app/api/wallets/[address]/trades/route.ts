import { z } from "zod";
import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { assertIsTopHolder } from "@/server/services/top-holders";
import { getTradeHistoryPage } from "@/server/services/trade-history";

const querySchema = z.object({
  mint: solanaAddressSchema,
  // Helius pagination tokens look like "slot:position".
  cursor: z
    .string()
    .regex(/^\d{1,20}:\d{1,10}$/, "The cursor is invalid.")
    .optional(),
});

/**
 * GET /api/wallets/:address/trades?mint=…&cursor=…: every change in the
 * wallet's balance of one token, newest first, for a wallet that is a top
 * holder of that token. Public.
 */
export async function GET(request: Request, ctx: { params: Promise<{ address: string }> }) {
  return handle(
    request,
    { name: "trades", rateLimit: LIMITS.heavy, cacheSeconds: 120 },
    async () => {
      const wallet = solanaAddressSchema.parse((await ctx.params).address);
      const search = new URL(request.url).searchParams;
      const { mint, cursor } = querySchema.parse({
        mint: search.get("mint") ?? "",
        cursor: search.get("cursor") ?? undefined,
      });
      await assertIsTopHolder(mint, wallet);
      return getTradeHistoryPage(wallet, mint, cursor);
    }
  );
}
