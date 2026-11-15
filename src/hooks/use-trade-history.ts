"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { shouldRetry } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getTradeHistoryPage } from "@/services/trade-history";
import type { TradeHistoryPage } from "@/types/trades";

type TradeHistoryArgs = {
  walletAddress: string;
  mintAddress: string;
};

/**
 * Every change in the holder's balance of this token. Runs only when the
 * holder row is expanded. A `nextCursor` means older history is still unread.
 */
export const useTradeHistory = ({
  walletAddress,
  mintAddress,
  enabled,
}: TradeHistoryArgs & { enabled: boolean }) =>
  useQuery({
    queryKey: queryKeys.tradeHistory(walletAddress, mintAddress),
    queryFn: ({ signal }) => getTradeHistoryPage(walletAddress, mintAddress, undefined, signal),
    enabled: !!walletAddress && !!mintAddress && enabled,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  });

/**
 * "Load more history": fetches the next, older page and appends it to the
 * cached history, so the row recalculates from everything read so far.
 */
export const useOlderTradeHistory = ({ walletAddress, mintAddress }: TradeHistoryArgs) => {
  const queryClient = useQueryClient();
  const key = queryKeys.tradeHistory(walletAddress, mintAddress);

  return useMutation({
    mutationFn: (cursor: string) => getTradeHistoryPage(walletAddress, mintAddress, cursor),
    onSuccess: (older) => {
      queryClient.setQueryData<TradeHistoryPage>(key, (current) => ({
        events: [...(current?.events ?? []), ...older.events],
        nextCursor: older.nextCursor,
      }));
    },
  });
};
