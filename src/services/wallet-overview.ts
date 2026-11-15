import axios from "axios";
import { getCachedSolPrice } from "@/services/top-holders";
import { heliusRpc, scanSwaps } from "@/lib/helius";
import type { AssetsByOwnerResult, NativeTransfer } from "@/types/helius";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface TokenHolding {
  mint: string;
  symbol: string;
  name: string;
  uiAmount: number;
  usdValue: number;
  logoURI: string;
}

export interface WalletPortfolio {
  solBalance: number;
  solUsdValue: number;
  totalUsdValue: number;
  tokenCount: number;
  tokens: TokenHolding[];
}

export interface PnlWindow {
  windowLabel: string;
  windowSeconds: number;
  realisedUsd: number;
  unrealisedUsd: number;
  totalUsd: number;
  totalPct: number | null;
  totalCostBasisUsd: number;
  /** True when the scan's request budget ran out before this window's start. */
  incomplete: boolean;
}

export interface WalletOverview {
  portfolio: WalletPortfolio;
  pnlWindows: PnlWindow[];
}

const DAY = 24 * 60 * 60;

export const PNL_WINDOWS = [
  { label: "1 Month", seconds: 30 * DAY },
  { label: "3 Months", seconds: 90 * DAY },
  { label: "6 Months", seconds: 180 * DAY },
  { label: "1 Year", seconds: 365 * DAY },
] as const;

const MIN_SWAP_LAMPORTS = 1_000_000;

// ─── Jupiter multi-price ──────────────────────────────────────────────────────
// Current USD prices for many mints, 100 per request, run sequentially to
// stay under rate limits. Mints Jupiter doesn't know are left out.
const getJupiterPrices = async (
  mints: string[],
  signal?: AbortSignal
): Promise<Map<string, number>> => {
  const priceMap = new Map<string, number>();

  for (let i = 0; i < mints.length; i += 100) {
    const chunk = mints.slice(i, i + 100);
    try {
      const res = await axios.get<Record<string, { usdPrice?: number }>>(
        "https://api.jup.ag/price/v3",
        { params: { ids: chunk.join(",") }, signal }
      );
      for (const [mint, info] of Object.entries(res.data ?? {})) {
        const price = info?.usdPrice ?? 0;
        if (price > 0) priceMap.set(mint, price);
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      console.warn("Jupiter price fetch failed:", e);
    }
  }

  return priceMap;
};

// ─── 1. Get wallet portfolio ──────────────────────────────────────────────────
// Helius for balances; Jupiter fills in prices Helius doesn't have.
export const getWalletPortfolio = async (
  walletAddress: string,
  signal?: AbortSignal
): Promise<WalletPortfolio> => {
  const solPrice = await getCachedSolPrice();

  const [assets, solBalanceRes] = await Promise.all([
    heliusRpc<AssetsByOwnerResult>("get-assets", "getAssetsByOwner", {
      ownerAddress: walletAddress,
      page: 1,
      limit: 1000,
      displayOptions: {
        showFungible: true,
        showNativeBalance: true,
        showZeroBalance: false,
      },
    }, signal),
    heliusRpc<{ value: number }>(
      "get-sol-balance",
      "getBalance",
      [walletAddress, { commitment: "finalized" }],
      signal
    ),
  ]);

  const nativeBalanceLamports =
    assets.nativeBalance?.lamports ?? solBalanceRes.value;
  const solBalance = nativeBalanceLamports / 1e9;
  const solUsdValue = solBalance * solPrice;

  const fungible = (assets.items ?? []).filter(
    (a) => a.interface === "FungibleToken" || a.interface === "FungibleAsset"
  );

  const rawTokens: TokenHolding[] = fungible.map((a) => {
    const info = a.token_info ?? {};
    const decimals = info.decimals ?? 6;
    return {
      mint: a.id,
      symbol: info.symbol ?? a.content?.metadata?.symbol ?? "?",
      name: a.content?.metadata?.name ?? info.symbol ?? "Unknown",
      uiAmount: info.balance ? info.balance / Math.pow(10, decimals) : 0,
      usdValue: info.price_info?.total_price ?? 0,
      logoURI: a.content?.links?.image ?? "",
    };
  });

  const unpricedMints = rawTokens
    .filter((t) => t.usdValue === 0 && t.uiAmount > 0)
    .map((t) => t.mint);
  const jupiterPrices = await getJupiterPrices(unpricedMints, signal);

  const tokens = rawTokens
    .map((t) => {
      const jupiterPrice = jupiterPrices.get(t.mint);
      return t.usdValue === 0 && jupiterPrice
        ? { ...t, usdValue: t.uiAmount * jupiterPrice }
        : t;
    })
    .filter((t) => t.usdValue > 0)
    .sort((a, b) => b.usdValue - a.usdValue);

  const totalTokenUsdValue = tokens.reduce((s, t) => s + t.usdValue, 0);

  return {
    solBalance,
    solUsdValue,
    totalUsdValue: solUsdValue + totalTokenUsdValue,
    tokenCount: fungible.length,
    tokens: tokens.slice(0, 20),
  };
};

const largestTransfer = (transfers: NativeTransfer[]): number =>
  transfers.length > 0
    ? transfers.reduce((max, t) => (t.amount > max.amount ? t : max), transfers[0])
        .amount / 1e9
    : 0;

// ─── 2. Get wallet PnL for every time window ─────────────────────────────────
// One pass over the wallet's swaps, back to the longest window, feeds all
// windows. Per mint in a window:
//   Realised   = (solReceived × solPrice) − (costBasis × fractionSold)
//   Unrealised = (netTokensHeld × currentPrice) − remainingCostBasis

/** Requests per wallet; 20 pages is the latest 2,000 swaps. */
const PNL_SCAN_PAGES = 20;

type MintData = {
  solSpent: number;
  solReceived: number;
  tokensBought: number;
  tokensSold: number;
};

const getOrCreate = (map: Map<string, MintData>, mint: string): MintData => {
  let entry = map.get(mint);
  if (!entry) {
    entry = { solSpent: 0, solReceived: 0, tokensBought: 0, tokensSold: 0 };
    map.set(mint, entry);
  }
  return entry;
};

export const getWalletPnlWindows = async (
  walletAddress: string,
  solPrice: number,
  signal?: AbortSignal
): Promise<PnlWindow[]> => {
  const now = Math.floor(Date.now() / 1000);
  const windows = PNL_WINDOWS.map((w) => ({
    ...w,
    cutoff: now - w.seconds,
    mints: new Map<string, MintData>(),
  }));
  const oldestCutoff = Math.min(...windows.map((w) => w.cutoff));

  const scan = await scanSwaps(walletAddress, {
    maxPages: PNL_SCAN_PAGES,
    stopBefore: oldestCutoff,
    signal,
    onTransaction: (tx) => {
      const native = tx.nativeTransfers ?? [];
      // Largest single transfer = the swap amount (excludes fees/rent).
      const solOut = largestTransfer(
        native.filter(
          (t) => t.fromUserAccount === walletAddress && t.amount > MIN_SWAP_LAMPORTS
        )
      );
      const solIn = largestTransfer(
        native.filter(
          (t) => t.toUserAccount === walletAddress && t.amount > MIN_SWAP_LAMPORTS
        )
      );

      const tokensReceived = (tx.tokenTransfers ?? []).filter(
        (t) => t.toUserAccount === walletAddress
      );
      const tokensSent = (tx.tokenTransfers ?? []).filter(
        (t) => t.fromUserAccount === walletAddress
      );

      for (const w of windows) {
        if (tx.timestamp < w.cutoff) continue;

        if (solOut > 0 && tokensReceived.length > 0) {
          for (const tt of tokensReceived) {
            const d = getOrCreate(w.mints, tt.mint);
            d.solSpent += solOut / tokensReceived.length;
            d.tokensBought += tt.tokenAmount ?? 0;
          }
        }

        if (solIn > 0 && tokensSent.length > 0) {
          for (const tt of tokensSent) {
            const d = getOrCreate(w.mints, tt.mint);
            d.solReceived += solIn / tokensSent.length;
            d.tokensSold += tt.tokenAmount ?? 0;
          }
        }
      }
    },
  });

  // The longest window holds every mint the shorter ones do.
  const mintsStillHeld = new Set<string>();
  for (const w of windows) {
    for (const [mint, d] of w.mints) {
      if (d.tokensBought > d.tokensSold) mintsStillHeld.add(mint);
    }
  }
  const currentPrices = await getJupiterPrices([...mintsStillHeld], signal);

  return windows.map((w): PnlWindow => {
    let realisedUsd = 0;
    let unrealisedUsd = 0;
    let totalCostBasisUsd = 0;

    for (const [mint, d] of w.mints) {
      const costBasisUsd = d.solSpent * solPrice;
      totalCostBasisUsd += costBasisUsd;

      const fractionSold =
        d.tokensBought > 0 ? Math.min(d.tokensSold / d.tokensBought, 1) : 0;
      realisedUsd += d.solReceived * solPrice - costBasisUsd * fractionSold;

      const netTokens = Math.max(d.tokensBought - d.tokensSold, 0);
      if (netTokens > 0) {
        const currentValue = netTokens * (currentPrices.get(mint) ?? 0);
        unrealisedUsd += currentValue - costBasisUsd * (1 - fractionSold);
      }
    }

    const totalUsd = realisedUsd + unrealisedUsd;

    return {
      windowLabel: w.label,
      windowSeconds: w.seconds,
      realisedUsd,
      unrealisedUsd,
      totalUsd,
      totalPct: totalCostBasisUsd > 0 ? (totalUsd / totalCostBasisUsd) * 100 : null,
      totalCostBasisUsd,
      // The scan stopped early and never got as far back as this window starts.
      incomplete:
        !scan.complete && (scan.oldestTimestamp === null || scan.oldestTimestamp > w.cutoff),
    };
  });
};

// ─── 3. Get full wallet overview ──────────────────────────────────────────────
export const getWalletOverview = async (
  walletAddress: string,
  signal?: AbortSignal
): Promise<WalletOverview> => {
  const solPrice = await getCachedSolPrice();
  const portfolio = await getWalletPortfolio(walletAddress, signal);
  const pnlWindows = await getWalletPnlWindows(walletAddress, solPrice, signal);

  return { portfolio, pnlWindows };
};
