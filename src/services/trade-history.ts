import { apiGet } from "@/lib/api-client";
import type { TradeHistoryPage } from "@/types/trades";

export const getTradeHistoryPage = (
  wallet: string,
  mint: string,
  cursor?: string,
  signal?: AbortSignal
) => {
  const query = new URLSearchParams({ mint });
  if (cursor) query.set("cursor", cursor);
  return apiGet<TradeHistoryPage>(`/api/wallets/${wallet}/trades?${query}`, signal);
};
