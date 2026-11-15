"use client";

import { RotateCw } from "lucide-react";
import { CopyAddress } from "@/components/copy-address";
import { Notice } from "@/components/notice";
import { Panel } from "@/components/panel";
import { Stat, StatGrid } from "@/components/stat";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLaunchAnalysis } from "@/hooks/use-token-launch";
import { formatCompact } from "@/lib/format";
import type { LaunchGroup } from "@/lib/launch";
import type { TokenOverview } from "@/types/token";

const formatShare = (percent: number | null) =>
  percent === null ? "N/A" : `${percent > 0 && percent < 0.01 ? "<0.01" : percent.toFixed(2)}%`;

const blockLabel = (blocks: number) =>
  blocks === 0 ? "In the creation block" : `${blocks.toLocaleString("en-US")} blocks after launch`;

function GroupRow({ group }: { group: LaunchGroup }) {
  return (
    <li className="glass-inset rounded-xl p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium">
          {blockLabel(group.blocksAfterLaunch)}
          <span className="ml-2 font-normal text-muted-foreground">
            {group.buyers.length} wallet{group.buyers.length > 1 ? "s" : ""}
          </span>
        </p>
        <p className="text-sm tabular-nums">
          <span className="font-semibold">{formatShare(group.supplyShare)}</span>
          <span className="ml-1.5 text-xs text-muted-foreground">
            of supply · {formatCompact(group.tokens)} tokens
          </span>
        </p>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {group.buyers.map((buyer) => (
          <li key={buyer.wallet} className="flex items-baseline gap-1.5">
            <CopyAddress address={buyer.wallet} />
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatCompact(buyer.tokens)}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Who bought in the token's first transactions, and whether wallets did it together. */
export function LaunchBuys({ token }: { token: TokenOverview }) {
  const { query, history, analysis } = useLaunchAnalysis({
    mintAddress: token.address,
    creator: token.dev,
    totalSupply: token.totalSupply,
  });

  const read = history?.transactionsRead ?? 0;

  return (
    <Panel
      title="Launch buys"
      description="Wallets that bought in the same block in the token's first 100 transactions. That takes coordination, usually one person sending a bundle."
      aria-busy={query.isPending}
    >
      {query.isPending && (
        <div className="space-y-2">
          <Skeleton className="h-12 rounded-xl bg-foreground/[0.04]" />
          <Skeleton className="h-16 rounded-xl bg-foreground/[0.04]" />
        </div>
      )}

      {query.isError && (
        <Notice tone="negative" title="Couldn't read the launch">
          <p>The lookup of the token&apos;s first transactions failed.</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RotateCw aria-hidden className={query.isFetching ? "animate-spin" : undefined} />
            Try again
          </Button>
        </Notice>
      )}

      {history && analysis && (
        <div className="space-y-4">
          <StatGrid>
            <Stat
              label="Creator's own buy"
              value={analysis.creatorTokens > 0 ? formatShare(analysis.creatorShare) : "None"}
              hint={
                analysis.creatorTokens > 0
                  ? `${formatCompact(analysis.creatorTokens)} tokens`
                  : token.dev
                    ? "In the transactions read"
                    : "Creator wallet unknown"
              }
            />
            <Stat
              label="Wallets in same-block groups"
              value={analysis.groupedWallets.size}
            />
            <Stat
              label="Supply those groups bought"
              value={analysis.groups.length > 0 ? formatShare(analysis.groupedShare) : "None"}
              tone={
                (analysis.groupedShare ?? 0) >= 5
                  ? "negative"
                  : (analysis.groupedShare ?? 0) >= 1
                    ? "warning"
                    : "default"
              }
              hint={
                analysis.groups.length === 0
                  ? undefined
                  : (analysis.groupedShare ?? 0) >= 5
                    ? "A large share for coordinated wallets"
                    : (analysis.groupedShare ?? 0) >= 1
                      ? "Worth a look"
                      : "A small share"
              }
            />
          </StatGrid>

          {analysis.groups.length === 0 ? (
            <Notice title="No same-block groups found">
              {read === 0
                ? "No transactions were found for this token."
                : `None of the buys in the first ${read} transactions shared a block in a way that suggests a bundle.`}
            </Notice>
          ) : (
            <ul className="space-y-2">
              {analysis.groups.map((group) => (
                <GroupRow key={group.blocksAfterLaunch} group={group} />
              ))}
            </ul>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            {history.reachedEnd
              ? `This token has only ${read} transactions, and all were read.`
              : `Only the first ${read} transactions are read. Groups that formed later aren't shown.`}{" "}
            This shows what was bought then, not what those wallets hold now. Holders below that
            were part of a group are marked.
          </p>
        </div>
      )}
    </Panel>
  );
}
