import { apiGet } from "@/lib/api-client";
import type { Holder, HolderOrigins } from "@/types/holders";

export const getTopHolders = (mint: string, signal?: AbortSignal) =>
  apiGet<Holder[]>(`/api/tokens/${mint}/holders`, signal);

export const getHolderOrigins = (mint: string, signal?: AbortSignal) =>
  apiGet<HolderOrigins>(`/api/tokens/${mint}/holders/origins`, signal);
