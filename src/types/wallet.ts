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
  /** Largest holdings by value. */
  tokens: TokenHolding[];
}

export interface PnlWindow {
  windowLabel: string;
  windowSeconds: number;
  /** Profit on sells in the window, against the average cost of matching buys. */
  realisedUsd: number;
  /** Dollars spent on buys in the window. */
  boughtUsd: number;
  /** Dollars received from sells in the window. */
  soldUsd: number;
  trades: number;
  /** True when the scan's budget ran out before this window's start. */
  incomplete: boolean;
}

export interface WalletOverview {
  portfolio: WalletPortfolio;
  pnlWindows: PnlWindow[];
  /** Paper profit on tokens bought in the last year and still held. */
  unrealisedUsd: number;
  /** Proceeds from selling tokens with no buy in the scanned history; left out of PnL. */
  unmatchedSellUsd: number;
}
