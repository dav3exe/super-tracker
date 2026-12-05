export const CHART_INTERVALS = ["1m", "5m", "15m", "1H", "4H", "1D"] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number];

export interface Candle {
  /** Unix seconds at the start of the candle. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
