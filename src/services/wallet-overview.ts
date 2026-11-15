import { apiGet } from "@/lib/api-client";
import type { WalletOverview } from "@/types/wallet";

export const getWalletOverview = (wallet: string, signal?: AbortSignal) =>
  apiGet<WalletOverview>(`/api/wallets/${wallet}/overview`, signal);
