"use client";

import { ArrowUpRight, BadgeCheck } from "lucide-react";
import { useState } from "react";
import { CopyAddress } from "@/components/copy-address";
import { Stat } from "@/components/stat";
import { TokenLogo } from "@/components/token-logo";
import { formatCompact, formatSignedPct, formatTokenPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TokenOverview } from "@/types/token";

const formatAge = (seconds: number) => {
  const hours = seconds / 3600;
  if (hours < 1) return `${Math.max(Math.round(seconds / 60), 1)} min`;
  if (hours < 48) return `${hours.toFixed(1)} hrs`;
  const days = hours / 24;
  if (days < 60) return `${Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30)} months`;
  return `${(days / 365).toFixed(1)} years`;
};

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-6 items-center gap-0.5 text-muted-foreground transition-colors hover:text-foreground"
    >
      {children}
      <ArrowUpRight aria-hidden className="size-3.5" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

export function TokenSummary({ token }: { token: TokenOverview }) {
  // Read the clock once, so the age doesn't shift between renders.
  const [now] = useState(() => Math.floor(Date.now() / 1000));

  const day = token.stats["24h"];
  const volume24h = day ? day.buyVolume + day.sellVolume : null;
  const change24h = day?.priceChange ?? null;
  const changeClass = (change24h ?? 0) >= 0 ? "text-positive" : "text-negative";
  const { website, twitter, telegram } = token.socials;

  return (
    <section aria-label={`${token.name} overview`} className="glass space-y-5 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <TokenLogo key={token.logoURI} src={token.logoURI ?? undefined} symbol={token.symbol} size={48} />
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-x-2 text-xl font-semibold tracking-tight">
              <span className="truncate">{token.name}</span>
              <span className="text-sm font-medium text-muted-foreground">{token.symbol}</span>
              {token.isVerified && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-info">
                  <BadgeCheck aria-hidden className="size-4" />
                  Verified on Jupiter
                </span>
              )}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <CopyAddress address={token.address} chars={5} />
              <ExternalLink href={`https://solscan.io/token/${token.address}`}>Solscan</ExternalLink>
              {website && <ExternalLink href={website}>Website</ExternalLink>}
              {twitter && <ExternalLink href={twitter}>X</ExternalLink>}
              {telegram && <ExternalLink href={telegram}>Telegram</ExternalLink>}
            </div>
          </div>
        </div>

        <p className="flex flex-wrap items-baseline gap-x-3 sm:justify-end">
          <span className="sr-only">Price</span>
          <span className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
            ${formatTokenPrice(token.price)}
          </span>
          {change24h !== null && (
            <span className={cn("text-sm font-medium tabular-nums", changeClass)}>
              {formatSignedPct(change24h)}
              <span className="ml-1 font-normal text-muted-foreground">24h</span>
            </span>
          )}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
        <Stat
          label="Market cap"
          value={token.marketCap ? `$${formatCompact(token.marketCap)}` : "N/A"}
          size="md"
        />
        <Stat
          label="Liquidity"
          value={token.liquidity != null ? `$${formatCompact(token.liquidity)}` : "N/A"}
          size="md"
        />
        <Stat
          label="24h volume"
          value={volume24h !== null ? `$${formatCompact(volume24h)}` : "N/A"}
          hint={day ? `${(day.buys + day.sells).toLocaleString("en-US")} trades` : undefined}
          size="md"
        />
        <Stat
          label="Holders"
          value={token.holderCount !== null ? formatCompact(token.holderCount) : "N/A"}
          size="md"
        />
        <Stat
          label="Age"
          value={token.createdAt ? formatAge(Math.max(now - token.createdAt, 0)) : "Unknown"}
          hint={token.createdAt ? "Since its first pool" : undefined}
          size="md"
        />
      </dl>
    </section>
  );
}
