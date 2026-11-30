import { z } from "zod";
import { solanaAddressSchema } from "@/schemas/address";
import { LIMITS, handle } from "@/server/api";
import { getPriceChart } from "@/server/services/price-chart";
import { CHART_INTERVALS } from "@/types/chart";

const querySchema = z.object({
  interval: z.enum(CHART_INTERVALS, "Choose a supported candle interval."),
});

/** GET /api/tokens/:mint/chart?interval=15m: the latest 500 candles. Public. */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  return handle(
    request,
    { name: "chart", rateLimit: LIMITS.standard, cacheSeconds: 30 },
    async () => {
      const mint = solanaAddressSchema.parse((await ctx.params).mint);
      const { interval } = querySchema.parse({
        interval: new URL(request.url).searchParams.get("interval") ?? "15m",
      });
      return getPriceChart(mint, interval);
    }
  );
}
