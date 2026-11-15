"use client";

import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Loader2,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/panel";
import { useLiquidityLock } from "@/hooks/use-token-launch";
import { buildSafetyChecks, summarizeSafetyChecks, type CheckStatus } from "@/lib/safety-checks";
import { HowItWorks } from "@/components/how-it-works";
import { SECTION_IDS } from "@/components/token-verdict";
import { cn } from "@/lib/utils";
import type { TokenOverview } from "@/types/token";

// The icon shape and the wording carry the status, not only the colour.
const statusStyle: Record<CheckStatus, { icon: LucideIcon; className: string; name: string }> = {
  bad: { icon: CircleAlert, className: "text-negative", name: "Risk" },
  caution: { icon: TriangleAlert, className: "text-warning", name: "Caution" },
  unknown: { icon: CircleHelp, className: "text-muted-foreground", name: "Unknown" },
  loading: { icon: Loader2, className: "text-muted-foreground", name: "Checking" },
  good: { icon: CircleCheck, className: "text-positive", name: "Good" },
};

/** Who controls the token, how concentrated it is, and whether its liquidity can be pulled. */
export function TokenSafety({ token }: { token: TokenOverview }) {
  const lockQuery = useLiquidityLock(token.address);
  const checks = buildSafetyChecks(token, { lock: lockQuery.data, isPending: lockQuery.isPending });

  return (
    <Panel
      id={SECTION_IDS.safety}
      className="scroll-mt-4"
      title="Safety checks"
      description="Who controls the token, how concentrated it is, and whether its liquidity can be pulled."
      actions={
        <p className="text-sm font-medium tabular-nums" role="status">
          {summarizeSafetyChecks(checks)}
        </p>
      }
    >
      <ul className="divide-y divide-foreground/[0.06]">
        {checks.map((check) => {
          const style = statusStyle[check.status];
          const Icon = style.icon;
          return (
            <li
              key={check.label}
              className="grid gap-x-4 gap-y-0.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[13.5rem_minmax(0,1fr)]"
            >
              <p className="flex items-center gap-2 text-sm font-medium">
                <Icon
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0",
                    style.className,
                    check.status === "loading" && "animate-spin"
                  )}
                />
                {check.label}
                <span className={cn("text-xs", style.className)}>{style.name}</span>
              </p>
              <p className="pl-6 text-sm leading-relaxed text-muted-foreground sm:pl-0">
                {check.detail}
              </p>
            </li>
          );
        })}
      </ul>

      <HowItWorks>
        <p>
          Authorities, holder concentration and the creator&apos;s record come from Jupiter. The
          liquidity lock comes from RugCheck and only covers pools that issue LP tokens.
        </p>
        <p>
          The lines between good, caution and risk are rules of thumb. A pass here doesn&apos;t make
          a token safe; a risk is a reason to look closer before buying.
        </p>
      </HowItWorks>
    </Panel>
  );
}
