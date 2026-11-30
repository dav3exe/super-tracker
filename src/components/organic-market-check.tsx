"use client";

import { useState } from "react";
import { HowItWorks } from "@/components/how-it-works";
import { Notice } from "@/components/notice";
import { Panel } from "@/components/panel";
import { scoreOrganicMarket, type OrganicSignal } from "@/lib/organic-score";
import { SECTION_IDS } from "@/components/token-verdict";
import { cn } from "@/lib/utils";
import type { TokenOverview } from "@/types/token";

const DESCRIPTION = "How real the recent trading looks.";
const PANEL = { id: SECTION_IDS.score, className: "scroll-mt-4", title: "Organic market score", description: DESCRIPTION };

const METHOD = (
  <HowItWorks>
    <p>
      Four signals, 25 points each: how many wallets are trading, whether buys and sells are
      balanced, whether volume is arriving steadily, and whether volume is believable for the size
      of the pool.
    </p>
    <p>
      The score reads the longest window the token has fully traded through. A signal that
      can&apos;t be measured is left out, and a token with almost no trading isn&apos;t scored.
    </p>
    <p>
      These are rules of thumb, not tested against known manipulated tokens. Use the score as a
      reason to look closer.
    </p>
  </HowItWorks>
);

function SignalRow({ signal }: { signal: OrganicSignal }) {
  const unavailable = signal.points === null;
  const points = signal.points ?? 0;

  return (
    <li className={cn("space-y-2 py-3", unavailable && "opacity-60")}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{signal.label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          <span className="text-sm font-semibold text-foreground">{unavailable ? "–" : points}</span>
          {" / "}
          {signal.maxPoints}
        </span>
      </div>
      <div
        role="meter"
        aria-label={`${signal.label} score`}
        aria-valuemin={0}
        aria-valuemax={signal.maxPoints}
        aria-valuenow={points}
        aria-valuetext={unavailable ? "Not measured" : `${points} out of ${signal.maxPoints}`}
        className="h-1 overflow-hidden rounded-full bg-foreground/[0.07]"
      >
        <div
          className="h-full rounded-full bg-primary/80"
          style={{ width: `${(points / signal.maxPoints) * 100}%` }}
        />
      </div>
      <p className="text-sm text-foreground/85">{signal.value}</p>
      <p className="text-xs text-muted-foreground">{signal.hint}</p>
    </li>
  );
}

const formatAge = (ageHours: number | null) => {
  if (ageHours === null) return null;
  if (ageHours < 1) return `${Math.max(Math.round(ageHours * 60), 1)} min`;
  if (ageHours < 48) return `${ageHours.toFixed(1)} hrs`;
  return `${Math.round(ageHours / 24).toLocaleString("en-US")} days`;
};

function ReliabilityNote({ ageHours, window }: { ageHours: number | null; window: string }) {
  if (ageHours === null) {
    return (
      <Notice title="Token age unknown">
        The score reads the last hour of trading. Without the token&apos;s age we can&apos;t say how
        much history that leaves out.
      </Notice>
    );
  }
  if (ageHours < 1) {
    return (
      <Notice tone="warning" title="Very new token: treat the score with caution">
        Only a few minutes of trading exist, so the score reads the last {window}. Check again
        once the token is an hour old.
      </Notice>
    );
  }
  if (ageHours < 24) {
    return (
      <Notice tone="info" title="Young token">
        The score reads the last {window}, the longest window this token has fully traded through.
        It settles after a full day.
      </Notice>
    );
  }
  return null;
}

const verdictStyle = {
  "Highly Organic": { text: "text-positive", bar: "bg-positive" },
  "Mixed Signals": { text: "text-warning", bar: "bg-warning" },
  "Likely Inorganic": { text: "text-negative", bar: "bg-negative" },
} as const;

export function OrganicMarketCheck({ token }: { token: TokenOverview }) {
  // Read the clock once, so the token's age doesn't shift between renders.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const result = scoreOrganicMarket(token, now);
  const age = formatAge(result.ageHours);

  const jupiterOpinion = token.jupiterOrganicScore !== null && (
    <p className="mt-3 text-xs text-muted-foreground">
      Second opinion: Jupiter rates this token{" "}
      <span className="font-medium text-foreground tabular-nums">
        {Math.round(token.jupiterOrganicScore)} / 100
      </span>
      {token.jupiterOrganicLabel && ` (${token.jupiterOrganicLabel})`} with its own method.
    </p>
  );

  if (result.status === "insufficient") {
    return (
      <Panel {...PANEL}>
        <Notice title="Not enough trading to score">{result.reason}</Notice>
        {jupiterOpinion}
        {METHOD}
      </Panel>
    );
  }

  const style = verdictStyle[result.label];

  return (
    <Panel {...PANEL}>
      <div className="glass-inset rounded-xl p-4">
        <div className="flex items-end justify-between gap-4">
          <p className="tabular-nums">
            <span className="text-5xl font-semibold tracking-tight">{result.score}</span>
            <span className="ml-1 text-base text-muted-foreground">/ 100</span>
          </p>
          <p className={cn("pb-1.5 text-right text-sm font-semibold", style.text)}>{result.label}</p>
        </div>
        <div
          role="meter"
          aria-label="Organic market score"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={result.score}
          aria-valuetext={`${result.score} out of 100, ${result.label}`}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]"
        >
          <div
            className={cn("h-full rounded-full transition-[width] duration-500", style.bar)}
            style={{ width: `${result.score}%` }}
          />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Token age</dt>
            <dd className="mt-0.5 tabular-nums">
              {age ?? <span className="text-warning">Unknown</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Trading window read</dt>
            <dd className="mt-0.5">Last {result.window}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-3 space-y-2 empty:hidden">
        <ReliabilityNote ageHours={result.ageHours} window={result.window} />
      </div>

      <h3 className="mt-5 text-sm font-medium text-muted-foreground">How the score is built</h3>
      <ul className="divide-y divide-foreground/[0.06]">
        {result.signals.map((signal) => (
          <SignalRow key={signal.key} signal={signal} />
        ))}
      </ul>

      {jupiterOpinion}
      {METHOD}
    </Panel>
  );
}
