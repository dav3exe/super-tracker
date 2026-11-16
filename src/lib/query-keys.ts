import type { ChartInterval } from "@/types/chart";

export const queryKeys = {
  tokenOverview: (mint: string) => ["tokenOverview", mint] as const,
  priceChart: (mint: string, interval: ChartInterval) => ["priceChart", mint, interval] as const,
  topHolders: (mint: string) => ["topHolders", mint] as const,
  holderOrigins: (mint: string) => ["holderOrigins", mint] as const,
  launchHistory: (mint: string) => ["launchHistory", mint] as const,
  liquidityLock: (mint: string) => ["liquidityLock", mint] as const,
  tradeHistory: (wallet: string, mint: string) => ["tradeHistory", wallet, mint] as const,
  walletOverview: (wallet: string, mint: string) => ["walletOverview", wallet, mint] as const,
};
