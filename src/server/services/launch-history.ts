import { cacheLife } from "next/cache";
import { heliusRpc } from "@/server/helius";
import {
  SOL_PAYMENT_THRESHOLD,
  STABLE_PAYMENT_THRESHOLD,
  getWalletDeltas,
  type RawTransaction,
} from "@/server/services/wallet-history";
import type { EarlyBuy, LaunchHistory } from "@/types/launch";

/** One page: the token's first 100 transactions, for 10 Helius credits. */
const EARLY_TRANSACTIONS = 100;

export type EarlyTransaction = Omit<RawTransaction, "transaction"> & {
  slot: number;
  transaction: {
    signatures: string[];
    message: { accountKeys: { pubkey: string; signer?: boolean }[] };
  };
};

/**
 * Wallets that signed a transaction, ended it with more of the token, and
 * paid SOL or a stablecoin for it. A buyer signs and pays for their own
 * purchase. The pool that hands the tokens over doesn't sign, and a creator
 * minting the supply or a wallet claiming an airdrop pays nothing but the
 * fee and rent, so neither is a buy.
 */
export const findEarlyBuys = (transactions: EarlyTransaction[], mint: string): EarlyBuy[] => {
  const launchSlot = transactions[0]?.slot;
  if (launchSlot === undefined) return [];

  const buys: EarlyBuy[] = [];
  for (const tx of transactions) {
    const signers = tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey);

    for (const wallet of signers) {
      const deltas = getWalletDeltas(tx, wallet);
      const tokens = deltas?.tokens.get(mint) ?? 0;
      if (!deltas || tokens <= 0) continue;

      const paid =
        -deltas.sol > SOL_PAYMENT_THRESHOLD || -deltas.stableUsd > STABLE_PAYMENT_THRESHOLD;
      if (!paid) continue;

      buys.push({
        wallet,
        signature: tx.transaction.signatures[0],
        blocksAfterLaunch: tx.slot - launchSlot,
        tokens,
      });
    }
  }
  return buys;
};

/** A launch never changes, so this is cached for a long time. */
export const getLaunchHistory = async (mint: string): Promise<LaunchHistory> => {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 86_400, expire: 604_800 });

  const result = await heliusRpc<{ data: EarlyTransaction[]; paginationToken: string | null }>(
    "getTransactionsForAddress",
    [
      mint,
      {
        transactionDetails: "full",
        encoding: "jsonParsed",
        sortOrder: "asc",
        limit: EARLY_TRANSACTIONS,
        maxSupportedTransactionVersion: 1,
        filters: { status: "succeeded" },
      },
    ]
  );

  const transactions = result.data ?? [];
  return {
    launchTime: transactions[0]?.blockTime ?? null,
    transactionsRead: transactions.length,
    reachedEnd: !result.paginationToken,
    buys: findEarlyBuys(transactions, mint),
  };
};
