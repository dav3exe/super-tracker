import type { LiquidityLock } from "@/types/launch";
import type { TokenOverview } from "@/types/token";

export type CheckStatus = "bad" | "caution" | "unknown" | "loading" | "good";

export interface SafetyCheck {
  label: string;
  status: CheckStatus;
  detail: string;
}

export type LockState = { lock: LiquidityLock | undefined; isPending: boolean };

// A pool this small can't absorb an ordinary trade, whatever its share of market cap.
const LIQUIDITY_RISK_USD = 5_000;
const LIQUIDITY_CAUTION_USD = 25_000;
// A pool this large absorbs ordinary trades whatever the market cap is. Its
// share of market cap is always small for a big token, so it isn't judged on that.
const LIQUIDITY_DEEP_USD = 1_000_000;

/** Worst first, so a risk is never below a pass. */
const SEVERITY: Record<CheckStatus, number> = { bad: 0, caution: 1, unknown: 2, loading: 3, good: 4 };

const pct = (value: number) => `${value < 0.01 && value > 0 ? "<0.01" : value.toFixed(2)}%`;
const usd = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

const NOT_REPORTED = "The data source didn't report this.";

const authorityCheck = (
  disabled: boolean | null,
  label: string,
  good: string,
  bad: string
): SafetyCheck => ({
  label,
  status: disabled === null ? "unknown" : disabled ? "good" : "bad",
  detail: disabled === null ? NOT_REPORTED : disabled ? good : bad,
});

const liquidityDepthCheck = (liquidity: number, marketCap: number | null): SafetyCheck => {
  const label = "Liquidity depth";
  const depth = marketCap && marketCap > 0 ? (liquidity / marketCap) * 100 : null;
  const size = depth === null ? usd(liquidity) : `${usd(liquidity)}, ${pct(depth)} of market cap`;

  if (liquidity < LIQUIDITY_RISK_USD) {
    return {
      label,
      status: "bad",
      detail: `Only ${usd(liquidity)} in the pool. A small trade moves the price, and a sizeable holding can't be sold.`,
    };
  }
  if (liquidity >= LIQUIDITY_DEEP_USD) {
    return { label, status: "good", detail: `${size}. Deep enough for ordinary trades.` };
  }
  if (depth !== null && depth < 1) {
    return {
      label,
      status: "bad",
      detail: `${size}. Very thin for this market cap, so a sizeable position is hard to exit.`,
    };
  }
  if (liquidity < LIQUIDITY_CAUTION_USD || (depth !== null && depth < 3)) {
    return {
      label,
      status: "caution",
      detail: `${size}. On the thin side: larger trades will move the price.`,
    };
  }
  return { label, status: "good", detail: `${size}. Deep enough for ordinary trades.` };
};

const liquidityLockCheck = ({ lock, isPending }: LockState): SafetyCheck => {
  const label = "Liquidity lock";
  if (isPending) return { label, status: "loading", detail: "Checking whether the pool's liquidity is locked…" };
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

/**
 * The on-chain facts a trader would otherwise look up on a rug-check site,
 * sorted worst first. Thresholds are rules of thumb, chosen to prompt a
 * closer look rather than to give a verdict.
 */
export const buildSafetyChecks = (token: TokenOverview, lockState: LockState): SafetyCheck[] => {
  const { audit } = token;

  const checks: SafetyCheck[] = [
    authorityCheck(
      audit.mintAuthorityDisabled,
      "Mint authority",
      "Revoked. No one can create more tokens.",
      "Active. The creator can mint more tokens and dilute holders."
    ),
    authorityCheck(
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
      top === null ? NOT_REPORTED : `The largest holders own ${pct(top)} of the supply, as reported by Jupiter.`,
  });

  const dev = audit.devBalancePercentage;
  checks.push({
    label: "Creator's holding",
    status: dev === null ? "unknown" : dev > 10 ? "bad" : dev > 3 ? "caution" : "good",
    detail:
      dev === null
        ? NOT_REPORTED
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
        ? NOT_REPORTED
        : mints <= 1
          ? "This is the only token this creator wallet has launched."
          : `This creator wallet has launched ${mints.toLocaleString("en-US")} tokens.`,
  });

  checks.push(
    token.liquidity === null
      ? { label: "Liquidity depth", status: "unknown", detail: NOT_REPORTED }
      : liquidityDepthCheck(token.liquidity, token.marketCap)
  );
  checks.push(liquidityLockCheck(lockState));

  // Array.prototype.sort is stable, so checks of equal severity keep this order.
  return checks.sort((a, b) => SEVERITY[a.status] - SEVERITY[b.status]);
};

const SUMMARY_NAMES: [CheckStatus, singular: string, plural: string][] = [
  ["bad", "risk", "risks"],
  ["caution", "caution", "cautions"],
  ["unknown", "unknown", "unknown"],
  ["good", "good", "good"],
];

/** "1 risk, 2 cautions, 4 good". Checks still loading aren't counted yet. */
export const summarizeSafetyChecks = (checks: SafetyCheck[]): string =>
  SUMMARY_NAMES.map(([status, singular, plural]) => {
    const count = checks.filter((c) => c.status === status).length;
    return count > 0 ? `${count} ${count === 1 ? singular : plural}` : null;
  })
    .filter((part) => part !== null)
    .join(", ");

export interface SafetyVerdict {
  value: string;
  tone: "negative" | "warning" | "positive" | "default" | "muted";
  detail: string;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The one-line headline for the checks. "No risks found" is only said when
 * every check gave an answer: a check that failed or is still loading is not
 * a pass, and a trader would read a green headline as one.
 */
export const summarizeSafetyVerdict = (checks: SafetyCheck[]): SafetyVerdict => {
  const withStatus = (status: CheckStatus) => checks.filter((c) => c.status === status);
  const labels = (list: SafetyCheck[]) => list.map((c) => c.label).join(", ");

  const bad = withStatus("bad");
  if (bad.length > 0) return { value: count(bad.length, "risk"), tone: "negative", detail: labels(bad) };

  const cautions = withStatus("caution");
  if (cautions.length > 0) {
    return { value: count(cautions.length, "caution"), tone: "warning", detail: labels(cautions) };
  }

  if (withStatus("loading").length > 0) {
    return { value: "Checking…", tone: "muted", detail: "Still reading some checks" };
  }

  const good = withStatus("good");
  const unknown = withStatus("unknown");
  if (good.length === 0) {
    return { value: "Couldn't check", tone: "muted", detail: "None of the checks returned an answer" };
  }
  if (unknown.length > 0) {
    return {
      value: `No risks in ${good.length} of ${checks.length} checks`,
      tone: "default",
      detail: `Not checked: ${labels(unknown)}`,
    };
  }
  return { value: "No risks found", tone: "positive", detail: summarizeSafetyChecks(checks) };
};
