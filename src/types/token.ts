export const STATS_WINDOWS = ["5m", "1h", "6h", "24h"] as const;
export type StatsWindow = (typeof STATS_WINDOWS)[number];

/** Trading activity inside one time window. */
export interface WindowStats {
  priceChange: number | null;
  buyVolume: number;
  sellVolume: number;
  buys: number;
  sells: number;
  traders: number;
}

/** On-chain safety facts. A null field means the source didn't report it. */
export interface TokenAudit {
  mintAuthorityDisabled: boolean | null;
  freezeAuthorityDisabled: boolean | null;
  topHoldersPercentage: number | null;
  devBalancePercentage: number | null;
  /** How many tokens the creator wallet has launched. */
  devMints: number | null;
}

export interface TokenSocials {
  website: string | null;
  twitter: string | null;
  telegram: string | null;
}

export interface TokenOverview {
  address: string;
  symbol: string;
  name: string;
  logoURI: string | null;
  decimals: number;
  price: number;
  marketCap: number | null;
  fdv: number | null;
  liquidity: number | null;
  totalSupply: number | null;
  circulatingSupply: number | null;
  holderCount: number | null;
  /** Unix seconds of the first liquidity pool; null when unknown. */
  createdAt: number | null;
  /** The creator wallet. */
  dev: string | null;
  isVerified: boolean;
  audit: TokenAudit;
  /** Jupiter's own 0-100 organic score, shown beside ours as a second opinion. */
  jupiterOrganicScore: number | null;
  jupiterOrganicLabel: string | null;
  stats: Record<StatsWindow, WindowStats | null>;
  socials: TokenSocials;
}
