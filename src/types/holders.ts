export interface Holder {
  tokenAccount: string;
  walletAddress: string;
  uiAmount: number;
  /** The tokens sit in a known AMM's liquidity pool. */
  isLP: boolean;
  /** Held by some other on-chain program (locker, vesting, staking), not a person. */
  isProgram: boolean;
}

/** Where a holder's wallet came from, read from its first transaction. */
export interface WalletOrigin {
  /** Transactions the wallet has ever made; null means 1,000 or more. */
  txCount: number | null;
  /** Unix seconds of the wallet's first transaction; null for long-lived wallets. */
  firstSeen: number | null;
  /** Who paid for the wallet's first transaction, which is normally who funded it. */
  funder: string | null;
}

/** Top holders whose wallets were first funded by the same address. */
export interface FundingCluster {
  funder: string;
  wallets: string[];
}

export interface HolderOrigins {
  /** Keyed by wallet. A wallet whose lookup failed has no entry. */
  origins: Record<string, WalletOrigin>;
  clusters: FundingCluster[];
  /** Wallets whose lookup failed, so nothing is known about their funding. */
  failedLookups: number;
}
