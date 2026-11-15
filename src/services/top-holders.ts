import axios from "axios";
import { formatRelativeTime } from "@/lib/format-time";
import { heliusRpc, scanSwaps } from "@/lib/helius";
import type {
  AccountInfo,
  DasTokenAccountsResult,
  EnhancedTransaction,
  LargestTokenAccount,
  ParsedMintAccount,
  SignatureInfo,
} from "@/types/helius";
import type { AnalyzedHolder, Holder, RawHolder } from "@/types/holders";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

// Native transfers at or below this many lamports are fees/rent, not swaps.
const MIN_SWAP_LAMPORTS = 1_000_000;

// ─── 1. Get top holders ──────────────────────────────────────────────────────
export const getTopHolders = async (
  mintAddress: string,
  signal?: AbortSignal
): Promise<RawHolder[]> => {
  // Returns at most 20 accounts.
  const largest = await heliusRpc<{ value: LargestTokenAccount[] }>(
    "top-holders",
    "getTokenLargestAccounts",
    [mintAddress, { commitment: "finalized" }],
    signal
  );
  if (largest.value.length > 0) {
    return largest.value.map((acc) => ({
      address: acc.address,
      uiAmount: acc.uiAmount ?? 0,
    }));
  }

  const [mintInfo, das] = await Promise.all([
    heliusRpc<ParsedMintAccount>(
      "get-decimals",
      "getAccountInfo",
      [mintAddress, { encoding: "jsonParsed" }],
      signal
    ),
    heliusRpc<DasTokenAccountsResult>(
      "top-holders-das",
      "getTokenAccounts",
      { mint: mintAddress, limit: 10, options: { showZeroBalance: false } },
      signal
    ),
  ]);
  const decimals = mintInfo.value?.data?.parsed?.info?.decimals ?? 6;

  return (das.token_accounts ?? []).map((acc) => ({
    address: acc.address,
    uiAmount: acc.amount / Math.pow(10, decimals),
  }));
};

// ─── 2. Classify who owns each holding ──────────────────────────────────────
// Pool vaults are owned either by a pool account that belongs to the AMM
// program, or by one shared authority address per AMM. The authorities are
// plain system accounts, so they have to be listed by address.

// Program IDs checked on-chain (executable) on 2026-11-15.
const AMM_PROGRAMS = new Set([
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", // Raydium AMM v4
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C", // Raydium CPMM
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", // Raydium CLMM
  "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj", // Raydium LaunchLab
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", // Pump.fun bonding curve
  "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", // PumpSwap
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc", // Orca Whirlpool
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo", // Meteora DLMM
  "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG", // Meteora DAMM v2
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB", // Meteora dynamic pools
  "24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi", // Meteora vault (holds dynamic pool funds)
  "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN", // Meteora dynamic bonding curve
]);

// Each derived from its program ID and seed on 2026-11-15.
const AMM_AUTHORITIES = new Set([
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", // Raydium AMM v4
  "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL", // Raydium CPMM
  "WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh", // Raydium LaunchLab
  "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC", // Meteora DAMM v2
  "FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM", // Meteora dynamic bonding curve
]);

export type OwnerKind = "wallet" | "pool" | "program";

/**
 * One request for up to 100 owners (the RPC limit); top holders are at most 20.
 * Replaces a scan of every token account of the mint.
 */
export const classifyOwners = async (
  owners: string[],
  signal?: AbortSignal
): Promise<Map<string, OwnerKind>> => {
  const unique = [...new Set(owners)];
  const kinds = new Map<string, OwnerKind>();
  if (unique.length === 0) return kinds;

  const res = await heliusRpc<{ value: (AccountInfo | null)[] }>(
    "classify-owners",
    "getMultipleAccounts",
    [unique, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }],
    signal
  );

  unique.forEach((address, i) => {
    const program = res.value[i]?.owner;
    if (AMM_AUTHORITIES.has(address) || (program && AMM_PROGRAMS.has(program))) {
      kinds.set(address, "pool");
    } else if (program && program !== SYSTEM_PROGRAM) {
      kinds.set(address, "program");
    } else {
      // System-owned, or an address with no account yet: an ordinary wallet.
      kinds.set(address, "wallet");
    }
  });

  return kinds;
};

// ─── 3. Resolve token account → wallet owner in one batch call ──────────────
export const getMultipleAccountOwners = async (
  tokenAccounts: string[],
  signal?: AbortSignal
): Promise<{ address: string; owner: string }[]> => {
  if (tokenAccounts.length === 0) return [];

  const res = await heliusRpc<{ value: (AccountInfo | null)[] }>(
    "get-multiple-accounts",
    "getMultipleAccounts",
    [tokenAccounts, { encoding: "jsonParsed" }],
    signal
  );

  return tokenAccounts.map((address, i) => {
    const data = res.value[i]?.data;
    const owner = data && !Array.isArray(data) ? data.parsed?.info?.owner : undefined;
    return { address, owner: owner ?? address };
  });
};

// ─── 4. Get mint creation timestamp ─────────────────────────────────────────
// The oldest signature of the mint is its creation. Busy tokens have millions
// of signatures, so give up after a fixed number of pages and report the age
// as unknown rather than paging forever.
const MAX_SIGNATURE_PAGES = 10;
const SIGNATURE_PAGE_SIZE = 1000;

export const getMintCreationTimestamp = async (
  mintAddress: string,
  signal?: AbortSignal
): Promise<number | null> => {
  let lastSignature: string | undefined;
  let oldestBlockTime: number | null = null;

  for (let page = 0; page < MAX_SIGNATURE_PAGES; page++) {
    const params: Record<string, unknown> = {
      limit: SIGNATURE_PAGE_SIZE,
      commitment: "finalized",
    };
    if (lastSignature) params.before = lastSignature;

    const sigs = await heliusRpc<SignatureInfo[]>(
      "mint-sigs",
      "getSignaturesForAddress",
      [mintAddress, params],
      signal
    );
    if (sigs.length === 0) return oldestBlockTime;

    const last = sigs[sigs.length - 1];
    if (last.blockTime) oldestBlockTime = last.blockTime;
    lastSignature = last.signature;

    if (sigs.length < SIGNATURE_PAGE_SIZE) return oldestBlockTime;
  }

  return null;
};

// ─── 5. Bundle detection ─────────────────────────────────────────────────────
export const detectBundling = (holders: Holder[]): AnalyzedHolder[] => {
  const isExcluded = (h: Holder) => h.isLP || h.isProgram;
  const realHolders = holders.filter((h) => !isExcluded(h));
  if (realHolders.length === 0) {
    return holders.map((h) => ({
      ...h,
      bundlingScore: 0,
      bundlingRisk: "Excluded",
      isSuspected: false,
    }));
  }

  const sorted = [...realHolders].sort((a, b) => b.uiAmount - a.uiAmount);
  const totalSupplyHeld = sorted.reduce((sum, h) => sum + h.uiAmount, 0);
  const trimmed = sorted.slice(1);

  const top5Ratio =
    sorted.slice(0, 5).reduce((s, h) => s + h.uiAmount, 0) / totalSupplyHeld;
  const top10Ratio =
    sorted.slice(0, 10).reduce((s, h) => s + h.uiAmount, 0) / totalSupplyHeld;

  const similarityThreshold = 0.03;
  const similarityClusters: string[] = [];
  for (let i = 0; i < trimmed.length; i++) {
    for (let j = i + 1; j < trimmed.length; j++) {
      const a = trimmed[i].uiAmount;
      const b = trimmed[j].uiAmount;
      if (Math.abs(a - b) / Math.max(a, b) < similarityThreshold) {
        similarityClusters.push(trimmed[i].walletAddress, trimmed[j].walletAddress);
      }
    }
  }
  const clusteredWallets = [...new Set(similarityClusters)];

  const entropy = -sorted.reduce((sum, h) => {
    const p = h.uiAmount / totalSupplyHeld;
    return p <= 0 ? sum : sum + p * Math.log2(p);
  }, 0);

  let globalScore = 0;
  if (top5Ratio > 0.5) globalScore += 25;
  if (top5Ratio > 0.7) globalScore += 40;
  if (top10Ratio > 0.8) globalScore += 20;
  if (clusteredWallets.length >= 3) globalScore += 25;
  if (clusteredWallets.length >= 5) globalScore += 40;
  if (entropy < 2) globalScore += 20;
  if (entropy < 1.5) globalScore += 35;
  globalScore = Math.min(globalScore, 100);

  return holders.map((holder): AnalyzedHolder => {
    if (isExcluded(holder)) {
      return { ...holder, bundlingScore: 0, bundlingRisk: "Excluded", isSuspected: false };
    }

    let walletScore = 0;
    if (clusteredWallets.includes(holder.walletAddress)) walletScore += 40;

    const ownershipRatio = holder.uiAmount / totalSupplyHeld;
    if (ownershipRatio > 0.1) walletScore += 20;
    if (ownershipRatio > 0.2) walletScore += 35;

    walletScore += globalScore * 0.5;
    walletScore = Math.min(walletScore, 100);

    return {
      ...holder,
      bundlingScore: walletScore,
      bundlingRisk: walletScore >= 70 ? "High" : walletScore >= 40 ? "Medium" : "Low",
      isSuspected: walletScore >= 40,
    };
  });
};

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SellEvent {
  tokensSold: number;
  solReceived: number;
  usdReceived: number;
  date: string;
  signature: string;
}

export interface TradeHistory {
  // Entry, aggregated across all buys. Prices are weighted averages;
  // entryDate/signature belong to the earliest buy.
  tokensBought: number;
  solSpent: number;
  usdSpent: number;
  entryPriceInSol: number;
  entryPriceUSD: number;
  entryDate: string;
  signature: string;

  // entryPriceUSD × total supply; null when supply is unknown.
  avgEntryMarketCapUSD: number | null;

  sells: SellEvent[];
  totalTokensSold: number;
  totalSolReceived: number;
  totalUsdReceived: number;

  realisedUsdPnl: number;
  realisedPnlPercent: number;
  costBasisRemaining: number;

  /**
   * Swaps that delivered this token without native SOL leaving the wallet
   * (paid in USDC, wSOL or another token). They prove a market buy, but
   * their cost isn't priced, so they're left out of the entry figures.
   */
  nonSolBuys: number;

  /** True when the scan ran out of its request budget before the end of the history. */
  scanIncomplete: boolean;
  /** Everything a later scan needs to carry on from where this one stopped. */
  resume: TradeScanState | null;
}

/** Raw transactions collected so far, plus where the scan stopped. */
export interface TradeScanState {
  cursor: string | undefined;
  buys: EnhancedTransaction[];
  sells: EnhancedTransaction[];
  nonSolBuys: number;
}

/** Requests per scan; each page is up to 100 swaps. */
export const QUICK_SCAN_PAGES = 5;
export const FULL_SCAN_PAGES = 50;

const classifyTrade = (
  tx: EnhancedTransaction,
  walletAddress: string,
  mintAddress: string
) => {
  const receivedThisToken = tx.tokenTransfers?.some(
    (t) => t.mint === mintAddress && t.toUserAccount === walletAddress
  );
  const sentSolOut = tx.nativeTransfers?.some(
    (t) => t.fromUserAccount === walletAddress && t.amount > MIN_SWAP_LAMPORTS
  );
  const sentThisToken = tx.tokenTransfers?.some(
    (t) => t.mint === mintAddress && t.fromUserAccount === walletAddress
  );
  const receivedSolIn = tx.nativeTransfers?.some(
    (t) => t.toUserAccount === walletAddress && t.amount > MIN_SWAP_LAMPORTS
  );
  return {
    isBuy: Boolean(receivedThisToken && sentSolOut),
    isNonSolBuy: Boolean(receivedThisToken && !sentSolOut && !sentThisToken),
    isSell: Boolean(sentThisToken && receivedSolIn),
  };
};

type TradeHistoryParams = {
  walletAddress: string;
  mintAddress: string;
  /** The scan stops at the mint's creation; null when that's unknown. */
  mintCreatedAt: number | null;
  totalSupply: number | null;
  maxPages: number;
  /** Continue an earlier, incomplete scan instead of starting again. */
  resume?: TradeScanState;
  signal?: AbortSignal;
};

// ─── 6. Get trade history ────────────────────────────────────────────────────
// Walks the wallet's swaps newest → oldest, collecting every buy and sell of
// this mint. Stops at the mint's creation time, at the end of the wallet's
// history, or when `maxPages` requests have been made.
export const getTradeHistory = async ({
  walletAddress,
  mintAddress,
  mintCreatedAt,
  totalSupply,
  maxPages,
  resume,
  signal,
}: TradeHistoryParams): Promise<TradeHistory> => {
  const buys = [...(resume?.buys ?? [])];
  const sells = [...(resume?.sells ?? [])];
  let nonSolBuys = resume?.nonSolBuys ?? 0;

  const scan = await scanSwaps(walletAddress, {
    startBefore: resume?.cursor,
    maxPages,
    stopBefore: mintCreatedAt,
    signal,
    onTransaction: (tx) => {
      const trade = classifyTrade(tx, walletAddress, mintAddress);
      if (trade.isBuy) buys.push(tx);
      if (trade.isNonSolBuy) nonSolBuys += 1;
      if (trade.isSell) sells.push(tx);
    },
  });

  return buildTradeHistory({
    buys,
    sells,
    nonSolBuys,
    mintAddress,
    walletAddress,
    totalSupply,
    scanIncomplete: !scan.complete,
    cursor: scan.cursor,
  });
};

const formatTxDate = (timestamp: number) =>
  `${new Date(timestamp * 1000).toLocaleDateString()} (${formatRelativeTime(timestamp)})`;

// ─── 7. Build trade history result ──────────────────────────────────────────
const buildTradeHistory = async ({
  buys,
  sells: sellTxns,
  nonSolBuys,
  mintAddress,
  walletAddress,
  totalSupply,
  scanIncomplete,
  cursor,
}: {
  buys: EnhancedTransaction[];
  sells: EnhancedTransaction[];
  nonSolBuys: number;
  mintAddress: string;
  walletAddress: string;
  totalSupply: number | null;
  scanIncomplete: boolean;
  cursor: string | undefined;
}): Promise<TradeHistory> => {
  const solPrice = await getCachedSolPrice();

  const sells: SellEvent[] = sellTxns
    .map((tx): SellEvent | null => {
      const sellTransfer = tx.tokenTransfers?.find(
        (t) => t.mint === mintAddress && t.fromUserAccount === walletAddress
      );
      const tokensSold = sellTransfer?.tokenAmount ?? 0;

      const solReceived =
        (tx.nativeTransfers
          ?.filter((t) => t.toUserAccount === walletAddress)
          .reduce((sum, t) => sum + t.amount, 0) ?? 0) / 1e9;

      if (!tokensSold || !solReceived) return null;

      return {
        tokensSold,
        solReceived,
        usdReceived: solReceived * solPrice,
        date: formatTxDate(tx.timestamp),
        signature: tx.signature,
      };
    })
    .filter((e): e is SellEvent => e !== null);

  const totalTokensSold = sells.reduce((s, e) => s + e.tokensSold, 0);
  const totalSolReceived = sells.reduce((s, e) => s + e.solReceived, 0);
  const totalUsdReceived = sells.reduce((s, e) => s + e.usdReceived, 0);

  let totalTokensBought = 0;
  let totalSolSpentLamports = 0;

  for (const tx of buys) {
    const buyTransfer = tx.tokenTransfers?.find(
      (t) => t.mint === mintAddress && t.toUserAccount === walletAddress
    );
    totalTokensBought += buyTransfer?.tokenAmount ?? 0;
    totalSolSpentLamports +=
      tx.nativeTransfers
        ?.filter((t) => t.fromUserAccount === walletAddress)
        .reduce((sum, t) => sum + t.amount, 0) ?? 0;
  }

  const totalSolSpent = totalSolSpentLamports / 1e9;

  const shared = {
    sells,
    totalTokensSold,
    totalSolReceived,
    totalUsdReceived,
    nonSolBuys,
    scanIncomplete,
    resume: scanIncomplete ? { cursor, buys, sells: sellTxns, nonSolBuys } : null,
  };

  if (!totalTokensBought || !totalSolSpent) {
    return {
      tokensBought: 0,
      solSpent: 0,
      usdSpent: 0,
      entryPriceInSol: 0,
      entryPriceUSD: 0,
      entryDate: "",
      signature: "",
      avgEntryMarketCapUSD: null,
      realisedUsdPnl: 0,
      realisedPnlPercent: 0,
      costBasisRemaining: 0,
      ...shared,
    };
  }

  const entryPriceInSol = totalSolSpent / totalTokensBought;
  const entryPriceUSD = entryPriceInSol * solPrice;
  const usdSpent = totalSolSpent * solPrice;

  const avgEntryMarketCapUSD =
    totalSupply && totalSupply > 0 ? entryPriceUSD * totalSupply : null;

  // Walking newest → oldest, so the last buy collected is the earliest.
  const earliestBuy = buys[buys.length - 1];

  const fractionSold = Math.min(totalTokensSold / totalTokensBought, 1);
  const costBasisSold = usdSpent * fractionSold;
  const realisedUsdPnl = totalUsdReceived - costBasisSold;
  const realisedPnlPercent =
    costBasisSold > 0 ? (realisedUsdPnl / costBasisSold) * 100 : 0;

  return {
    tokensBought: totalTokensBought,
    solSpent: totalSolSpent,
    usdSpent,
    entryPriceInSol,
    entryPriceUSD,
    entryDate: formatTxDate(earliestBuy.timestamp),
    signature: earliestBuy.signature,
    avgEntryMarketCapUSD,
    realisedUsdPnl,
    realisedPnlPercent,
    costBasisRemaining: usdSpent * (1 - fractionSold),
    ...shared,
  };
};

// ─── SOL price ───────────────────────────────────────────────────────────────
let cachedSolPrice: number | null = null;

export const getCachedSolPrice = async (): Promise<number> => {
  if (cachedSolPrice) return cachedSolPrice;
  const price = await getSolPrice();
  cachedSolPrice = price;
  return price;
};

export const getSolPrice = async (): Promise<number> => {
  try {
    const res = await axios.get<Record<string, { usdPrice?: number }>>(
      "https://api.jup.ag/price/v3?ids=SOL"
    );
    const price = res.data?.SOL?.usdPrice;
    if (price) return price;
  } catch {
    // Fall through to CoinGecko.
  }

  const fallback = await axios.get<{ solana?: { usd?: number } }>(
    "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd"
  );
  return fallback.data?.solana?.usd ?? 0;
};
