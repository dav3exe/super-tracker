"use client";

import { CircleAlert, CircleCheck, CircleHelp, TriangleAlert, type LucideIcon } from "lucide-react";
import { Panel } from "@/components/panel";
import { useLiquidityLock } from "@/hooks/use-token-launch";
import { cn } from "@/lib/utils";
import type { LiquidityLock } from "@/types/launch";
import type { TokenOverview } from "@/types/token";

type CheckStatus = "good" | "caution" | "bad" | "unknown";

type Check = {
  label: string;
  status: CheckStatus;
  detail: string;
};

// The icon shape and the wording carry the status, not only the colour.
const statusStyle: Record<CheckStatus, { icon: LucideIcon; className: string; name: string }> = {
  good: { icon: CircleCheck, className: "text-positive", name: "Good" },
  caution: { icon: TriangleAlert, className: "text-warning", name: "Caution" },
  bad: { icon: CircleAlert, className: "text-negative", name: "Risk" },
  unknown: { icon: CircleHelp, className: "text-muted-foreground", name: "Unknown" },
};

const pct = (value: number) => `${value < 0.01 && value > 0 ? "<0.01" : value.toFixed(2)}%`;

type LockState = { lock: LiquidityLock | undefined; isPending: boolean };

const liquidityLockCheck = ({ lock, isPending }: LockState): Check => {
  const label = "Liquidity lock";
  if (isPending) return { label, status: "unknown", detail: "Checking…" };
  if (!lock) return { label, status: "unknown", detail: "The lock lookup failed, so this isn't known." };

  if (lock.status === "unmeasurable") {
    return {
      label,
      status: "unknown",
      detail:
        lock.reason === "concentrated"
          ? "Most liquidity is in concentrated pools, which have no LP tokens to lock or burn. Check the largest positions instead."
          : "No pools were found to check.",
    };
  }

  const locked = lock.lockedPct;
  return {
    label,
    status: locked >= 95 ? "good" : locked >= 50 ? "caution" : "bad",
    detail:
      locked >= 99.5
        ? "All of the pool's LP tokens are locked or burned, so the liquidity can't be pulled."
        : `${locked.toFixed(1)}% of the pool's LP tokens are locked or burned. The rest can be withdrawn by whoever holds it.`,
  };
};

/** Thresholds are rules of thumb, chosen to prompt a closer look rather than to give a verdict. */
const buildChecks = (token: TokenOverview, lockState: LockState): Check[] => {
  const { audit } = token;
  const unknown = "The data source didn't report this.";

  const authority = (
    disabled: boolean | null,
    label: string,
    good: string,
    bad: string
  ): Check => ({
    label,
    status: disabled === null ? "unknown" : disabled ? "good" : "bad",
    detail: disabled === null ? unknown : disabled ? good : bad,
  });

  const checks: Check[] = [
    authority(
      audit.mintAuthorityDisabled,
      "Mint authority",
      "Revoked. No one can create more tokens.",
      "Active. The creator can mint more tokens and dilute holders."
    ),
    authority(
      audit.freezeAuthorityDisabled,
      "Freeze authority",
      "Revoked. No one can freeze a wallet's tokens.",
      "Active. The creator can freeze wallets so they can't sell."
    ),
  ];

  const top = audit.topHoldersPercentage;
  checks.push({
    label: "Largest holders",
    status: top === null ? "unknown" : top > 50 ? "bad" : top > 25 ? "caution" : "good",
    detail:
      top === null ? unknown : `The largest holders own ${pct(top)} of the supply, as reported by Jupiter.`,
  });

  const dev = audit.devBalancePercentage;
  checks.push({
    label: "Creator's holding",
    status: dev === null ? "unknown" : dev > 10 ? "bad" : dev > 3 ? "caution" : "good",
    detail:
      dev === null
        ? unknown
        : dev === 0
          ? "The creator wallet holds none of the supply."
          : `The creator wallet holds ${pct(dev)} of the supply.`,
  });

  const mints = audit.devMints;
  checks.push({
    label: "Creator's history",
    status: mints === null ? "unknown" : mints > 10 ? "bad" : mints > 3 ? "caution" : "good",
    detail:
      mints === null
        ? unknown
        : mints <= 1
          ? "This is the only token this creator wallet has launched."
          : `This creator wallet has launched ${mints.toLocaleString("en-US")} tokens.`,
  });

  if (token.liquidity !== null && token.marketCap) {
    const depth = (token.liquidity / token.marketCap) * 100;
    checks.push({
      label: "Liquidity depth",
      status: depth < 1 ? "bad" : depth < 3 ? "caution" : "good",
      detail: `Liquidity is ${pct(depth)} of market cap. Thin liquidity makes the price easy to move and hard to exit.`,
    });
  }

  checks.push(liquidityLockCheck(lockState));

  return checks;
};

/** The on-chain facts a trader would otherwise check on a separate rug-check site. */
export function TokenSafety({ token }: { token: TokenOverview }) {
  const lockQuery = useLiquidityLock(token.address);
  const checks = buildChecks(token, { lock: lockQuery.data, isPending: lockQuery.isPending });

  return (
    <Panel
      title="Safety checks"
      description="Who controls the token, how concentrated it is, and whether its liquidity can be pulled."
    >
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {checks.map((check) => {
          const style = statusStyle[check.status];
          const Icon = style.icon;
          return (
            <li key={check.label} className="glass-inset flex gap-3 rounded-xl p-3">
              <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", style.className)} />
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {check.label}
                  <span className={cn("ml-2 text-xs font-medium", style.className)}>{style.name}</span>
                </p>
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{check.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
