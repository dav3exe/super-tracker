"use client";

import { useQuery } from "@tanstack/react-query";
import { shouldRetry } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getTopHolders } from "@/services/top-holders";

export const useTopHolders = (mintAddress: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.topHolders(mintAddress),
    queryFn: ({ signal }) => getTopHolders(mintAddress, signal),
    enabled: !!mintAddress && enabled,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });
