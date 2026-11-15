import { cacheLife } from "next/cache";
import { notFound } from "@/server/errors";
import { fetchJson } from "@/server/http";
import {
  STATS_WINDOWS,
  type TokenOverview,
  type TokenSocials,
  type WindowStats,
} from "@/types/token";

// ─── Jupiter: price, supply, safety facts and per-window trading stats ───────

type JupiterWindowStats = {
  priceChange?: number;
  buyVolume?: number;
  sellVolume?: number;
  numBuys?: number;
  numSells?: number;
  numTraders?: number;
};

type JupiterToken = {
  id: string;
  name?: string;
  symbol?: string;
  icon?: string;
  decimals?: number;
  dev?: string;
  circSupply?: number;
  totalSupply?: number;
  holderCount?: number;
  fdv?: number;
  mcap?: number;
  usdPrice?: number;
  liquidity?: number;
  stats5m?: JupiterWindowStats;
  stats1h?: JupiterWindowStats;
  stats6h?: JupiterWindowStats;
  stats24h?: JupiterWindowStats;
  firstPool?: { createdAt?: string };
  audit?: {
    mintAuthorityDisabled?: boolean;
    freezeAuthorityDisabled?: boolean;
    topHoldersPercentage?: number;
    devBalancePercentage?: number;
    devMints?: number;
  };
  organicScore?: number;
  organicScoreLabel?: string;
  isVerified?: boolean;
};

const toWindowStats = (stats: JupiterWindowStats | undefined): WindowStats | null =>
  stats
    ? {
        priceChange: stats.priceChange ?? null,
        buyVolume: stats.buyVolume ?? 0,
        sellVolume: stats.sellVolume ?? 0,
        buys: stats.numBuys ?? 0,
        sells: stats.numSells ?? 0,
        traders: stats.numTraders ?? 0,
      }
    : null;

const toUnixSeconds = (iso: string | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
};

// ─── DexScreener: links only ─────────────────────────────────────────────────

type DexScreenerPair = {
  liquidity?: { usd?: number };
  pairCreatedAt?: number;
  info?: {
    websites?: { url?: string }[];
    socials?: { type?: string; url?: string }[];
  };
};

const NO_SOCIALS: TokenSocials = { website: null, twitter: null, telegram: null };

/** Only http(s) links are passed on; these URLs come from token creators. */
const safeUrl = (url: string | undefined): string | null => {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
};

const getDexScreenerInfo = async (
  mint: string
): Promise<{ socials: TokenSocials; pairCreatedAt: number | null }> => {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });

  try {
    const pairs = await fetchJson<DexScreenerPair[]>(
      `https://api.dexscreener.com/tokens/v1/solana/${mint}`,
      { source: "DexScreener", timeoutMs: 6_000 }
    );
    if (!Array.isArray(pairs) || pairs.length === 0) {
      return { socials: NO_SOCIALS, pairCreatedAt: null };
    }

    const withInfo = pairs.find((p) => p.info) ?? pairs[0];
    const socialUrl = (type: string) =>
      safeUrl(withInfo.info?.socials?.find((s) => s.type === type)?.url);
    const created = pairs
      .map((p) => p.pairCreatedAt)
      .filter((t): t is number => typeof t === "number");

    return {
      socials: {
        website: safeUrl(withInfo.info?.websites?.[0]?.url),
        twitter: socialUrl("twitter"),
        telegram: socialUrl("telegram"),
      },
      pairCreatedAt: created.length > 0 ? Math.floor(Math.min(...created) / 1000) : null,
    };
  } catch {
    // Links are a nice-to-have; the overview still loads without them.
    return { socials: NO_SOCIALS, pairCreatedAt: null };
  }
};

const getJupiterToken = async (mint: string): Promise<JupiterToken | null> => {
  "use cache";
  cacheLife({ stale: 30, revalidate: 20, expire: 300 });

  const results = await fetchJson<JupiterToken[]>(
    `https://lite-api.jup.ag/tokens/v2/search?query=${mint}`,
    { source: "Jupiter" }
  );
  return (Array.isArray(results) ? results : []).find((t) => t.id === mint) ?? null;
};

/** Everything the dashboard header, safety panel and organic score need, in two keyless calls. */
export const getTokenOverview = async (mint: string): Promise<TokenOverview> => {
  const [token, dex] = await Promise.all([getJupiterToken(mint), getDexScreenerInfo(mint)]);

  if (!token || !token.usdPrice || token.usdPrice <= 0) {
    throw notFound(
      "No price found for this address. It may not be a token, or it isn't trading yet."
    );
  }

  const stats = {
    "5m": toWindowStats(token.stats5m),
    "1h": toWindowStats(token.stats1h),
    "6h": toWindowStats(token.stats6h),
    "24h": toWindowStats(token.stats24h),
  } satisfies Record<(typeof STATS_WINDOWS)[number], WindowStats | null>;

  return {
    address: token.id,
    symbol: token.symbol ?? "?",
    name: token.name ?? "Unknown token",
    logoURI: safeUrl(token.icon),
    decimals: token.decimals ?? 6,
    price: token.usdPrice,
    marketCap: token.mcap ?? null,
    fdv: token.fdv ?? null,
    liquidity: token.liquidity ?? null,
    totalSupply: token.totalSupply ?? null,
    circulatingSupply: token.circSupply ?? null,
    holderCount: token.holderCount ?? null,
    createdAt: toUnixSeconds(token.firstPool?.createdAt) ?? dex.pairCreatedAt,
    dev: token.dev ?? null,
    isVerified: token.isVerified ?? false,
    audit: {
      mintAuthorityDisabled: token.audit?.mintAuthorityDisabled ?? null,
      freezeAuthorityDisabled: token.audit?.freezeAuthorityDisabled ?? null,
      topHoldersPercentage: token.audit?.topHoldersPercentage ?? null,
      devBalancePercentage: token.audit?.devBalancePercentage ?? null,
      devMints: token.audit?.devMints ?? null,
    },
    jupiterOrganicScore: token.organicScore ?? null,
    jupiterOrganicLabel: token.organicScoreLabel ?? null,
    stats,
    socials: dex.socials,
  };
};
