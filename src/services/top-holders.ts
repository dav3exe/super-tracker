import { apiGet } from "@/lib/api-client";
import type { AnalyzedHolder } from "@/types/holders";

export const getTopHolders = (mint: string, signal?: AbortSignal) =>
  apiGet<AnalyzedHolder[]>(`/api/tokens/${mint}/holders`, signal);
