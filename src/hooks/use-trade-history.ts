"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { FULL_SCAN_PAGES, QUICK_SCAN_PAGES, getTradeHistory } from "@/services/top-holders";
import type { TradeScanState } from "@/services/top-holders";

type TradeHistoryArgs = {
  walletAddress: string;
  mintAddress: string;
  mintCreatedAt: number | null;
  totalSupply: number | null;
};

const tradeHistoryKey = ({ walletAddress, mintAddress, mintCreatedAt, totalSupply }: TradeHistoryArgs) =>
  queryKeys.tradeHistory(walletAddress, mintAddress, { mintCreatedAt, totalSupply });

/**
 * Quick scan: the wallet's latest 500 swaps at most. Runs only when the
 * holder row is expanded. `scanIncomplete` means older history is unread.
 */
export const useTradeHistory = (args: TradeHistoryArgs & { enabled: boolean }) => {
  const { enabled, ...scanArgs } = args;

  return useQuery({
    queryKey: tradeHistoryKey(scanArgs),
    queryFn: ({ signal }) =>
      getTradeHistory({ ...scanArgs, maxPages: QUICK_SCAN_PAGES, signal }),
    enabled: !!scanArgs.walletAddress && !!scanArgs.mintAddress && enabled,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
  });
};

/**
 * Deeper scan, triggered by "Load more history". Resumes where the last scan
 * stopped and writes its result over the quick scan's cache entry, so the
 * row re-renders with the fuller data.
 */
export const useFullTradeHistory = (args: TradeHistoryArgs) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (resume: TradeScanState) =>
      getTradeHistory({ ...args, maxPages: FULL_SCAN_PAGES, resume }),
    onSuccess: (result) => {
      queryClient.setQueryData(tradeHistoryKey(args), result);
    },
  });
};
