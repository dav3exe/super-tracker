/** One wallet's purchase in the first transactions after a token's launch. */
export interface EarlyBuy {
  wallet: string;
  signature: string;
  /** 0 is the block the token was created in. */
  blocksAfterLaunch: number;
  tokens: number;
}

export interface LaunchHistory {
  /** Unix seconds of the token's first transaction. */
  launchTime: number | null;
  transactionsRead: number;
  /** True when the token has fewer transactions than one page, so nothing was left unread. */
  reachedEnd: boolean;
  /** Oldest first. */
  buys: EarlyBuy[];
}

/**
 * How much of a token's pooled liquidity is locked or burned, so it can't be
 * pulled. Only pools that issue LP tokens can be measured this way.
 */
export type LiquidityLock =
  | {
      status: "measured";
      /** 0 to 100, across the measurable pools. */
      lockedPct: number;
      lockedUsd: number;
      pooledUsd: number;
    }
  | { status: "unmeasurable"; reason: "concentrated" | "no-pools" };
