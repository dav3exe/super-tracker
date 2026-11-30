import { cacheLife } from "next/cache";
import { fetchJson } from "@/server/http";
import type { LiquidityLock } from "@/types/launch";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

export type RugCheckMarket = {
  lp?: {
    lpMint?: string;
    quoteUSD?: number;
    baseUSD?: number;
    lpLockedUSD?: number;
  };
};

/**
 * Locked share of the liquidity that sits in pools with LP tokens. Pools
 * with concentrated liquidity (Orca Whirlpool, Meteora DLMM, Raydium CLMM)
 * hold positions instead of LP tokens, so "locked" can't be read from them;
 * when they hold most of the liquidity the answer is "can't tell", not 0%.
 */
export const summarizeLiquidityLock = (markets: RugCheckMarket[]): LiquidityLock => {
  let measurableUsd = 0;
  let unmeasurableUsd = 0;
  let lockedUsd = 0;

  for (const { lp } of markets) {
    if (!lp) continue;
    const pooled = (lp.quoteUSD ?? 0) + (lp.baseUSD ?? 0);
    if (!lp.lpMint || lp.lpMint === SYSTEM_PROGRAM) {
      unmeasurableUsd += pooled;
    } else {
      measurableUsd += pooled;
      lockedUsd += Math.min(lp.lpLockedUSD ?? 0, pooled);
    }
  }

  if (measurableUsd + unmeasurableUsd <= 0) return { status: "unmeasurable", reason: "no-pools" };
  if (measurableUsd < unmeasurableUsd) return { status: "unmeasurable", reason: "concentrated" };

  return {
    status: "measured",
    lockedPct: (lockedUsd / measurableUsd) * 100,
    lockedUsd,
    pooledUsd: measurableUsd,
  };
};

/** From RugCheck's public report, which needs no key. */
export const getLiquidityLock = async (mint: string): Promise<LiquidityLock> => {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });

  const report = await fetchJson<{ markets?: RugCheckMarket[] | null }>(
    `https://api.rugcheck.xyz/v1/tokens/${mint}/report`,
    { source: "RugCheck", timeoutMs: 12_000 }
  );
  return summarizeLiquidityLock(report.markets ?? []);
};
