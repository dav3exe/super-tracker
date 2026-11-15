"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { shouldRetry } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getPriceChart } from "@/services/price-chart";
import type { ChartInterval } from "@/types/chart";

export const usePriceChart = (mintAddress: string, interval: ChartInterval) =>
  useQuery({
    queryKey: queryKeys.priceChart(mintAddress, interval),
    queryFn: ({ signal }) => getPriceChart(mintAddress, interval, signal),
    enabled: !!mintAddress,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    retry: shouldRetry,
  });
