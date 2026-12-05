import { apiGet } from "@/lib/api-client";
import type { Candle, ChartInterval } from "@/types/chart";

export const getPriceChart = (mint: string, interval: ChartInterval, signal?: AbortSignal) =>
  apiGet<Candle[]>(`/api/tokens/${mint}/chart?interval=${interval}`, signal);
