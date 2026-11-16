"use client";

import { RotateCw } from "lucide-react";
import { CopyAddress } from "@/components/copy-address";
import { HowItWorks } from "@/components/how-it-works";
import { Notice } from "@/components/notice";
import { Panel } from "@/components/panel";
import { Stat, StatGrid } from "@/components/stat";
import { Button } from "@/components/ui/button";
import { SECTION_IDS } from "@/components/token-verdict";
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
        <p className="text-right text-sm tabular-nums">
          <span className="font-semibold">{formatShare(group.supplyShare)}</span>
          <span className="ml-1.5 text-xs text-muted-foreground">of supply</span>
          <span className="block text-xs text-muted-foreground">
            {formatCompact(group.tokens)} tokens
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
      id={SECTION_IDS.launch}
      className="scroll-mt-4"
      title="Launch buys"
      description="Wallets that bought in the same block right after launch."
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

      {history && history.buys.length === 0 && (
        <Notice title="Launch buying can't be read for this token">
          {read === 0
            ? "No transactions were found for this token."
            : `None of its first ${read} transactions is a purchase. That is usual for a token that was created and handed out before it started trading, so there is no launch buying here to check.`}
        </Notice>
      )}

      {history && history.buys.length > 0 && analysis && (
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
              None of the buys in the first {read} transactions shared a block in a way that
              suggests a bundle.
            </Notice>
          ) : (
            <ul className="space-y-2">
              {analysis.groups.map((group) => (
                <GroupRow key={group.blocksAfterLaunch} group={group} />
              ))}
            </ul>
          )}

        </div>
      )}

      <HowItWorks>
        <p>
          A block lasts about 0.4 seconds. Several separate buys landing in one block this early
          takes coordination, usually one person sending a bundle of transactions.
        </p>
        <p>
          A buy is a wallet that signed a transaction, paid SOL or a stablecoin and ended with more
          of the token. Tokens that were minted, claimed or sent for free don&apos;t count. A group is
          any wallet other than the creator buying in the block the token was created in, or three
          or more wallets buying in the same later block. Tiny dust buys are ignored.
        </p>
        <p>
          {history?.reachedEnd
            ? `This token has only ${read} transactions, and all were read.`
            : "Only the token's first 100 transactions are read, so groups that formed later aren't shown."}{" "}
          It shows what was bought then, not what those wallets hold now. Top holders that were in
          a group are marked in the list below.
        </p>
      </HowItWorks>
    </Panel>
  );
}
