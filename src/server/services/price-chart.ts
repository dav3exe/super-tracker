import { cacheLife } from "next/cache";
import { getEnv } from "@/server/env";
import { fetchJson } from "@/server/http";
import type { Candle, ChartInterval } from "@/types/chart";

const GECKO = "https://api.geckoterminal.com/api/v2/networks/solana";

/** Candles per request. Enough history at every interval without a range picker. */
const CANDLE_COUNT = 500;

const INTERVALS: Record<
  ChartInterval,
  { timeframe: "minute" | "hour" | "day"; aggregate: number; seconds: number }
> = {
  "1m": { timeframe: "minute", aggregate: 1, seconds: 60 },
  "5m": { timeframe: "minute", aggregate: 5, seconds: 300 },
  "15m": { timeframe: "minute", aggregate: 15, seconds: 900 },
  "1H": { timeframe: "hour", aggregate: 1, seconds: 3_600 },
  "4H": { timeframe: "hour", aggregate: 4, seconds: 14_400 },
  "1D": { timeframe: "day", aggregate: 1, seconds: 86_400 },
};

type GeckoPools = { data?: { attributes?: { address?: string } }[] };
type GeckoOhlcv = { data?: { attributes?: { ohlcv_list?: number[][] } } };

/** The token's most liquid pool, which GeckoTerminal lists first. */
const getTopPool = async (mint: string): Promise<string | null> => {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });

  const pools = await fetchJson<GeckoPools>(`${GECKO}/tokens/${mint}/pools?page=1`, {
    source: "GeckoTerminal",
  });
  return pools.data?.[0]?.attributes?.address ?? null;
};

const getGeckoCandles = async (mint: string, interval: ChartInterval): Promise<Candle[]> => {
  const pool = await getTopPool(mint);
  if (!pool) return [];

  const { timeframe, aggregate } = INTERVALS[interval];
  const res = await fetchJson<GeckoOhlcv>(
    `${GECKO}/pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${CANDLE_COUNT}&currency=usd&token=${mint}`,
    { source: "GeckoTerminal" }
  );

  // Rows arrive newest first as [time, open, high, low, close, volume].
  return (res.data?.attributes?.ohlcv_list ?? [])
    .map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }))
    .reverse();
};

type BirdeyeOhlcv = {
  data?: { items?: { unix_time: number; o: number; h: number; l: number; c: number; v?: number }[] };
};

const getBirdeyeCandles = async (mint: string, interval: ChartInterval): Promise<Candle[]> => {
  const { BIRDEYE_API_KEY, BIRDEYE_API_URL } = getEnv();
  if (!BIRDEYE_API_KEY) return [];

  const now = Math.floor(Date.now() / 1000);
  const from = now - INTERVALS[interval].seconds * CANDLE_COUNT;
  const res = await fetchJson<BirdeyeOhlcv>(
    `${BIRDEYE_API_URL}/defi/v3/ohlcv?address=${mint}&type=${interval}&time_from=${from}&time_to=${now}`,
    { source: "Birdeye", headers: { "x-api-key": BIRDEYE_API_KEY, "x-chain": "solana" } }
  );

  return (res.data?.items ?? []).map((item) => ({
    time: item.unix_time,
    open: Number(item.o),
    high: Number(item.h),
    low: Number(item.l),
    close: Number(item.c),
    volume: Number(item.v ?? 0),
  }));
};

/**
 * GeckoTerminal first (no key, 30 calls a minute for the whole server), with
 * Birdeye as the fallback when it fails or doesn't know the token.
 */
export const getPriceChart = async (mint: string, interval: ChartInterval): Promise<Candle[]> => {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 300 });

  try {
    const candles = await getGeckoCandles(mint, interval);
    if (candles.length > 0) return candles;
  } catch (error) {
    console.warn("GeckoTerminal chart failed, trying Birdeye:", error);
  }
  return getBirdeyeCandles(mint, interval);
};
