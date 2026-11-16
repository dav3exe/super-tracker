import { describe, expect, it } from "vitest";
import {
  buildSafetyChecks,
  summarizeSafetyChecks,
  summarizeSafetyVerdict,
  type LockState,
} from "@/lib/safety-checks";
import type { TokenOverview } from "@/types/token";

const token = (overrides: Partial<TokenOverview> = {}): TokenOverview => ({
  address: "Mint",
  symbol: "T",
  name: "Test",
  logoURI: null,
  decimals: 6,
  price: 0.001,
  marketCap: 1_000_000,
  fdv: 1_000_000,
  liquidity: 100_000,
  totalSupply: 1_000_000_000,
  circulatingSupply: 1_000_000_000,
  holderCount: 1_000,
  createdAt: null,
  dev: null,
  isVerified: false,
  audit: {
    mintAuthorityDisabled: true,
    freezeAuthorityDisabled: true,
    topHoldersPercentage: 10,
    devBalancePercentage: 0,
    devMints: 1,
  },
  jupiterOrganicScore: null,
  jupiterOrganicLabel: null,
  stats: { "5m": null, "1h": null, "6h": null, "24h": null },
  socials: { website: null, twitter: null, telegram: null },
  ...overrides,
});

const locked: LockState = {
  lock: { status: "measured", lockedPct: 100, lockedUsd: 100_000, pooledUsd: 100_000 },
  isPending: false,
};

const find = (checks: ReturnType<typeof buildSafetyChecks>, label: string) => {
  const check = checks.find((c) => c.label === label);
  if (!check) throw new Error(`missing check: ${label}`);
  return check;
};

describe("buildSafetyChecks", () => {
  it("passes a token with revoked authorities, spread holders and deep, locked liquidity", () => {
    const checks = buildSafetyChecks(token(), locked);
    expect(checks.every((c) => c.status === "good")).toBe(true);
    expect(summarizeSafetyChecks(checks)).toBe("7 good");
  });

  it("puts risks first, then cautions, then unknowns, then passes", () => {
    const checks = buildSafetyChecks(
      token({
        audit: {
          mintAuthorityDisabled: false,
          freezeAuthorityDisabled: true,
          topHoldersPercentage: 30,
          devBalancePercentage: null,
          devMints: 1,
        },
      }),
      locked
    );
    expect(checks.map((c) => c.status)).toEqual([
      "bad",
      "caution",
      "unknown",
      "good",
      "good",
      "good",
      "good",
    ]);
    expect(checks[0].label).toBe("Mint authority");
    expect(summarizeSafetyChecks(checks)).toBe("1 risk, 1 caution, 1 unknown, 4 good");
  });

  it("flags a tiny pool even when it is a large share of market cap", () => {
    // $286 of liquidity on a $1,800 market cap is 16%, but still untradeable.
    const depth = find(buildSafetyChecks(token({ liquidity: 286, marketCap: 1_800 }), locked), "Liquidity depth");
    expect(depth.status).toBe("bad");
    expect(depth.detail).toContain("Only $286");
  });

  it("flags a pool that is thin for its market cap", () => {
    const depth = find(
      buildSafetyChecks(token({ liquidity: 50_000, marketCap: 10_000_000 }), locked),
      "Liquidity depth"
    );
    expect(depth.status).toBe("bad");
  });

  it("gives a caution for a small or somewhat thin pool", () => {
    const small = find(buildSafetyChecks(token({ liquidity: 12_000, marketCap: 60_000 }), locked), "Liquidity depth");
    const thin = find(buildSafetyChecks(token({ liquidity: 200_000, marketCap: 10_000_000 }), locked), "Liquidity depth");
    expect(small.status).toBe("caution");
    expect(thin.status).toBe("caution");
  });

  it("does not call a multi-million-dollar pool thin because the market cap is large", () => {
    // BONK-sized: a $5.7M pool is under 3% of a $209M market cap, but it absorbs ordinary trades.
    const depth = find(
      buildSafetyChecks(token({ liquidity: 5_700_000, marketCap: 209_000_000 }), locked),
      "Liquidity depth"
    );
    expect(depth.status).toBe("good");
    expect(depth.detail).toContain("2.73% of market cap");
  });

  it("still flags a mid-sized pool that is thin for its market cap", () => {
    const depth = find(
      buildSafetyChecks(token({ liquidity: 900_000, marketCap: 200_000_000 }), locked),
      "Liquidity depth"
    );
    expect(depth.status).toBe("bad");
  });

  it("does not warn about thin liquidity when the pool is deep", () => {
    const depth = find(buildSafetyChecks(token(), locked), "Liquidity depth");
    expect(depth.status).toBe("good");
    expect(depth.detail).not.toMatch(/thin/i);
  });

  it("shows the lock check as loading, not unknown, while it is being fetched", () => {
    const checks = buildSafetyChecks(token(), { lock: undefined, isPending: true });
    expect(find(checks, "Liquidity lock").status).toBe("loading");
    // A check that is still loading isn't counted in the summary.
    expect(summarizeSafetyChecks(checks)).toBe("6 good");
  });

  it("reports a partly unlocked pool and an unmeasurable one", () => {
    const partial = find(
      buildSafetyChecks(token(), {
        lock: { status: "measured", lockedPct: 40, lockedUsd: 40_000, pooledUsd: 100_000 },
        isPending: false,
      }),
      "Liquidity lock"
    );
    const concentrated = find(
      buildSafetyChecks(token(), {
        lock: { status: "unmeasurable", reason: "concentrated" },
        isPending: false,
      }),
      "Liquidity lock"
    );
    expect(partial.status).toBe("bad");
    expect(concentrated.status).toBe("unknown");
  });
});

describe("summarizeSafetyVerdict", () => {
  const unknownAudit = {
    mintAuthorityDisabled: null,
    freezeAuthorityDisabled: null,
    topHoldersPercentage: null,
    devBalancePercentage: null,
    devMints: null,
  };

  it("says no risks were found only when every check passed", () => {
    const verdict = summarizeSafetyVerdict(buildSafetyChecks(token(), locked));
    expect(verdict).toMatchObject({ value: "No risks found", tone: "positive" });
  });

  it("does not reassure when nothing could be checked", () => {
    const checks = buildSafetyChecks(token({ audit: unknownAudit, liquidity: null }), {
      lock: undefined,
      isPending: false,
    });
    const verdict = summarizeSafetyVerdict(checks);
    expect(verdict).toMatchObject({ value: "Couldn't check", tone: "muted" });
  });

  it("says how many checks passed when some couldn't be read", () => {
    const checks = buildSafetyChecks(token(), {
      lock: { status: "unmeasurable", reason: "concentrated" },
      isPending: false,
    });
    const verdict = summarizeSafetyVerdict(checks);
    expect(verdict.value).toBe("No risks in 6 of 7 checks");
    expect(verdict.tone).toBe("default");
    expect(verdict.detail).toBe("Not checked: Liquidity lock");
  });

  it("waits for a check that is still loading before saying anything positive", () => {
    const verdict = summarizeSafetyVerdict(buildSafetyChecks(token(), { lock: undefined, isPending: true }));
    expect(verdict).toMatchObject({ value: "Checking…", tone: "muted" });
  });

  it("leads with risks, and names them", () => {
    const checks = buildSafetyChecks(
      token({ audit: { ...token().audit, mintAuthorityDisabled: false, topHoldersPercentage: 30 } }),
      locked
    );
    expect(summarizeSafetyVerdict(checks)).toEqual({
      value: "1 risk",
      tone: "negative",
      detail: "Mint authority",
    });
  });

  it("reports cautions when there is no risk", () => {
    const checks = buildSafetyChecks(
      token({ audit: { ...token().audit, topHoldersPercentage: 30, devMints: 5 } }),
      locked
    );
    expect(summarizeSafetyVerdict(checks)).toEqual({
      value: "2 cautions",
      tone: "warning",
      detail: "Largest holders, Creator's history",
    });
  });
});
