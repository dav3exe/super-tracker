import { apiGet } from "@/lib/api-client";
import type { TokenOverview } from "@/types/token";

export const getTokenOverview = (mint: string, signal?: AbortSignal) =>
  apiGet<TokenOverview>(`/api/tokens/${mint}`, signal);
