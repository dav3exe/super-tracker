"use client";

import { useQuery } from "@tanstack/react-query";
import { useToken } from "@/context/token-context";
import { ApiClientError, shouldRetry } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getTokenOverview } from "@/services/token-overview";

export type ActiveTokenStatus = "idle" | "loading" | "error" | "invalid" | "ready";

/**
 * The overview request for the submitted mint. Every component reads the
 * token from here (React Query dedupes and caches it), so there is never
 * more than one request per address.
 */
export const useActiveToken = () => {
  const { tokenAddress } = useToken();

  const query = useQuery({
    queryKey: queryKeys.tokenOverview(tokenAddress),
    queryFn: ({ signal }) => getTokenOverview(tokenAddress, signal),
    enabled: !!tokenAddress,
    // The server caches the overview for about 20 seconds, so this stays cheap.
    refetchInterval: (q) => (q.state.data ? 30_000 : false),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    staleTime: 20_000,
    retry: shouldRetry,
  });

  const token = query.data;

  // Data wins over the error flag: a failed background refresh keeps the last
  // good token on screen instead of tearing the whole dashboard down.
  let status: ActiveTokenStatus = "idle";
  if (tokenAddress) {
    if (token) status = "ready";
    else if (query.isPending) status = "loading";
    else if (query.error instanceof ApiClientError && query.error.status === 404) status = "invalid";
    else status = "error";
  }

  return { tokenAddress, token, status, query };
};
