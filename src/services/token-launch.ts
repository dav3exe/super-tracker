import { apiGet } from "@/lib/api-client";
import type { LaunchHistory, LiquidityLock } from "@/types/launch";

export const getLaunchHistory = (mint: string, signal?: AbortSignal) =>
  apiGet<LaunchHistory>(`/api/tokens/${mint}/launch`, signal);

export const getLiquidityLock = (mint: string, signal?: AbortSignal) =>
  apiGet<LiquidityLock>(`/api/tokens/${mint}/liquidity`, signal);
