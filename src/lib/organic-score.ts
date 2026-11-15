import type { StatsWindow, TokenOverview, WindowStats } from "@/types/token";

/**
 * Organic market score: how much the recent trading looks like many people
 * trading both ways, rather than a few wallets or a single burst.
 *
 * Four signals, 25 points each, read from one time window chosen by the
 * token's age. A signal that can't be measured is left out and the rest are
 * scaled up, so a missing figure never counts as a bad one.
 *
 * The bands are judgement calls. They have not been fitted to a labelled set
 * of organic and manipulated tokens, so treat the score as a prompt to look
 * closer, not as a verdict.
 */

const WINDOW_HOURS: Record<StatsWindow, number> = { "5m": 5 / 60, "1h": 1, "6h": 6, "24h": 24 };
const WINDOW_ORDER: StatsWindow[] = ["5m", "1h", "6h", "24h"];

// Below this much activity the ratios are noise, and a dead token would
// otherwise score well for being "balanced".
const MIN_TRADES = 20;
const MIN_TRADERS = 5;
const MIN_VOLUME_USD = 100;

export type OrganicLabel = "Highly Organic" | "Moderately Organic" | "Likely Inorganic";

export interface OrganicSignal {
  key: "breadth" | "balance" | "steadiness" | "turnover";
  label: string;
  /** Null when the signal couldn't be measured. */
  points: number | null;
  maxPoints: number;
  /** The reading, in plain words. */
  value: string;
  /** The figures behind it. */
  hint: string;
}

export type OrganicResult =
  | {
      status: "scored";
      score: number;
      label: OrganicLabel;
      window: StatsWindow;
      ageHours: number | null;
      signals: OrganicSignal[];
    }
  | { status: "insufficient"; window: StatsWindow; ageHours: number | null; reason: string };

const volumeOf = (stats: WindowStats) => stats.buyVolume + stats.sellVolume;

/** The longest window the token has fully lived through, so its figures are real. */
export const pickWindow = (ageHours: number | null, token: TokenOverview): StatsWindow | null => {
  // Without an age, an hour is long enough to mean something and short
  // enough that any trading token has lived through it.
  const ideal: StatsWindow =
    ageHours === null ? "1h" : ageHours >= 24 ? "24h" : ageHours >= 6 ? "6h" : ageHours >= 1 ? "1h" : "5m";

  for (let i = WINDOW_ORDER.indexOf(ideal); i >= 0; i--) {
    if (token.stats[WINDOW_ORDER[i]]) return WINDOW_ORDER[i];
  }
  return null;
};

const usd = (value: number) =>
  `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

const scoreBreadth = (stats: WindowStats, window: StatsWindow): OrganicSignal => {
  const trades = stats.buys + stats.sells;
  const perWallet = trades / stats.traders;
  const points = perWallet <= 2.5 ? 25 : perWallet <= 4 ? 18 : perWallet <= 7 ? 10 : perWallet <= 12 ? 4 : 0;

  return {
    key: "breadth",
    label: "Wallet breadth",
    points,
    maxPoints: 25,
    value:
      perWallet <= 2.5 ? "Many wallets, a few trades each"
      : perWallet <= 7 ? "Some wallets trade repeatedly"
      : "A few wallets make most of the trades",
    hint: `${trades.toLocaleString("en-US")} trades by ${stats.traders.toLocaleString("en-US")} wallets (${perWallet.toFixed(1)} each) in ${window}`,
  };
};

const scoreBalance = (stats: WindowStats): OrganicSignal => {
  const volume = volumeOf(stats);
  const balance = (stats.buyVolume - stats.sellVolume) / volume;
  const lean = Math.abs(balance);
  const points = lean < 0.3 ? 25 : lean < 0.5 ? 16 : lean < 0.7 ? 8 : lean < 0.85 ? 3 : 0;
  const side = balance > 0 ? "buys" : "sells";

  return {
    key: "balance",
    label: "Buy and sell balance",
    points,
    maxPoints: 25,
    value:
      lean < 0.3 ? "Roughly balanced"
      : lean < 0.5 ? `Leaning towards ${side}`
      : lean < 0.85 ? `Heavy on ${side}`
      : `Almost all ${side}`,
    hint: `${((stats.buyVolume / volume) * 100).toFixed(0)}% buys and ${((stats.sellVolume / volume) * 100).toFixed(0)}% sells by volume`,
  };
};

/** Is volume arriving at about the pace of the longer window, or in a burst? */
const scoreSteadiness = (
  token: TokenOverview,
  window: StatsWindow,
  ageHours: number | null
): OrganicSignal => {
  const base = { key: "steadiness" as const, label: "Steady volume", maxPoints: 25 };
  const index = WINDOW_ORDER.indexOf(window);
  // Compare with the next window up; the 24h window looks down at 6h instead.
  const other = window === "24h" ? "6h" : WINDOW_ORDER[index + 1];
  const current = token.stats[window];
  const reference = token.stats[other];

  if (!current || !reference || volumeOf(reference) <= 0) {
    return { ...base, points: null, value: "Not enough history to compare", hint: "Left out of the score" };
  }

  const [short, long] = window === "24h" ? [other, window] : [window, other];
  // A token younger than the long window only traded for its own lifetime.
  const longHours = Math.min(WINDOW_HOURS[long], ageHours ?? WINDOW_HOURS[long]);
  const shortRate = volumeOf(token.stats[short] ?? current) / WINDOW_HOURS[short];
  const longRate = volumeOf(token.stats[long] ?? reference) / Math.max(longHours, WINDOW_HOURS[short]);
  const ratio = shortRate / longRate;

  const points =
    ratio >= 0.5 && ratio <= 2.5 ? 25
    : ratio >= 0.25 && ratio <= 4 ? 16
    : ratio >= 0.1 && ratio <= 8 ? 8
    : 0;

  return {
    ...base,
    points,
    value:
      ratio > 4 ? "A sudden burst of volume"
      : ratio > 2.5 ? "Volume is picking up fast"
      : ratio < 0.25 ? "Volume has dried up"
      : ratio < 0.5 ? "Volume is fading"
      : "Arriving at a steady pace",
    hint: `The last ${short} ran at ${ratio < 0.1 ? "under 0.1" : ratio.toFixed(1)}× the pace of the last ${long}`,
  };
};

/** Volume far beyond what the pool could carry suggests the same money going round. */
const scoreTurnover = (token: TokenOverview, stats: WindowStats, window: StatsWindow): OrganicSignal => {
  const base = { key: "turnover" as const, label: "Volume against liquidity", maxPoints: 25 };
  if (!token.liquidity || token.liquidity <= 0) {
    return { ...base, points: null, value: "Liquidity unknown", hint: "Left out of the score" };
  }

  const hourlyTurnover = volumeOf(stats) / WINDOW_HOURS[window] / token.liquidity;
  const points =
    hourlyTurnover >= 0.02 && hourlyTurnover <= 1 ? 25
    : hourlyTurnover >= 0.005 && hourlyTurnover <= 2.5 ? 14
    : hourlyTurnover <= 5 ? 5
    : 0;

  return {
    ...base,
    points,
    value:
      hourlyTurnover > 2.5 ? "Far more volume than the pool supports"
      : hourlyTurnover > 1 ? "Very high for this much liquidity"
      : hourlyTurnover < 0.005 ? "Barely trading"
      : "In a normal range",
    hint: `${usd(volumeOf(stats))} in ${window} against ${usd(token.liquidity)} of liquidity (${(hourlyTurnover * 100).toFixed(1)}% an hour)`,
  };
};

export const scoreOrganicMarket = (token: TokenOverview, nowSeconds: number): OrganicResult => {
  const ageHours = token.createdAt ? Math.max((nowSeconds - token.createdAt) / 3600, 0) : null;
  const window = pickWindow(ageHours, token);
  const stats = window ? token.stats[window] : null;

  if (!window || !stats) {
    return { status: "insufficient", window: "5m", ageHours, reason: "No trading figures are available yet." };
  }

  const trades = stats.buys + stats.sells;
  if (trades < MIN_TRADES || stats.traders < MIN_TRADERS || volumeOf(stats) < MIN_VOLUME_USD) {
    return {
      status: "insufficient",
      window,
      ageHours,
      reason: `Only ${trades} trade${trades === 1 ? "" : "s"} by ${stats.traders} wallet${stats.traders === 1 ? "" : "s"} (${usd(volumeOf(stats))}) in the last ${window}. That is too little to judge.`,
    };
  }

  const signals = [
    scoreBreadth(stats, window),
    scoreBalance(stats),
    scoreSteadiness(token, window, ageHours),
    scoreTurnover(token, stats, window),
  ];

  const measured = signals.filter((s) => s.points !== null);
  const earned = measured.reduce((sum, s) => sum + (s.points ?? 0), 0);
  const possible = measured.reduce((sum, s) => sum + s.maxPoints, 0);
  const score = Math.round((earned / possible) * 100);

  return {
    status: "scored",
    score,
    label: score >= 70 ? "Highly Organic" : score >= 45 ? "Moderately Organic" : "Likely Inorganic",
    window,
    ageHours,
    signals,
  };
};
