"use client";

import Image from "next/image";
import { ArrowUpRight, RotateCw } from "lucide-react";
import { HolderRow } from "@/components/holder-row";
import { HowItWorks } from "@/components/how-it-works";
import { Notice } from "@/components/notice";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useHolderOrigins, useTopHolders } from "@/hooks/use-top-holders";
import { useLaunchAnalysis } from "@/hooks/use-token-launch";

type TopHoldersProps = {
  mintAddress: string;
  currentPrice: number;
  totalSupply: number | null;
  creator: string | null;
};

export function TopHolders({ mintAddress, currentPrice, totalSupply, creator }: TopHoldersProps) {
  const { data: holders, isPending, isError, refetch, isFetching } = useTopHolders(mintAddress);
  const originsQuery = useHolderOrigins(mintAddress, Boolean(holders?.length));
  const origins = originsQuery.data;
  const { analysis: launch } = useLaunchAnalysis({ mintAddress, creator, totalSupply });

  // For each wallet, how many other top holders its funder also funded.
  const sharedFunderCounts = new Map<string, number>();
  for (const cluster of origins?.clusters ?? []) {
    for (const wallet of cluster.wallets) {
      sharedFunderCounts.set(wallet, cluster.wallets.length - 1);
    }
  }
  const clusteredWallets = sharedFunderCounts.size;

  const shown = holders?.slice(0, 10) ?? [];
  const topTenShare =
    totalSupply && totalSupply > 0 && shown.length > 0
      ? (shown.filter((h) => !h.isLP && !h.isProgram).reduce((sum, h) => sum + h.uiAmount, 0) /
          totalSupply) *
        100
      : null;

  return (
    <Panel
      title="Top 10 holders"
      description="Open a holder to see its entry, sells and PnL."
      aria-busy={isPending}
      actions={
        <Button variant="outline" size="sm" asChild className="glass-inset gap-2">
          <a
            href={`https://v2.bubblemaps.io/map?address=${mintAddress}&chain=solana&limit=80`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image src="/bubblemaps.png" alt="" width={16} height={16} className="rounded-full" />
            Bubblemaps
            <ArrowUpRight aria-hidden className="text-muted-foreground" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
      }
    >
      {isPending && (
        <ul className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i}>
              <Skeleton className="h-[60px] rounded-xl bg-foreground/[0.04]" />
            </li>
          ))}
        </ul>
      )}

      {isError && (
        <Notice tone="negative" title="Couldn't load holders">
          <p>The holder lookup failed. This can happen with very large or brand-new tokens.</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RotateCw aria-hidden className={isFetching ? "animate-spin" : undefined} />
            Try again
          </Button>
        </Notice>
      )}

      {holders && holders.length === 0 && (
        <Notice title="No holders found">This token has no accounts with a balance yet.</Notice>
      )}

      {holders && holders.length > 0 && (
        <p className="mb-3 text-sm text-muted-foreground" role="status">
          {topTenShare !== null && (
            <>
              <span className="font-medium text-foreground tabular-nums">
                {topTenShare.toFixed(1)}%
              </span>{" "}
              of supply is held by these wallets, not counting pools and programs.{" "}
            </>
          )}
          {originsQuery.isPending && "Checking where these wallets were funded from…"}
          {originsQuery.isError && "Couldn't check where these wallets were funded from."}
          {origins &&
            (clusteredWallets > 0
              ? `${clusteredWallets} of the top holders share a funding wallet with another top holder.`
              : origins.failedLookups > 0
                ? "No shared funding wallet among the wallets that could be checked."
                : "No two top holders share a funding wallet.")}
          {origins && origins.failedLookups > 0 && (
            <span className="text-warning">
              {" "}
              {origins.failedLookups} wallet{origins.failedLookups > 1 ? "s" : ""} couldn&apos;t be
              checked.
            </span>
          )}
        </p>
      )}

      {holders && holders.length > 0 && (
        <ol className="space-y-2">
          {shown.map((holder, i) => (
            <HolderRow
              key={holder.tokenAccount}
              holder={holder}
              origin={origins?.origins[holder.walletAddress]}
              sharedFunderCount={sharedFunderCounts.get(holder.walletAddress) ?? 0}
              isCreator={holder.walletAddress === creator}
              inLaunchGroup={launch?.groupedWallets.has(holder.walletAddress) ?? false}
              rank={i + 1}
              mintAddress={mintAddress}
              currentPrice={currentPrice}
              totalSupply={totalSupply}
            />
          ))}
        </ol>
      )}

      <HowItWorks>
        <p>
          The largest token accounts are read from the chain and matched to the wallets that own
          them. Known trading pools and other program accounts are labelled, since they aren&apos;t
          people.
        </p>
        <p>
          For each wallet with fewer than 1,000 transactions, the app looks up who paid for its
          first transaction, which is normally who funded it. Holders that share a funder are
          flagged. A shared funder can also be an exchange withdrawal wallet, so check it before
          drawing a conclusion. Busier, older wallets are skipped.
        </p>
        <p>
          A holder&apos;s entry and PnL come from every transaction that changed its balance of
          this token. Network fees and the rent for opening an account aren&apos;t counted as a
          payment, so tokens that were claimed or sent to a wallet read as transfers, not buys.
          Trades under about 0.003 SOL are read as transfers too.
        </p>
      </HowItWorks>
    </Panel>
  );
}
