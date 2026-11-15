"use client";

import { useQuery } from "@tanstack/react-query";
import { shouldRetry } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getWalletOverview } from "@/services/wallet-overview";

/** Portfolio + 1M/3M/6M/1Y PnL for a holder. Runs only once the user asks for it. */
export const useWalletOverview = (walletAddress: string, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.walletOverview(walletAddress),
    queryFn: ({ signal }) => getWalletOverview(walletAddress, signal),
    enabled: !!walletAddress && enabled,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });
