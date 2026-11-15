import type { TradeEvent } from "@/types/trades";

export interface TradeSummary {
  // Entry, across every priced buy.
  tokensBought: number;
  usdSpent: number;
  solSpent: number;
  /** Average dollars paid per token; 0 when there is no priced buy. */
  entryPriceUsd: number;
  /** Entry price × total supply; null when supply is unknown. */
  entryMarketCapUsd: number | null;
  firstBuy: TradeEvent | null;

  sells: TradeEvent[];
  tokensSold: number;
  usdReceived: number;
  solReceived: number;

  /** Sell proceeds minus the average cost of the tokens sold. */
  realisedUsd: number;
  realisedPct: number | null;
  /** Value of bought tokens still held, minus their cost. Null without a priced buy. */
  unrealisedUsd: number | null;
  unrealisedPct: number | null;
  totalUsd: number | null;
  totalPct: number | null;

  /** Tokens that arrived or left with nothing paid or received. */
  tokensTransferredIn: number;
  tokensTransferredOut: number;
  /** Swaps against another token, which prove a market trade but have no price. */
  unpricedBuys: number;
}

type SummaryInput = {
  currentBalance: number;
  currentPrice: number;
  totalSupply: number | null;
};

const sum = (events: TradeEvent[], pick: (e: TradeEvent) => number) =>
  events.reduce((total, e) => total + pick(e), 0);

/** Entry, exits and PnL for one holder of one token, from their trade events. */
export const summarizeTrades = (
  events: TradeEvent[],
  { currentBalance, currentPrice, totalSupply }: SummaryInput
): TradeSummary => {
  const ofKind = (kind: TradeEvent["kind"]) => events.filter((e) => e.kind === kind);
  const buys = ofKind("buy");
  const sells = ofKind("sell");

  const tokensBought = sum(buys, (e) => e.tokenAmount);
  const usdSpent = sum(buys, (e) => e.usdValue);
  const tokensSold = sum(sells, (e) => e.tokenAmount);
  const usdReceived = sum(sells, (e) => e.usdValue);

  const entryPriceUsd = tokensBought > 0 ? usdSpent / tokensBought : 0;
  const firstBuy = buys.reduce<TradeEvent | null>(
    (first, e) => (!first || e.timestamp < first.timestamp ? e : first),
    null
  );

  // Average cost: the share of the buys that was sold carries that share of the cost.
  const fractionSold = tokensBought > 0 ? Math.min(tokensSold / tokensBought, 1) : 0;
  const costOfSold = usdSpent * fractionSold;
  const hasBuys = tokensBought > 0;
  const realisedUsd = hasBuys ? usdReceived - costOfSold : 0;

  // Tokens can leave by transfer too, so only what is both bought-and-unsold
  // and still in the wallet counts as an open position.
  const unsold = Math.max(tokensBought - tokensSold, 0);
  const stillHeld = Math.min(unsold, currentBalance);
  const costOfHeld = unsold > 0 ? (usdSpent - costOfSold) * (stillHeld / unsold) : 0;
  const unrealisedUsd = hasBuys ? stillHeld * currentPrice - costOfHeld : null;
  const totalUsd = unrealisedUsd === null ? null : realisedUsd + unrealisedUsd;

  const pct = (value: number | null, base: number) =>
    value !== null && base > 0 ? (value / base) * 100 : null;

  return {
    tokensBought,
    usdSpent,
    solSpent: sum(buys, (e) => e.solAmount),
    entryPriceUsd,
    entryMarketCapUsd:
      hasBuys && totalSupply && totalSupply > 0 ? entryPriceUsd * totalSupply : null,
    firstBuy,
    sells,
    tokensSold,
    usdReceived,
    solReceived: sum(sells, (e) => e.solAmount),
    realisedUsd,
    realisedPct: pct(hasBuys ? realisedUsd : null, costOfSold),
    unrealisedUsd,
    unrealisedPct: pct(unrealisedUsd, costOfHeld),
    totalUsd,
    totalPct: pct(totalUsd, usdSpent),
    tokensTransferredIn: sum(ofKind("transfer_in"), (e) => e.tokenAmount),
    tokensTransferredOut: sum(ofKind("transfer_out"), (e) => e.tokenAmount),
    unpricedBuys: ofKind("swap_in").length,
  };
};
