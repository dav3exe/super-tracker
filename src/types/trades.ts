/**
 * How a holder's balance of the token changed in one transaction.
 * - buy / sell: swapped against SOL (native or wrapped) or a dollar stablecoin
 * - swap_in / swap_out: swapped against some other token, so there is no price
 * - transfer_in / transfer_out: moved with nothing paid or received
 */
export type TradeKind = "buy" | "sell" | "swap_in" | "swap_out" | "transfer_in" | "transfer_out";

export interface TradeEvent {
  signature: string;
  /** Unix seconds. */
  timestamp: number;
  kind: TradeKind;
  /** Tokens moved, always positive. */
  tokenAmount: number;
  /** SOL paid (buy) or received (sell), always positive. Zero when a stablecoin was used. */
  solAmount: number;
  /** Dollar value paid or received, priced at the SOL price on the day of the trade. */
  usdValue: number;
}

export interface TradeHistoryPage {
  /** Newest first. */
  events: TradeEvent[];
  /** Pass back to read older history; null when this page reached the start. */
  nextCursor: string | null;
}
