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

export type RawTransaction = {
  blockTime: number | null;
  transaction: {
    signatures: string[];
    /** The first key is the fee payer. */
    message: { accountKeys: { pubkey: string }[] };
  };
  meta: {
    /** Lamports the fee payer was charged, priority fee included. */
    fee?: number;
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
  /**
   * Net SOL in or out, counting wrapped SOL as SOL. The network fee and the
   * rent for accounts the wallet opened are left out: they are the cost of
   * sending a transaction, not a payment to anyone.
   */
  sol: number;
  /** Net dollar stablecoins in or out. */
  stableUsd: number;
  /** Net change per other token mint. */
  tokens: Map<string, number>;
};

const toUiAmount = (balance: TokenBalance) =>
  Number(balance.uiTokenAmount.amount) / 10 ** balance.uiTokenAmount.decimals;

// Rent for a token account is about 0.002 SOL, a mint 0.0015 and token
// metadata 0.015. A larger first deposit into a new account is a payment
// (for example the first buy from a new pool), so it is not treated as rent.
const RENT_DEPOSIT_MAX_LAMPORTS = 20_000_000;

/**
 * What the fee payer spent on sending the transaction itself: the network
 * fee, plus rent for accounts that didn't exist before it. Only the fee payer
 * bears these, so every other wallet gets 0.
 */
const overheadLamports = (meta: NonNullable<RawTransaction["meta"]>, walletIndex: number) => {
  if (walletIndex !== 0) return 0;

  let rent = 0;
  meta.postBalances.forEach((post, i) => {
    if (i !== walletIndex && meta.preBalances[i] === 0 && post > 0 && post <= RENT_DEPOSIT_MAX_LAMPORTS) {
      rent += post;
    }
  });
  return (meta.fee ?? 0) + rent;
};

/**
 * What one transaction did to the wallet, read from the before and after
 * balances the chain recorded. That is exact for any swap route, unlike
 * guessing from the list of transfers inside the transaction.
 */
export const getWalletDeltas = (tx: RawTransaction, wallet: string): WalletDeltas | null => {
  if (!tx.meta || !tx.blockTime) return null;

  const index = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey === wallet);
  const nativeLamports =
    index >= 0 ? tx.meta.postBalances[index] - tx.meta.preBalances[index] : 0;
  let adjustedLamports = nativeLamports + overheadLamports(tx.meta, index);
  // If someone else funded the new accounts, adding rent back would turn a
  // small loss into a gain the wallet never had.
  if (nativeLamports <= 0 && adjustedLamports > 0) adjustedLamports = 0;
  const nativeSol = adjustedLamports / 1e9;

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

// Fees and rent are already left out for the fee payer. This floor covers
// what remains: a wallet that isn't the fee payer, and tips sent to
// block builders. SOL movements below it aren't a payment for tokens.
export const SOL_PAYMENT_THRESHOLD = 0.003;
export const STABLE_PAYMENT_THRESHOLD = 0.01;
