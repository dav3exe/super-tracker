"use client";

import { ArrowUpRight, Boxes, ChevronDown, Cpu, Droplets, Eye, Hammer, Link2, Loader2, RotateCw, Sprout } from "lucide-react";
import { useMemo, useState } from "react";
import { CopyAddress } from "@/components/copy-address";
import { Notice } from "@/components/notice";
import { Stat, StatGrid, pnlTone } from "@/components/stat";
import { WalletOverviewPanel } from "@/components/wallet-overview-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useOlderTradeHistory, useTradeHistory } from "@/hooks/use-trade-history";
import {
  formatCompact,
  formatMarketCap,
  formatSignedPct,
  formatSignedUsd,
  formatTokenPrice,
  formatUsd,
} from "@/lib/format";
import { formatRelativeTime } from "@/lib/format-time";
import { summarizeTrades } from "@/lib/trades";
import { cn } from "@/lib/utils";
import type { Holder, WalletOrigin } from "@/types/holders";

// A wallet this young has done little besides receive and hold.
const NEW_WALLET_MAX_TXS = 25;

type HolderRowProps = {
  holder: Holder;
  /** Undefined while origins are loading or when the lookup failed. */
  origin: WalletOrigin | undefined;
  /** Other top holders funded by the same wallet. */
  sharedFunderCount: number;
  /** This wallet created the token. */
  isCreator: boolean;
  /** This wallet bought in a same-block group right after launch. */
  inLaunchGroup: boolean;
  rank: number;
  mintAddress: string;
  currentPrice: number;
  totalSupply: number | null;
};

const formatSupplyShare = (percent: number) =>
  `${percent > 0 && percent < 0.01 ? "<0.01" : percent.toFixed(2)}%`;

const formatTxDate = (timestamp: number) =>
  `${new Date(timestamp * 1000).toLocaleDateString()} (${formatRelativeTime(timestamp)})`;

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="mb-3 text-sm font-medium">{children}</h4>;
}

export function HolderRow({
  holder,
  origin,
  sharedFunderCount,
  isCreator,
  inLaunchGroup,
  rank,
  mintAddress,
  currentPrice,
  totalSupply,
}: HolderRowProps) {
  const [expanded, setExpanded] = useState(false);
  const [showAllSells, setShowAllSells] = useState(false);

  // Pools and program accounts aren't traders, so their history is never read.
  const isWallet = !holder.isLP && !holder.isProgram;

  const tradeArgs = { walletAddress: holder.walletAddress, mintAddress };
  const historyQuery = useTradeHistory({ ...tradeArgs, enabled: expanded && isWallet });
  const olderHistory = useOlderTradeHistory(tradeArgs);
  const history = historyQuery.data;

  const isLoadingOlder = olderHistory.isPending;
  const isScanning = expanded && isWallet && (historyQuery.isFetching || isLoadingOlder);
  const isPartial = Boolean(history?.nextCursor);

  const trade = useMemo(
    () =>
      history
        ? summarizeTrades(history.events, {
            currentBalance: holder.uiAmount,
            currentPrice,
            totalSupply,
          })
        : undefined,
    [history, holder.uiAmount, currentPrice, totalSupply]
  );

  const currentValue = holder.uiAmount * currentPrice;
  const supplyShare =
    totalSupply && totalSupply > 0 ? (holder.uiAmount / totalSupply) * 100 : null;
  const hasBuys = Boolean(trade && trade.tokensBought > 0);

  // Only a complete history with no purchase of any kind supports this label.
  // A failed or partial read says nothing about how the tokens arrived.
  const neverBought =
    expanded &&
    !isScanning &&
    isWallet &&
    trade !== undefined &&
    !isPartial &&
    trade.tokensBought === 0 &&
    trade.unpricedBuys === 0 &&
    trade.tokensTransferredIn > 0;

  const isNewWallet =
    isWallet && origin?.txCount != null && origin.txCount <= NEW_WALLET_MAX_TXS;
  const sharesFunder = isWallet && sharedFunderCount > 0;

  const visibleSells = trade ? (showAllSells ? trade.sells : trade.sells.slice(0, 3)) : [];

  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} asChild>
      <li
        className={cn(
          "glass-inset rounded-xl transition-colors",
          holder.isLP && "border-info/25 bg-info/[0.04]",
          neverBought && "border-warning/30 bg-warning/[0.04]"
        )}
      >
        <div className="flex items-center gap-2 p-3 sm:gap-3 sm:px-4">
          <span className="w-5 shrink-0 text-sm text-muted-foreground tabular-nums sm:w-6">{rank}</span>

          <div className="min-w-0 flex-1">
            <CopyAddress address={holder.walletAddress} />
          </div>

          {supplyShare !== null && (
            <div className="hidden shrink-0 text-right sm:block">
              <p className="text-sm tabular-nums">{formatCompact(holder.uiAmount)}</p>
              <p className="text-xs text-muted-foreground">tokens</p>
            </div>
          )}

          <div className="w-[4.5rem] shrink-0 text-right sm:w-24">
            <p className="text-sm font-semibold tabular-nums">
              {supplyShare !== null ? formatSupplyShare(supplyShare) : formatCompact(holder.uiAmount)}
            </p>
            <p className="truncate text-xs text-muted-foreground tabular-nums">
              {currentPrice > 0 ? formatUsd(currentValue) : "tokens"}
            </p>
          </div>

          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 gap-1 text-muted-foreground hover:text-foreground"
            >
              <span className="hidden sm:inline">{expanded ? "Hide" : "Details"}</span>
              <span className="sr-only sm:hidden">{expanded ? "Hide details" : "Show details"}</span>
              <ChevronDown
                aria-hidden
                className={cn("transition-transform duration-200", expanded && "rotate-180")}
              />
            </Button>
          </CollapsibleTrigger>
        </div>

        {(holder.isLP || holder.isProgram || isCreator || inLaunchGroup || sharesFunder || isNewWallet || neverBought) && (
          <div className="flex flex-wrap gap-1.5 px-3 pb-3 pl-10 sm:px-4 sm:pl-[3.25rem]">
            {holder.isLP && (
              <Badge variant="outline" className="border-info/30 bg-info/10 text-info">
                <Droplets aria-hidden />
                Liquidity pool
              </Badge>
            )}
            {holder.isProgram && (
              <Badge variant="outline" className="border-foreground/15 bg-foreground/5 text-muted-foreground">
                <Cpu aria-hidden />
                Program account
              </Badge>
            )}
            {isCreator && (
              <Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning">
                <Hammer aria-hidden />
                Token creator
              </Badge>
            )}
            {inLaunchGroup && (
              <Badge variant="outline" className="border-negative/30 bg-negative/10 text-negative">
                <Boxes aria-hidden />
                Bought in a same-block group at launch
              </Badge>
            )}
            {sharesFunder && (
              <Badge variant="outline" className="border-negative/30 bg-negative/10 text-negative">
                <Link2 aria-hidden />
                Same funder as {sharedFunderCount} other top holder{sharedFunderCount > 1 ? "s" : ""}
              </Badge>
            )}
            {isNewWallet && origin?.txCount != null && (
              <Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning">
                <Sprout aria-hidden />
                New wallet, {origin.txCount} transaction{origin.txCount > 1 ? "s" : ""}
              </Badge>
            )}
            {neverBought && (
              <Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning">
                <Eye aria-hidden />
                Received by transfer, never bought
              </Badge>
            )}
          </div>
        )}

        <CollapsibleContent className="space-y-5 border-t border-foreground/[0.06] p-3 sm:p-4">
          {isScanning && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {isLoadingOlder
                ? "Reading older history…"
                : "Reading this wallet's trades in the token…"}
            </p>
          )}

          {holder.isLP && (
            <Notice tone="info" icon={Droplets} title="This is the trading pool, not a holder">
              <p>
                The pool holds tokens so people can buy and sell. More tokens in the pool means
                deeper liquidity.
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-4 sm:max-w-xs">
                <Stat label="Tokens in pool" value={formatCompact(holder.uiAmount)} tone="info" />
                <Stat label="Pool value" value={formatUsd(currentValue)} tone="info" />
              </dl>
            </Notice>
          )}

          {holder.isProgram && (
            <Notice icon={Cpu} title="Held by an on-chain program, not a person">
              <p>
                This account belongs to a program such as a token locker, vesting contract or
                staking pool. It isn&apos;t one of the known trading pools, so check what it is on
                Solscan before reading anything into it.
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-4 sm:max-w-xs">
                <Stat label="Holding" value={formatCompact(holder.uiAmount)} />
                <Stat label="Value" value={formatUsd(currentValue)} />
              </dl>
            </Notice>
          )}

          {sharesFunder && origin?.funder && (
            <Notice tone="negative" icon={Link2} title="Funded by the same wallet as other top holders">
              <p>
                This wallet&apos;s first transaction was paid for by{" "}
                <CopyAddress address={origin.funder} className="align-baseline" />, which also funded{" "}
                {sharedFunderCount} other top holder{sharedFunderCount > 1 ? "s" : ""}. That can mean
                one person spreading a position across wallets. It can also be an exchange
                withdrawal wallet, so check the funder on Solscan.
              </p>
            </Notice>
          )}

          {!isScanning && historyQuery.isError && (
            <Notice tone="negative" title="Couldn't read this wallet's trades">
              <p>The lookup failed, so there is no entry or PnL to show yet.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => void historyQuery.refetch()}
              >
                <RotateCw aria-hidden />
                Try again
              </Button>
            </Notice>
          )}

          {!isScanning && trade && history?.nextCursor && (
            <Notice tone="warning" title="Only part of this wallet's history was read">
              <p>
                This wallet has moved the token more than 500 times. Older trades may be missing,
                so entry price and PnL can change.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 border-warning/40 text-warning hover:bg-warning/10 hover:text-warning"
                onClick={() => history.nextCursor && olderHistory.mutate(history.nextCursor)}
              >
                Load more history
              </Button>
            </Notice>
          )}

          {olderHistory.isError && !isScanning && (
            <Notice tone="negative" title="Couldn't load older history">
              The lookup stopped partway. Try loading more history again.
            </Notice>
          )}

          {!isScanning && neverBought && trade && (
            <Notice tone="warning" icon={Eye} title="Never bought on the open market">
              <p>
                Every token this wallet holds arrived by direct transfer, with nothing paid. That
                often means a team allocation, an airdrop, or a second wallet of someone who bought
                elsewhere.
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-4 sm:max-w-sm sm:grid-cols-3">
                <Stat label="Received" value={formatCompact(trade.tokensTransferredIn)} />
                <Stat label="Holding" value={formatCompact(holder.uiAmount)} />
                <Stat label="Value" value={formatUsd(currentValue)} />
                {trade.unmatchedSellUsd > 0 && (
                  <Stat
                    label="Sold for"
                    value={formatUsd(trade.unmatchedSellUsd)}
                    hint="Tokens it never paid for"
                    tone="negative"
                  />
                )}
              </dl>
            </Notice>
          )}

          {!isScanning && trade && !hasBuys && trade.unpricedBuys > 0 && (
            <Notice tone="info" title="Bought by swapping another token">
              This wallet got the token through {trade.unpricedBuys} swap
              {trade.unpricedBuys > 1 ? "s" : ""} from a token other than SOL, USDC or USDT. Those
              have no dollar price here, so there is no entry price or PnL.
            </Notice>
          )}

          {!isScanning && trade && hasBuys && (
            <>
              <section>
                <SectionHeading>Entry</SectionHeading>
                <StatGrid className="lg:grid-cols-5">
                  <Stat
                    label="Avg entry price"
                    value={`$${formatTokenPrice(trade.entryPriceUsd)}`}
                    hint={trade.firstBuy ? `First buy ${formatTxDate(trade.firstBuy.timestamp)}` : undefined}
                  />
                  <Stat
                    label="Entry market cap"
                    value={
                      trade.entryMarketCapUsd != null ? formatMarketCap(trade.entryMarketCapUsd) : "N/A"
                    }
                    hint="Averaged across all buys"
                  />
                  <Stat label="Tokens bought" value={formatCompact(trade.tokensBought)} />
                  <Stat
                    label="SOL spent"
                    value={trade.solSpent > 0 ? `${trade.solSpent.toFixed(4)} SOL` : "None"}
                    hint={trade.solSpent > 0 ? undefined : "Paid in a stablecoin"}
                  />
                  <Stat
                    label="USD spent"
                    value={formatUsd(trade.usdSpent)}
                    hint="At the SOL price on each buy's day"
                  />
                </StatGrid>
                {(trade.tokensTransferredIn > 0 || trade.unpricedBuys > 0) && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    {trade.tokensTransferredIn > 0 &&
                      `Also received ${formatCompact(trade.tokensTransferredIn)} by transfer. `}
                    {trade.unpricedBuys > 0 &&
                      `${trade.unpricedBuys} swap${trade.unpricedBuys > 1 ? "s" : ""} from other tokens aren't priced. `}
                    Neither is counted in the entry or PnL.
                  </p>
                )}
              </section>

              <section>
                <SectionHeading>Current position</SectionHeading>
                <StatGrid className="lg:grid-cols-5">
                  <Stat label="Tokens held" value={formatCompact(holder.uiAmount)} />
                  <Stat label="Current value" value={formatUsd(currentValue)} />
                  <Stat
                    label="Tokens sold"
                    value={trade.tokensSold > 0 ? formatCompact(trade.tokensSold) : "None"}
                    tone={trade.tokensSold > 0 ? "negative" : "muted"}
                  />
                  {trade.tokensSold > 0 && (
                    <Stat label="USD received" value={formatUsd(trade.usdReceived)} />
                  )}
                  {trade.tokensTransferredOut > 0 && (
                    <Stat
                      label="Sent out"
                      value={formatCompact(trade.tokensTransferredOut)}
                      hint="Transferred, not sold"
                    />
                  )}
                </StatGrid>
              </section>

              <section>
                <SectionHeading>Profit and loss on this token</SectionHeading>
                <StatGrid>
                  {trade.tokensSold > 0 && (
                    <Stat
                      label="Realised"
                      value={formatSignedUsd(trade.realisedUsd)}
                      hint={trade.realisedPct != null ? formatSignedPct(trade.realisedPct) : undefined}
                      tone={pnlTone(trade.realisedUsd)}
                    />
                  )}
                  <Stat
                    label="Unrealised"
                    value={trade.unrealisedUsd != null ? formatSignedUsd(trade.unrealisedUsd) : "N/A"}
                    hint={
                      trade.unrealisedPct != null
                        ? formatSignedPct(trade.unrealisedPct)
                        : "Bought tokens still held"
                    }
                    tone={pnlTone(trade.unrealisedUsd)}
                  />
                  <Stat
                    label="Total"
                    value={trade.totalUsd != null ? formatSignedUsd(trade.totalUsd) : "N/A"}
                    hint={trade.totalPct != null ? formatSignedPct(trade.totalPct) : "Realised + unrealised"}
                    tone={pnlTone(trade.totalUsd)}
                  />
                </StatGrid>
                {trade.unmatchedSellUsd > 0 && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    This wallet sold more than it bought. {formatUsd(trade.unmatchedSellUsd)} of its
                    sales were tokens that arrived by transfer, so that money is left out of the
                    PnL above.
                  </p>
                )}
              </section>
            </>
          )}

          {!isScanning && trade && trade.sells.length > 0 && (
            <section>
              <SectionHeading>
                Sells <span className="font-normal text-muted-foreground">({trade.sells.length})</span>
              </SectionHeading>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th scope="col" className="pb-2 font-normal">Date</th>
                      <th scope="col" className="pb-2 text-right font-normal">Tokens</th>
                      <th scope="col" className="pb-2 text-right font-normal">SOL</th>
                      <th scope="col" className="pb-2 text-right font-normal">USD</th>
                      <th scope="col" className="pb-2 text-right font-normal">
                        <span className="sr-only">Transaction</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-foreground/[0.06]">
                    {visibleSells.map((sell) => (
                      <tr key={sell.signature}>
                        <td className="py-2 text-muted-foreground">{formatTxDate(sell.timestamp)}</td>
                        <td className="py-2 text-right text-negative">{formatCompact(sell.tokenAmount)}</td>
                        <td className="py-2 text-right">
                          {sell.solAmount > 0 ? sell.solAmount.toFixed(4) : "–"}
                        </td>
                        <td className="py-2 text-right">{formatUsd(sell.usdValue)}</td>
                        <td className="py-2 text-right">
                          <a
                            href={`https://solscan.io/tx/${sell.signature}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-muted-foreground transition-colors hover:text-foreground"
                          >
                            Tx
                            <ArrowUpRight aria-hidden className="size-3.5" />
                            <span className="sr-only">(opens Solscan in a new tab)</span>
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {trade.sells.length > 3 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 text-muted-foreground"
                  onClick={() => setShowAllSells((s) => !s)}
                >
                  {showAllSells ? "Show fewer" : `Show all ${trade.sells.length} sells`}
                </Button>
              )}
            </section>
          )}

          {isWallet && (
            <WalletOverviewPanel walletAddress={holder.walletAddress} mintAddress={mintAddress} />
          )}
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}
