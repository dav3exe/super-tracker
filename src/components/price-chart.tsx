"use client";

import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePriceChart } from "@/hooks/use-price-chart";
import { useTheme } from "@/hooks/use-theme";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { OhlcvItem } from "@/types/birdeye";

const INTERVALS = [
  { value: "1m", label: "1m" },
  { value: "5m", label: "5m" },
  { value: "15m", label: "15m" },
  { value: "30m", label: "30m" },
  { value: "1H", label: "1H" },
  { value: "4H", label: "4H" },
  { value: "1D", label: "1D" },
  { value: "1W", label: "1W" },
];

const DAY = 86_400;
const RANGES = [
  { value: DAY, label: "1D" },
  { value: 5 * DAY, label: "5D" },
  { value: 30 * DAY, label: "1M" },
  { value: 90 * DAY, label: "3M" },
  { value: 180 * DAY, label: "6M" },
];

// lightweight-charts draws on a canvas and can't read CSS variables, so each
// theme's chart colours are spelled out here.
const CHART_COLORS: Record<Theme, { up: string; down: string; text: string; grid: string; line: string; label: string }> = {
  dark: {
    up: "#4ade80",
    down: "#f87171",
    text: "rgba(255, 255, 255, 0.62)",
    grid: "rgba(255, 255, 255, 0.06)",
    line: "rgba(255, 255, 255, 0.28)",
    label: "#34363a",
  },
  light: {
    up: "#16a34a",
    down: "#dc2626",
    text: "rgba(24, 34, 52, 0.66)",
    grid: "rgba(24, 34, 52, 0.07)",
    line: "rgba(24, 34, 52, 0.3)",
    label: "#3a4658",
  },
};

const themeOptions = (theme: Theme) => {
  const c = CHART_COLORS[theme];
  return {
    chart: {
      layout: { textColor: c.text },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      crosshair: {
        vertLine: { color: c.line, labelBackgroundColor: c.label },
        horzLine: { color: c.line, labelBackgroundColor: c.label },
      },
      rightPriceScale: { borderColor: c.grid },
      timeScale: { borderColor: c.grid },
    },
    series: {
      upColor: c.up,
      downColor: c.down,
      borderUpColor: c.up,
      borderDownColor: c.down,
      wickUpColor: c.up,
      wickDownColor: c.down,
    },
  };
};

// Enough decimals to show the smallest price on screen with ~4 significant digits.
const priceFormatFor = (items: OhlcvItem[]) => {
  const min = Math.min(...items.map((i) => i.l).filter((v) => v > 0));
  const precision = Number.isFinite(min)
    ? Math.min(Math.max(2, Math.ceil(-Math.log10(min)) + 3), 14)
    : 2;
  return { type: "price" as const, precision, minMove: 10 ** -precision };
};

export function PriceChart({ mintAddress }: { mintAddress: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  const { theme } = useTheme();
  const [candleInterval, setCandleInterval] = useState("15m");
  const [range, setRange] = useState(DAY);
  const { data: items, isPending, isError, isFetching, refetch } = usePriceChart(
    mintAddress,
    candleInterval,
    range
  );

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
        fontSize: 11,
      },
      crosshair: { mode: CrosshairMode.Normal },
      // The wheel scrolls the page, not the chart; drag and pinch still pan and zoom.
      handleScroll: { mouseWheel: false },
      handleScale: { mouseWheel: false },
      timeScale: {
        timeVisible: true,
        secondsVisible: false,
      },
    });

    seriesRef.current = chart.addSeries(CandlestickSeries);
    chartRef.current = chart;

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const options = themeOptions(theme);
    chartRef.current?.applyOptions(options.chart);
    seriesRef.current?.applyOptions(options.series);
  }, [theme]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series || !items) return;

    series.applyOptions({ priceFormat: priceFormatFor(items) });
    series.setData(
      items.map((c) => ({
        time: c.unix_time as UTCTimestamp,
        open: Number(c.o),
        high: Number(c.h),
        low: Number(c.l),
        close: Number(c.c),
      }))
    );
    chartRef.current?.timeScale().fitContent();
  }, [items]);

  const isEmpty = !isPending && !isError && items?.length === 0;

  return (
    <Panel
      title="Price"
      aria-busy={isFetching}
      actions={
        <>
          <ToggleGroup
            type="single"
            size="sm"
            spacing={0}
            value={candleInterval}
            onValueChange={(v) => v && setCandleInterval(v)}
            aria-label="Candle interval"
            className="glass-inset rounded-lg p-0.5"
          >
            {INTERVALS.map((i) => (
              <ToggleGroupItem
                key={i.value}
                value={i.value}
                className="h-7 rounded-md! px-2 text-xs text-muted-foreground data-[state=on]:bg-foreground/10 data-[state=on]:text-foreground"
              >
                {i.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ToggleGroup
            type="single"
            size="sm"
            spacing={0}
            value={String(range)}
            onValueChange={(v) => v && setRange(Number(v))}
            aria-label="Time range"
            className="glass-inset rounded-lg p-0.5"
          >
            {RANGES.map((r) => (
              <ToggleGroupItem
                key={r.value}
                value={String(r.value)}
                className="h-7 rounded-md! px-2 text-xs text-muted-foreground data-[state=on]:bg-foreground/10 data-[state=on]:text-foreground"
              >
                {r.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </>
      }
    >
      <div className="relative h-[320px] sm:h-[420px]">
        <div
          ref={containerRef}
          className={cn("absolute inset-0 transition-opacity", (isError || isEmpty) && "opacity-0")}
        />

        {isPending && <Skeleton className="absolute inset-0 rounded-xl bg-foreground/[0.04]" />}

        {(isError || isEmpty) && (
          <div className="absolute inset-0 grid place-items-center text-center">
            <div className="max-w-xs space-y-3">
              <p className="text-sm font-medium">
                {isError ? "Couldn't load the chart" : "No trades in this range"}
              </p>
              <p className="text-sm text-muted-foreground">
                {isError
                  ? "The price service didn't respond. Try again in a moment."
                  : "Pick a longer range or a larger interval."}
              </p>
              {isError && (
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  <RotateCw aria-hidden />
                  Retry
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
