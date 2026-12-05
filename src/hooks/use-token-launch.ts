"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { shouldRetry } from "@/lib/api-client";
import { analyzeLaunch } from "@/lib/launch";
import { queryKeys } from "@/lib/query-keys";
import { getLaunchHistory, getLiquidityLock } from "@/services/token-launch";

type LaunchArgs = { mintAddress: string; creator: string | null; totalSupply: number | null };

/**
 * Same-block buying groups in the token's first transactions. The history is
 * fetched once per token and shared by every component that asks for it.
 */
export const useLaunchAnalysis = ({ mintAddress, creator, totalSupply }: LaunchArgs) => {
  const query = useQuery({
    queryKey: queryKeys.launchHistory(mintAddress),
    queryFn: ({ signal }) => getLaunchHistory(mintAddress, signal),
    enabled: !!mintAddress,
    // A launch never changes.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });

  const analysis = useMemo(
    () => (query.data ? analyzeLaunch(query.data.buys, { creator, totalSupply }) : undefined),
    [query.data, creator, totalSupply]
  );

  return { query, history: query.data, analysis };
};

export const useLiquidityLock = (mintAddress: string) =>
  useQuery({
    queryKey: queryKeys.liquidityLock(mintAddress),
    queryFn: ({ signal }) => getLiquidityLock(mintAddress, signal),
    enabled: !!mintAddress,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });
