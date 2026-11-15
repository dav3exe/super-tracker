"use client";

import { useState } from "react";
import type { Tone } from "@/components/stat";
import { useLaunchAnalysis, useLiquidityLock } from "@/hooks/use-token-launch";
import { scoreOrganicMarket } from "@/lib/organic-score";
import { buildSafetyChecks, summarizeSafetyChecks } from "@/lib/safety-checks";
import { cn } from "@/lib/utils";
import type { TokenOverview } from "@/types/token";

/** Ids of the panels the summary links to. */
export const SECTION_IDS = {
  safety: "safety-checks",
  score: "organic-score",
  launch: "launch-buys",
} as const;

const toneClass: Record<Tone, string> = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  positive: "text-positive",
  negative: "text-negative",
  warning: "text-warning",
  info: "text-info",
};

type Finding = { href: string; label: string; value: string; tone: Tone; detail: string };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * The three findings a trader wants before scrolling: is anything unsafe,
 * does the trading look real, and did wallets buy together at launch. Each
 * links to the panel with the detail. It reuses those panels' queries, so it
 * costs no extra requests.
 */
export function TokenVerdict({ token }: { token: TokenOverview }) {
  const [now] = useState(() => Math.floor(Date.now() / 1000));

  const lockQuery = useLiquidityLock(token.address);
  const checks = buildSafetyChecks(token, { lock: lockQuery.data, isPending: lockQuery.isPending });
  const risks = checks.filter((c) => c.status === "bad").length;
  const cautions = checks.filter((c) => c.status === "caution").length;

  const score = scoreOrganicMarket(token, now);
  const launch = useLaunchAnalysis({
    mintAddress: token.address,
    creator: token.dev,
    totalSupply: token.totalSupply,
  });

  const safety: Finding = {
    href: `#${SECTION_IDS.safety}`,
    label: "Safety checks",
    value:
      risks > 0 ? plural(risks, "risk") : cautions > 0 ? plural(cautions, "caution") : "No risks found",
    tone: risks > 0 ? "negative" : cautions > 0 ? "warning" : "positive",
    // Name what was flagged; the count is already the headline.
    detail:
      risks > 0 || cautions > 0
        ? checks
            .filter((c) => c.status === (risks > 0 ? "bad" : "caution"))
            .map((c) => c.label)
            .join(", ")
        : summarizeSafetyChecks(checks),
  };

  const trading: Finding =
    score.status === "scored"
      ? {
          href: `#${SECTION_IDS.score}`,
          label: "Organic score",
          value: `${score.score} / 100`,
          tone:
            score.label === "Highly Organic"
              ? "positive"
              : score.label === "Mixed Signals"
                ? "warning"
                : "negative",
          detail: `${score.label}, from the last ${score.window}`,
        }
      : {
          href: `#${SECTION_IDS.score}`,
          label: "Organic score",
          value: "Not scored",
          tone: "muted",
          detail: "Too little trading to judge",
        };

  const groupedShare = launch.analysis?.groupedShare ?? 0;
  const groupedWallets = launch.analysis?.groupedWallets.size ?? 0;
  const launchBase = { href: `#${SECTION_IDS.launch}`, label: "Launch buys" };
  const launchFinding: Finding = launch.query.isPending
    ? { ...launchBase, value: "Checking…", tone: "muted", detail: "Reading the first transactions" }
    : !launch.analysis
      ? { ...launchBase, value: "Couldn't check", tone: "muted", detail: "The launch lookup failed" }
      : groupedWallets === 0
        ? { ...launchBase, value: "No groups found", tone: "default", detail: "No wallets bought in the same block" }
        : {
            ...launchBase,
            value:
              launch.analysis.groupedShare === null
                ? plural(groupedWallets, "wallet")
                : `${groupedShare < 0.01 ? "<0.01" : groupedShare.toFixed(2)}% of supply`,
            tone: groupedShare >= 5 ? "negative" : groupedShare >= 1 ? "warning" : "default",
            detail: `${plural(groupedWallets, "wallet")} bought in the same block`,
          };

  return (
    <nav
      aria-label="Summary of checks"
      className="glass grid divide-y divide-foreground/[0.06] overflow-hidden rounded-2xl sm:grid-cols-3 sm:divide-x sm:divide-y-0"
    >
      {[safety, trading, launchFinding].map((finding) => (
        <a
          key={finding.label}
          href={finding.href}
          className="block p-4 transition-colors hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.05] focus-visible:outline-none sm:px-5"
        >
          <span className="block text-xs text-muted-foreground">{finding.label}</span>
          <span className={cn("mt-0.5 block text-lg font-semibold tabular-nums", toneClass[finding.tone])}>
            {finding.value}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">{finding.detail}</span>
        </a>
      ))}
    </nav>
  );
}
