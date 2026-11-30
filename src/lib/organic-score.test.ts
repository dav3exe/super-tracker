import { describe, expect, it } from "vitest";
import { pickWindow, scoreOrganicMarket } from "@/lib/organic-score";
import type { TokenOverview, WindowStats } from "@/types/token";

const NOW = 1_800_000_000;
const HOUR = 3600;

const stats = (overrides: Partial<WindowStats> = {}): WindowStats => ({
  priceChange: 0,
  buyVolume: 5_000,
  sellVolume: 5_000,
  buys: 100,
  sells: 100,
  traders: 120,
  ...overrides,
});

const token = (overrides: Partial<TokenOverview> = {}): TokenOverview => ({
  address: "Mint111111111111111111111111111111111111111",
  symbol: "TEST",
  name: "Test",
  logoURI: null,
  decimals: 6,
  price: 0.001,
  marketCap: 1_000_000,
  fdv: 1_000_000,
  liquidity: 100_000,
  totalSupply: 1_000_000_000,
  circulatingSupply: 1_000_000_000,
  holderCount: 1_000,
  createdAt: NOW - 48 * HOUR,
  dev: null,
  isVerified: false,
  audit: {
    mintAuthorityDisabled: true,
    freezeAuthorityDisabled: true,
    topHoldersPercentage: 10,
    devBalancePercentage: 0,
    devMints: 1,
  },
  jupiterOrganicScore: null,
  jupiterOrganicLabel: null,
  // Each longer window carries proportionally more volume: a steady market.
  stats: {
    "5m": stats({ buyVolume: 400, sellVolume: 400, buys: 10, sells: 10, traders: 14 }),
    "1h": stats({ buyVolume: 5_000, sellVolume: 5_000 }),
    "6h": stats({ buyVolume: 30_000, sellVolume: 30_000, buys: 600, sells: 600, traders: 700 }),
    "24h": stats({ buyVolume: 120_000, sellVolume: 120_000, buys: 2_400, sells: 2_400, traders: 2_600 }),
  },
  socials: { website: null, twitter: null, telegram: null },
  ...overrides,
});

describe("pickWindow", () => {
  it("uses the longest window the token has lived through", () => {
    expect(pickWindow(0.5, token())).toBe("5m");
    expect(pickWindow(3, token())).toBe("1h");
    expect(pickWindow(10, token())).toBe("6h");
    expect(pickWindow(100, token())).toBe("24h");
  });

  it("uses one hour when the age is unknown", () => {
    expect(pickWindow(null, token())).toBe("1h");
  });

  it("steps down when the ideal window has no figures", () => {
    const t = token();
    expect(pickWindow(100, { ...t, stats: { ...t.stats, "24h": null, "6h": null } })).toBe("1h");
  });
});

describe("scoreOrganicMarket", () => {
  it("scores a broad, balanced, steady market as highly organic", () => {
    const result = scoreOrganicMarket(token(), NOW);
    expect(result.status).toBe("scored");
    if (result.status !== "scored") return;
    expect(result.window).toBe("24h");
    expect(result.score).toBeGreaterThanOrEqual(70);
    expect(result.label).toBe("Highly Organic");
  });

  it("refuses to score a token that is barely trading", () => {
    const t = token();
    const dead = stats({ buyVolume: 6, sellVolume: 6, buys: 1, sells: 1, traders: 2 });
    const result = scoreOrganicMarket({ ...t, stats: { ...t.stats, "24h": dead } }, NOW);
    expect(result.status).toBe("insufficient");
  });

  it("scores a few wallets churning far more than the pool holds as inorganic", () => {
    const t = token();
    const washed = stats({
      buyVolume: 9_000_000,
      sellVolume: 9_500_000,
      buys: 4_000,
      sells: 4_000,
      traders: 12,
    });
    const result = scoreOrganicMarket({ ...t, liquidity: 20_000, stats: { ...t.stats, "24h": washed } }, NOW);
    expect(result.status).toBe("scored");
    if (result.status !== "scored") return;
    expect(result.label).toBe("Likely Inorganic");
    expect(result.signals.find((s) => s.key === "breadth")?.points).toBe(0);
    expect(result.signals.find((s) => s.key === "turnover")?.points).toBe(0);
  });

  it("marks down one-sided trading", () => {
    const t = token();
    const allBuys = stats({ buyVolume: 230_000, sellVolume: 10_000, buys: 4_000, sells: 200, traders: 2_600 });
    const result = scoreOrganicMarket({ ...t, stats: { ...t.stats, "24h": allBuys } }, NOW);
    if (result.status !== "scored") throw new Error("expected a score");
    expect(result.signals.find((s) => s.key === "balance")?.points).toBe(0);
  });

  it("leaves an unmeasurable signal out instead of counting it as zero", () => {
    const withLiquidity = scoreOrganicMarket(token(), NOW);
    const without = scoreOrganicMarket(token({ liquidity: null }), NOW);
    if (withLiquidity.status !== "scored" || without.status !== "scored") {
      throw new Error("expected scores");
    }
    expect(without.signals.find((s) => s.key === "turnover")?.points).toBeNull();
    // The other three signals are perfect, so the score stays at the top.
    expect(without.score).toBe(100);
    expect(withLiquidity.score).toBe(100);
  });

  it("flags a burst of volume in the latest window", () => {
    const t = token({ createdAt: NOW - 3 * HOUR });
    const burst = stats({ buyVolume: 60_000, sellVolume: 60_000, buys: 900, sells: 900, traders: 1_000 });
    // The last hour holds nearly all of the last six hours' volume.
    const sixHours = stats({ buyVolume: 62_000, sellVolume: 62_000, buys: 950, sells: 950, traders: 1_050 });
    const result = scoreOrganicMarket({ ...t, stats: { ...t.stats, "1h": burst, "6h": sixHours } }, NOW);
    if (result.status !== "scored") throw new Error("expected a score");
    expect(result.window).toBe("1h");
    const steadiness = result.signals.find((s) => s.key === "steadiness");
    expect(steadiness?.points).toBeLessThan(25);
  });
});
