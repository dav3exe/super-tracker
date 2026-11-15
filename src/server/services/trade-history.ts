import { cacheLife } from "next/cache";
import { getSolPricer } from "@/server/services/sol-price";
import {
  SOL_PAYMENT_THRESHOLD,
  STABLE_PAYMENT_THRESHOLD,
  getWalletDeltas,
  getWalletHistoryPage,
  type WalletDeltas,
} from "@/server/services/wallet-history";
import type { TradeEvent, TradeHistoryPage, TradeKind } from "@/types/trades";

/** Requests per call. Each page is up to 100 transactions that moved this token. */
const MAX_PAGES = 5;

export const toTradeEvent = (
  deltas: WalletDeltas,
  mint: string,
  priceSol: (timestamp: number) => number
): TradeEvent | null => {
  const tokenDelta = deltas.tokens.get(mint) ?? 0;
  if (tokenDelta === 0) return null;

  const others = [...deltas.tokens].filter(([m]) => m !== mint).map(([, d]) => d);
  const received = tokenDelta > 0;

  // Money moving the opposite way to the token is what makes it a trade.
  const solMoved = received ? -deltas.sol : deltas.sol;
  const stableMoved = received ? -deltas.stableUsd : deltas.stableUsd;
  const solAmount = solMoved > SOL_PAYMENT_THRESHOLD ? solMoved : 0;
  const stableAmount = stableMoved > STABLE_PAYMENT_THRESHOLD ? stableMoved : 0;
  const swappedForOtherToken = others.some((d) => (received ? d < 0 : d > 0));

  let kind: TradeKind;
  if (solAmount > 0 || stableAmount > 0) kind = received ? "buy" : "sell";
  else if (swappedForOtherToken) kind = received ? "swap_in" : "swap_out";
  else kind = received ? "transfer_in" : "transfer_out";

  return {
    signature: deltas.signature,
    timestamp: deltas.timestamp,
    kind,
    tokenAmount: Math.abs(tokenDelta),
    solAmount,
    usdValue: solAmount * priceSol(deltas.timestamp) + stableAmount,
  };
};

/**
 * Every time the wallet's balance of this token changed, newest first. The
 * provider filters by mint, so a wallet with thousands of unrelated swaps
 * still costs one small request.
 */
export const getTradeHistoryPage = async (
  wallet: string,
  mint: string,
  cursor?: string
): Promise<TradeHistoryPage> => {
  "use cache";
  cacheLife({ stale: 120, revalidate: 120, expire: 900 });

  const priceSol = await getSolPricer();
  const events: TradeEvent[] = [];
  let next: string | null | undefined = cursor;

  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await getWalletHistoryPage(wallet, { mint }, next ?? undefined);
    for (const tx of result.transactions) {
      const deltas = getWalletDeltas(tx, wallet);
      const event = deltas && toTradeEvent(deltas, mint, priceSol);
      if (event) events.push(event);
    }
    next = result.nextCursor;
    if (!next) break;
  }

  return { events, nextCursor: next ?? null };
};
