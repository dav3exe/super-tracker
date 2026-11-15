import { heliusRpc } from "@/server/helius";
import { WSOL_MINT } from "@/server/services/sol-price";

const USD_STABLECOINS = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

type TokenBalance = {
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
};

type RawTransaction = {
  blockTime: number | null;
  transaction: {
    signatures: string[];
    message: { accountKeys: { pubkey: string }[] };
  };
  meta: {
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
};

type HistoryResult = { data: RawTransaction[]; paginationToken: string | null };

type HistoryFilters = {
  /** Only transactions that moved this mint in or out of the wallet. */
  mint?: string;
  /** Only transactions at or after this unix time. */
  since?: number;
};

export const HISTORY_PAGE_SIZE = 100;

/**
 * One page (newest first) of a wallet's successful transactions, including
 * those that only touched its token accounts. Helius charges 10 credits per
 * 100 transactions returned.
 */
export const getWalletHistoryPage = async (
  wallet: string,
  filters: HistoryFilters,
  cursor?: string
): Promise<{ transactions: RawTransaction[]; nextCursor: string | null }> => {
  const result = await heliusRpc<HistoryResult>("getTransactionsForAddress", [
    wallet,
    {
      transactionDetails: "full",
      encoding: "jsonParsed",
      sortOrder: "desc",
      limit: HISTORY_PAGE_SIZE,
      // Without this the API rejects any wallet that has a newer-format transaction.
      maxSupportedTransactionVersion: 1,
      ...(cursor ? { paginationToken: cursor } : {}),
      filters: {
        status: "succeeded",
        tokenAccounts: "balanceChanged",
        ...(filters.mint ? { tokenTransfer: { mint: filters.mint } } : {}),
        ...(filters.since ? { blockTime: { gte: filters.since } } : {}),
      },
    },
  ]);

  return { transactions: result.data ?? [], nextCursor: result.paginationToken ?? null };
};

export type WalletDeltas = {
  signature: string;
  timestamp: number;
  /** Net SOL in or out, counting wrapped SOL as SOL. Includes network fees. */
  sol: number;
  /** Net dollar stablecoins in or out. */
  stableUsd: number;
  /** Net change per other token mint. */
  tokens: Map<string, number>;
};

const toUiAmount = (balance: TokenBalance) =>
  Number(balance.uiTokenAmount.amount) / 10 ** balance.uiTokenAmount.decimals;

/**
 * What one transaction did to the wallet, read from the before and after
 * balances the chain recorded. That is exact for any swap route, unlike
 * guessing from the list of transfers inside the transaction.
 */
export const getWalletDeltas = (tx: RawTransaction, wallet: string): WalletDeltas | null => {
  if (!tx.meta || !tx.blockTime) return null;

  const index = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey === wallet);
  const nativeSol =
    index >= 0 ? (tx.meta.postBalances[index] - tx.meta.preBalances[index]) / 1e9 : 0;

  const byMint = new Map<string, number>();
  const add = (balances: TokenBalance[] | undefined, sign: 1 | -1) => {
    for (const balance of balances ?? []) {
      if (balance.owner !== wallet) continue;
      byMint.set(balance.mint, (byMint.get(balance.mint) ?? 0) + sign * toUiAmount(balance));
    }
  };
  add(tx.meta.postTokenBalances, 1);
  add(tx.meta.preTokenBalances, -1);

  let sol = nativeSol;
  let stableUsd = 0;
  const tokens = new Map<string, number>();
  for (const [mint, delta] of byMint) {
    if (mint === WSOL_MINT) sol += delta;
    else if (USD_STABLECOINS.has(mint)) stableUsd += delta;
    else if (Math.abs(delta) > 0) tokens.set(mint, delta);
  }

  return { signature: tx.transaction.signatures[0], timestamp: tx.blockTime, sol, stableUsd, tokens };
};

// A receipt costs a network fee and sometimes rent for a new token account
// (about 0.002 SOL). SOL movements below this aren't a payment for tokens.
export const SOL_PAYMENT_THRESHOLD = 0.003;
export const STABLE_PAYMENT_THRESHOLD = 0.01;
