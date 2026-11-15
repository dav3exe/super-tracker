import { cacheLife } from "next/cache";
import { heliusRpc } from "@/server/helius";
import type { EarlyBuy, LaunchHistory } from "@/types/launch";

/** One page: the token's first 100 transactions, for 10 Helius credits. */
const EARLY_TRANSACTIONS = 100;

type TokenBalance = {
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
};

export type EarlyTransaction = {
  slot: number;
  blockTime: number | null;
  transaction: {
    signatures: string[];
    message: { accountKeys: { pubkey: string; signer?: boolean }[] };
  };
  meta: { preTokenBalances?: TokenBalance[]; postTokenBalances?: TokenBalance[] } | null;
};

/**
 * Who ended a transaction with more of the token than they started with,
 * counting only wallets that signed it. A buyer signs their own purchase;
 * the pool or bonding curve that hands the tokens over does not, and neither
 * does someone who is simply sent tokens.
 */
export const findEarlyBuys = (transactions: EarlyTransaction[], mint: string): EarlyBuy[] => {
  const launchSlot = transactions[0]?.slot;
  if (launchSlot === undefined) return [];

  const buys: EarlyBuy[] = [];
  for (const tx of transactions) {
    if (!tx.meta) continue;

    const signers = new Set(
      tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey)
    );
    const deltas = new Map<string, number>();
    const add = (balances: TokenBalance[] | undefined, sign: 1 | -1) => {
      for (const b of balances ?? []) {
        if (b.mint !== mint || !b.owner) continue;
        const amount = Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;
        deltas.set(b.owner, (deltas.get(b.owner) ?? 0) + sign * amount);
      }
    };
    add(tx.meta.postTokenBalances, 1);
    add(tx.meta.preTokenBalances, -1);

    for (const [wallet, tokens] of deltas) {
      if (tokens > 0 && signers.has(wallet)) {
        buys.push({
          wallet,
          signature: tx.transaction.signatures[0],
          blocksAfterLaunch: tx.slot - launchSlot,
          tokens,
        });
      }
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
