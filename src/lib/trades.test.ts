import { describe, expect, it } from "vitest";
import { summarizeTrades } from "@/lib/trades";
import type { TradeEvent, TradeKind } from "@/types/trades";

let counter = 0;
const event = (kind: TradeKind, tokenAmount: number, usdValue = 0, timestamp = 1000): TradeEvent => ({
  signature: `sig-${counter++}`,
  timestamp,
  kind,
  tokenAmount,
  solAmount: usdValue / 100,
  usdValue,
});

const holding = (currentBalance: number, currentPrice: number, totalSupply: number | null = null) => ({
  currentBalance,
  currentPrice,
  totalSupply,
});

describe("summarizeTrades", () => {
  it("returns zeros and no PnL when there are no events", () => {
    const summary = summarizeTrades([], holding(0, 1));
    expect(summary.tokensBought).toBe(0);
    expect(summary.entryPriceUsd).toBe(0);
    expect(summary.unrealisedUsd).toBeNull();
    expect(summary.totalUsd).toBeNull();
    expect(summary.firstBuy).toBeNull();
  });

  it("averages the entry across buys and finds the first one", () => {
    const summary = summarizeTrades(
      [event("buy", 100, 10, 2000), event("buy", 300, 90, 1000)],
      holding(400, 0.5, 1_000_000)
    );
    expect(summary.tokensBought).toBe(400);
    expect(summary.usdSpent).toBe(100);
    expect(summary.entryPriceUsd).toBe(0.25);
    expect(summary.entryMarketCapUsd).toBe(250_000);
    expect(summary.firstBuy?.timestamp).toBe(1000);
    // Holding 400 at $0.50 that cost $100.
    expect(summary.unrealisedUsd).toBe(100);
    expect(summary.unrealisedPct).toBe(100);
  });

  it("splits cost between sold and held tokens", () => {
    const summary = summarizeTrades(
      [event("buy", 1000, 100), event("sell", 250, 60)],
      holding(750, 0.2)
    );
    // A quarter sold: $25 of cost against $60 received.
    expect(summary.realisedUsd).toBe(35);
    expect(summary.realisedPct).toBe(140);
    // 750 held at $0.20 = $150 against $75 of cost.
    expect(summary.unrealisedUsd).toBe(75);
    expect(summary.totalUsd).toBe(110);
    expect(summary.totalPct).toBeCloseTo(110);
  });

  it("does not count transferred-in tokens as bought", () => {
    const summary = summarizeTrades(
      [event("transfer_in", 5000), event("buy", 1000, 100)],
      holding(6000, 0.1)
    );
    expect(summary.tokensBought).toBe(1000);
    expect(summary.tokensTransferredIn).toBe(5000);
    // Only the 1,000 bought tokens are an open position: $100 value, $100 cost.
    expect(summary.unrealisedUsd).toBe(0);
  });

  it("values no more than the wallet still holds after tokens were sent out", () => {
    const summary = summarizeTrades(
      [event("buy", 1000, 100), event("transfer_out", 800)],
      holding(200, 0.5)
    );
    // 200 left at $0.50 = $100, carrying a fifth of the $100 cost.
    expect(summary.tokensTransferredOut).toBe(800);
    expect(summary.unrealisedUsd).toBe(80);
  });

  it("reports a wallet that only received transfers as having no entry", () => {
    const summary = summarizeTrades([event("transfer_in", 5000)], holding(5000, 1));
    expect(summary.tokensBought).toBe(0);
    expect(summary.unpricedBuys).toBe(0);
    expect(summary.tokensTransferredIn).toBe(5000);
    expect(summary.totalUsd).toBeNull();
  });

  it("counts swaps from other tokens as unpriced buys", () => {
    const summary = summarizeTrades([event("swap_in", 500)], holding(500, 1));
    expect(summary.unpricedBuys).toBe(1);
    expect(summary.tokensBought).toBe(0);
  });

  it("counts only the bought share of a sale as profit when more was sold than bought", () => {
    // 600 sold, but only 100 were bought; the other 500 arrived by transfer.
    const summary = summarizeTrades(
      [event("transfer_in", 1000), event("buy", 100, 10), event("sell", 600, 90)],
      holding(500, 1)
    );
    // A sixth of the $90 belongs to the bought tokens: $15 against their $10 cost.
    expect(summary.realisedUsd).toBeCloseTo(5);
    expect(summary.realisedPct).toBeCloseTo(50);
    expect(summary.unmatchedSellUsd).toBeCloseTo(75);
    expect(summary.unrealisedUsd).toBe(0);
  });

  it("reports every sale as unmatched when nothing was bought", () => {
    const summary = summarizeTrades(
      [event("transfer_in", 1000), event("sell", 400, 200)],
      holding(600, 1)
    );
    expect(summary.realisedUsd).toBe(0);
    expect(summary.unmatchedSellUsd).toBe(200);
  });

  it("has no unmatched sales when everything sold was bought", () => {
    const summary = summarizeTrades(
      [event("buy", 1000, 100), event("sell", 250, 60)],
      holding(750, 0.2)
    );
    expect(summary.unmatchedSellUsd).toBe(0);
  });
});
