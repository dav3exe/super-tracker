"use client";

import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Notice } from "@/components/notice";
import { Stat, StatGrid, pnlTone } from "@/components/stat";
import { TokenLogo } from "@/components/token-logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWalletOverview } from "@/hooks/use-wallet-overview";
import { formatCompact, formatSignedUsd, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

const toneText = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  positive: "text-positive",
  negative: "text-negative",
  warning: "text-warning",
  info: "text-info",
} as const;

/** The holder's whole wallet: value, top holdings and PnL across all tokens. */
export function WalletOverviewPanel({
  walletAddress,
  mintAddress,
}: {
  walletAddress: string;
  /** The token being analyzed, which this wallet is a top holder of. */
  mintAddress: string;
}) {
  // Reading a whole wallet costs far more requests than the rest of the row,
  // so it only runs when asked for.
  const [requested, setRequested] = useState(false);
  const { data, isLoading, isError, isFetching, refetch } = useWalletOverview(
    walletAddress,
    mintAddress,
    requested
  );

  return (
    <section aria-labelledby={`wallet-${walletAddress}`} className="space-y-3">
      <h4 id={`wallet-${walletAddress}`} className="text-sm font-medium">
        Whole wallet
        <span className="ml-2 font-normal text-muted-foreground">all tokens, not just this one</span>
      </h4>

      {!requested && !data && (
        <div className="glass-inset flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5">
          <p className="text-sm text-muted-foreground">
            Wallet value, largest holdings and trading PnL over the last year.
          </p>
          <Button variant="outline" size="sm" onClick={() => setRequested(true)}>
            Load wallet
          </Button>
        </div>
      )}

      {isLoading && (
        <div className="grid gap-3 sm:grid-cols-2" aria-busy>
          <Skeleton className="h-40 rounded-xl bg-foreground/[0.04]" />
          <Skeleton className="h-40 rounded-xl bg-foreground/[0.04]" />
        </div>
      )}

      {isError && !isFetching && (
        <Notice tone="negative" title="Couldn't load this wallet">
          <p>The wallet lookup failed.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
            <RotateCw aria-hidden />
            Try again
          </Button>
        </Notice>
      )}

      {data && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="glass-inset space-y-4 rounded-xl p-3.5">
            <StatGrid>
              <Stat label="Wallet value" value={formatUsd(data.portfolio.totalUsdValue)} />
              <Stat
                label="SOL balance"
                value={`${data.portfolio.solBalance.toFixed(3)} SOL`}
                hint={`≈ ${formatUsd(data.portfolio.solUsdValue)}`}
              />
              <Stat label="Tokens held" value={data.portfolio.tokenCount} />
            </StatGrid>

            {data.portfolio.tokens.length > 0 && (
              <div>
                <p className="mb-2 text-xs text-muted-foreground">Largest holdings</p>
                <ul className="space-y-2">
                  {data.portfolio.tokens.map((token) => (
                    <li key={token.mint} className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <TokenLogo src={token.logoURI} symbol={token.symbol} size={18} />
                        <span className="truncate font-medium">{token.symbol}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatCompact(token.uiAmount)}
                        </span>
                      </span>
                      <span className="tabular-nums">{formatUsd(token.usdValue)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="glass-inset rounded-xl p-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs text-muted-foreground">Trading PnL, all tokens</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                Open positions{" "}
                <span className={cn("font-medium", toneText[pnlTone(data.unrealisedUsd)])}>
                  {formatSignedUsd(data.unrealisedUsd)}
                </span>
              </p>
            </div>
            <ul className="divide-y divide-foreground/[0.06]">
              {data.pnlWindows.map((w) => (
                <li key={w.windowLabel} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm">
                      {w.windowLabel}
                      {w.incomplete && (
                        <span className="ml-1.5 text-xs text-warning">partial history</span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-semibold tabular-nums",
                        w.trades > 0 ? toneText[pnlTone(w.realisedUsd)] : "text-muted-foreground"
                      )}
                    >
                      {w.trades > 0 ? formatSignedUsd(w.realisedUsd) : "No trades"}
                    </span>
                  </div>
                  {w.trades > 0 && (
                    <dl className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground tabular-nums">
                      <div className="flex gap-1">
                        <dt>Bought</dt>
                        <dd>{formatUsd(w.boughtUsd)}</dd>
                      </div>
                      <div className="flex gap-1">
                        <dt>Sold</dt>
                        <dd>{formatUsd(w.soldUsd)}</dd>
                      </div>
                      <div className="flex gap-1">
                        <dt>Trades</dt>
                        <dd>{w.trades.toLocaleString("en-US")}</dd>
                      </div>
                    </dl>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Realised profit on sells, against the average cost of the buys found. Reads the
              latest 1,000 transactions.
              {data.unmatchedSellUsd > 0 &&
                ` ${formatUsd(data.unmatchedSellUsd)} of sells had no matching buy in that history and are left out.`}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
