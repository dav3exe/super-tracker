"use client";

import { useQuery } from "@tanstack/react-query";
import { shouldRetry } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getHolderOrigins, getTopHolders } from "@/services/top-holders";

export const useTopHolders = (mintAddress: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.topHolders(mintAddress),
    queryFn: ({ signal }) => getTopHolders(mintAddress, signal),
    enabled: !!mintAddress && enabled,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });

/**
 * Where the top holders' wallets were funded from. Loaded after the list is
 * on screen, since it takes a few seconds and the list is useful without it.
 */
export const useHolderOrigins = (mintAddress: string, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.holderOrigins(mintAddress),
    queryFn: ({ signal }) => getHolderOrigins(mintAddress, signal),
    enabled: !!mintAddress && enabled,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });
