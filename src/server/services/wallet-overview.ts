import { cacheLife } from "next/cache";
import { heliusRpc } from "@/server/helius";
import { fetchJson } from "@/server/http";
import { getSolPrice, getSolPricer } from "@/server/services/sol-price";
import {
  SOL_PAYMENT_THRESHOLD,
  STABLE_PAYMENT_THRESHOLD,
  getWalletDeltas,
  getWalletHistoryPage,
} from "@/server/services/wallet-history";
import type { PnlWindow, TokenHolding, WalletOverview, WalletPortfolio } from "@/types/wallet";

const DAY = 24 * 60 * 60;

const PNL_WINDOWS = [
  { label: "1 Month", seconds: 30 * DAY },
  { label: "3 Months", seconds: 90 * DAY },
  { label: "6 Months", seconds: 180 * DAY },
  { label: "1 Year", seconds: 365 * DAY },
] as const;

/** Requests per wallet; 10 pages is the latest 1,000 transactions (100 credits). */
const PNL_SCAN_PAGES = 10;

// ─── Portfolio ───────────────────────────────────────────────────────────────

type DasAsset = {
  id: string;
  interface: string;
  content?: { metadata?: { name?: string; symbol?: string }; links?: { image?: string } };
  token_info?: {
    symbol?: string;
    decimals?: number;
    balance?: number;
    price_info?: { total_price?: number };
  };
};
type AssetsByOwnerResult = { items?: DasAsset[]; nativeBalance?: { lamports?: number } };

/** Current USD prices for mints Helius has no price for. Unknown mints are left out. */
const getJupiterPrices = async (mints: string[]): Promise<Map<string, number>> => {
  const prices = new Map<string, number>();
  for (let i = 0; i < mints.length; i += 100) {
    try {
      const res = await fetchJson<Record<string, { usdPrice?: number }>>(
        `https://lite-api.jup.ag/price/v3?ids=${mints.slice(i, i + 100).join(",")}`,
        { source: "Jupiter", timeoutMs: 8_000 }
      );
      for (const [mint, info] of Object.entries(res)) {
        if (info?.usdPrice && info.usdPrice > 0) prices.set(mint, info.usdPrice);
      }
    } catch (error) {
      console.warn("Jupiter price lookup failed:", error);
    }
  }
  return prices;
};

type Holdings = { portfolio: WalletPortfolio; all: TokenHolding[] };

const getHoldings = async (wallet: string): Promise<Holdings> => {
  const [solPrice, assets] = await Promise.all([
    getSolPrice(),
    heliusRpc<AssetsByOwnerResult>("getAssetsByOwner", {
      ownerAddress: wallet,
      page: 1,
      limit: 1000,
      displayOptions: { showFungible: true, showNativeBalance: true, showZeroBalance: false },
    }),
  ]);

  const solBalance = (assets.nativeBalance?.lamports ?? 0) / 1e9;
  const solUsdValue = solBalance * solPrice;

  const raw: TokenHolding[] = (assets.items ?? [])
    .filter((a) => a.interface === "FungibleToken" || a.interface === "FungibleAsset")
    .map((a) => {
      const info = a.token_info ?? {};
      return {
        mint: a.id,
        symbol: info.symbol ?? a.content?.metadata?.symbol ?? "?",
        name: a.content?.metadata?.name ?? info.symbol ?? "Unknown",
        uiAmount: info.balance ? info.balance / 10 ** (info.decimals ?? 6) : 0,
        usdValue: info.price_info?.total_price ?? 0,
        logoURI: a.content?.links?.image ?? "",
      };
    });

  const unpriced = raw.filter((t) => t.usdValue === 0 && t.uiAmount > 0).map((t) => t.mint);
  const jupiterPrices = await getJupiterPrices(unpriced);

  const all = raw.map((t) => {
    const price = jupiterPrices.get(t.mint);
    return t.usdValue === 0 && price ? { ...t, usdValue: t.uiAmount * price } : t;
  });
  const priced = all.filter((t) => t.usdValue > 0).sort((a, b) => b.usdValue - a.usdValue);

  return {
    all,
    portfolio: {
      solBalance,
      solUsdValue,
      totalUsdValue: solUsdValue + priced.reduce((sum, t) => sum + t.usdValue, 0),
      tokenCount: raw.length,
      tokens: priced.slice(0, 5),
    },
  };
};

// ─── Trading PnL ─────────────────────────────────────────────────────────────

type MintTrade = { timestamp: number; isBuy: boolean; tokens: number; usd: number };

/** Every priced buy and sell in the last year, grouped by token, from one pass over the history. */
const scanTrades = async (wallet: string, since: number) => {
  const priceSol = await getSolPricer();
  const byMint = new Map<string, MintTrade[]>();
  let cursor: string | undefined;
  let oldestSeen: number | null = null;
  let complete = false;

  for (let page = 0; page < PNL_SCAN_PAGES; page++) {
    const result = await getWalletHistoryPage(wallet, { since }, cursor);

    for (const tx of result.transactions) {
      const deltas = getWalletDeltas(tx, wallet);
      if (!deltas) continue;
      oldestSeen = deltas.timestamp;

      const usdOf = (sol: number, stable: number) =>
        (sol > SOL_PAYMENT_THRESHOLD ? sol * priceSol(deltas.timestamp) : 0) +
        (stable > STABLE_PAYMENT_THRESHOLD ? stable : 0);
      const paidUsd = usdOf(-deltas.sol, -deltas.stableUsd);
      const receivedUsd = usdOf(deltas.sol, deltas.stableUsd);

      const received = [...deltas.tokens].filter(([, d]) => d > 0);
      const sent = [...deltas.tokens].filter(([, d]) => d < 0);

      const record = (legs: [string, number][], usd: number, isBuy: boolean) => {
        for (const [mint, delta] of legs) {
          const trades = byMint.get(mint) ?? [];
          trades.push({
            timestamp: deltas.timestamp,
            isBuy,
            tokens: Math.abs(delta),
            usd: usd / legs.length,
          });
          byMint.set(mint, trades);
        }
      };

      if (paidUsd > 0 && received.length > 0) record(received, paidUsd, true);
      else if (receivedUsd > 0 && sent.length > 0) record(sent, receivedUsd, false);
    }

    if (!result.nextCursor) {
      complete = true;
      break;
    }
    cursor = result.nextCursor;
  }

  return { byMint, complete, oldestSeen };
};

const getPnl = async (wallet: string, holdings: TokenHolding[]) => {
  const now = Math.floor(Date.now() / 1000);
  const windows = PNL_WINDOWS.map((w) => ({
    ...w,
    cutoff: now - w.seconds,
    realisedUsd: 0,
    boughtUsd: 0,
    soldUsd: 0,
    trades: 0,
  }));
  const since = Math.min(...windows.map((w) => w.cutoff));

  const { byMint, complete, oldestSeen } = await scanTrades(wallet, since);
  const held = new Map(holdings.map((h) => [h.mint, h]));

  let unrealisedUsd = 0;
  let unmatchedSellUsd = 0;

  for (const [mint, trades] of byMint) {
    // Average cost: each sell is matched against the running cost of earlier buys.
    let tokensHeld = 0;
    let costBasis = 0;

    for (const trade of trades.sort((a, b) => a.timestamp - b.timestamp)) {
      let realised = 0;

      if (trade.isBuy) {
        tokensHeld += trade.tokens;
        costBasis += trade.usd;
      } else {
        // Tokens sold beyond what the scan saw bought have no known cost, so
        // that share of the proceeds is reported separately, not as profit.
        const matched = Math.min(trade.tokens, tokensHeld);
        const matchedShare = trade.tokens > 0 ? matched / trade.tokens : 0;
        const cost = tokensHeld > 0 ? (costBasis / tokensHeld) * matched : 0;
        realised = trade.usd * matchedShare - cost;
        unmatchedSellUsd += trade.usd * (1 - matchedShare);
        tokensHeld -= matched;
        costBasis -= cost;
      }

      for (const w of windows) {
        if (trade.timestamp < w.cutoff) continue;
        w.trades += 1;
        if (trade.isBuy) w.boughtUsd += trade.usd;
        else {
          w.soldUsd += trade.usd;
          w.realisedUsd += realised;
        }
      }
    }

    // Tokens can also leave by transfer, so never value more than the wallet holds now.
    const holding = held.get(mint);
    if (tokensHeld > 0 && holding && holding.uiAmount > 0) {
      const stillHeld = Math.min(tokensHeld, holding.uiAmount);
      const value = (holding.usdValue / holding.uiAmount) * stillHeld;
      unrealisedUsd += value - costBasis * (stillHeld / tokensHeld);
    }
  }

  const pnlWindows: PnlWindow[] = windows.map((w) => ({
    windowLabel: w.label,
    windowSeconds: w.seconds,
    realisedUsd: w.realisedUsd,
    boughtUsd: w.boughtUsd,
    soldUsd: w.soldUsd,
    trades: w.trades,
    incomplete: !complete && (oldestSeen === null || oldestSeen > w.cutoff),
  }));

  return { pnlWindows, unrealisedUsd, unmatchedSellUsd };
};

/** A holder's whole wallet: what it holds now and how its trading went over the last year. */
export const getWalletOverview = async (wallet: string): Promise<WalletOverview> => {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 1800 });

  const { portfolio, all } = await getHoldings(wallet);
  const pnl = await getPnl(wallet, all);
  return { portfolio, ...pnl };
};
