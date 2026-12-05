import { cacheLife } from "next/cache";
import { UpstreamError } from "@/server/errors";
import { fetchJson } from "@/server/http";

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Current SOL price in USD. Throws rather than returning 0, which would zero every dollar figure. */
export const getSolPrice = async (): Promise<number> => {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 600 });

  try {
    // Jupiter prices by mint; `ids=SOL` returns an empty object.
    const res = await fetchJson<Record<string, { usdPrice?: number }>>(
      `https://lite-api.jup.ag/price/v3?ids=${WSOL_MINT}`,
      { source: "Jupiter", timeoutMs: 8_000 }
    );
    const price = res[WSOL_MINT]?.usdPrice;
    if (price && price > 0) return price;
  } catch {
    // Fall through to CoinGecko.
  }

  const fallback = await fetchJson<{ solana?: { usd?: number } }>(
    "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
    { source: "CoinGecko", timeoutMs: 8_000 }
  );
  const price = fallback.solana?.usd;
  if (!price || price <= 0) throw new UpstreamError("CoinGecko", "returned no SOL price");
  return price;
};

const DAY = 86_400;
// Raydium's SOL/USDC pool: a deep, old market, so its daily closes go back years.
const SOL_USDC_POOL = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2";

type GeckoOhlcv = { data?: { attributes?: { ohlcv_list?: number[][] } } };

/** Daily SOL closes for about the last 1,000 days, as [day number, price] pairs. */
const getSolDailyCloses = async (): Promise<[number, number][]> => {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 3600, expire: 86_400 });

  const res = await fetchJson<GeckoOhlcv>(
    `https://api.geckoterminal.com/api/v2/networks/solana/pools/${SOL_USDC_POOL}/ohlcv/day?aggregate=1&limit=1000&currency=usd&token=${WSOL_MINT}`,
    { source: "GeckoTerminal" }
  );
  return (res.data?.attributes?.ohlcv_list ?? []).map(([time, , , , close]) => [
    Math.floor(time / DAY),
    close,
  ]);
};

export type SolPricer = (timestamp: number) => number;

/**
 * Prices SOL on the day of a trade, so an entry from months ago isn't valued
 * at today's price. Falls back to the current price for days the history
 * doesn't cover, or when the history can't be loaded.
 */
export const getSolPricer = async (): Promise<SolPricer> => {
  const current = await getSolPrice();
  let closes = new Map<number, number>();
  try {
    closes = new Map(await getSolDailyCloses());
  } catch (error) {
    console.warn("SOL price history unavailable; using the current price:", error);
  }

  return (timestamp) => closes.get(Math.floor(timestamp / DAY)) ?? current;
};
