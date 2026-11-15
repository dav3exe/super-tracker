"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import {
  classifyOwners,
  detectBundling,
  getMintCreationTimestamp,
  getMultipleAccountOwners,
  getTopHolders,
} from "@/services/top-holders";
import type { AnalyzedHolder } from "@/types/holders";

// Three requests in total, whatever the size of the token.
const fetchHoldersWithOwners = async (
  mintAddress: string,
  signal: AbortSignal
): Promise<AnalyzedHolder[]> => {
  const rawHolders = await getTopHolders(mintAddress, signal);
  const accountInfos = await getMultipleAccountOwners(
    rawHolders.map((h) => h.address),
    signal
  );
  const ownerKinds = await classifyOwners(
    accountInfos.map((a) => a.owner),
    signal
  );

  return detectBundling(
    rawHolders.map((h, i) => {
      const { owner } = accountInfos[i];
      const kind = ownerKinds.get(owner);
      return {
        tokenAccount: h.address,
        walletAddress: owner,
        uiAmount: h.uiAmount,
        isLP: kind === "pool",
        isProgram: kind === "program",
      };
    })
  );
};

export const useTopHolders = (mintAddress: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.topHolders(mintAddress),
    queryFn: ({ signal }) => fetchHoldersWithOwners(mintAddress, signal),
    enabled: !!mintAddress && enabled,
    staleTime: 5 * 60 * 1000,
    // Refocusing the tab shouldn't spend requests; the panel has no stale data to hide.
    refetchOnWindowFocus: false,
    retry: 2,
  });

// Fetched once per token and shared by every holder row, so expanding a row
// never triggers its own scan of the mint's signatures.
export const useMintCreatedAt = (mintAddress: string, enabled = true) =>
  useQuery({
    queryKey: queryKeys.mintCreatedAt(mintAddress),
    queryFn: ({ signal }) => getMintCreationTimestamp(mintAddress, signal),
    enabled: !!mintAddress && enabled,
    staleTime: Infinity,
    retry: 1,
  });
