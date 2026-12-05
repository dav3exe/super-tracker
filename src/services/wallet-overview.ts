import { apiGet } from "@/lib/api-client";
import type { WalletOverview } from "@/types/wallet";

/** `mint` is the token being analyzed; the server only reads wallets that are its top holders. */
export const getWalletOverview = (wallet: string, mint: string, signal?: AbortSignal) =>
  apiGet<WalletOverview>(
    `/api/wallets/${wallet}/overview?${new URLSearchParams({ mint })}`,
    signal
  );
