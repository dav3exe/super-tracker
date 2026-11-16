import { beforeEach, describe, expect, it } from "vitest";
import { chargeHeliusCredits, resetHeliusCredits } from "@/server/credit-budget";
import { ApiError, UpstreamError, readErrorDigest } from "@/server/errors";

process.env.HELIUS_API_KEY = "test-key";
process.env.HELIUS_DAILY_CREDIT_BUDGET = "25";

describe("Helius daily credit budget", () => {
  beforeEach(resetHeliusCredits);

  it("allows calls until the budget is spent, then refuses with a 503", () => {
    chargeHeliusCredits("getAssetsByOwner"); // 10
    chargeHeliusCredits("getTransactionsForAddress"); // 20
    chargeHeliusCredits("getBalance"); // 21

    let thrown: unknown;
    try {
      chargeHeliusCredits("getTransactionsForAddress");
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ApiError);
    expect(thrown).toMatchObject({ status: 503, code: "BUDGET_EXHAUSTED" });
  });

  it("still allows a cheaper call that fits in what is left", () => {
    chargeHeliusCredits("getAssetsByOwner");
    chargeHeliusCredits("getAssetsByOwner"); // 20 of 25
    expect(() => chargeHeliusCredits("getAssetsByOwner")).toThrow();
    expect(() => chargeHeliusCredits("getBalance")).not.toThrow();
  });
});

describe("error digests", () => {
  // In production an error thrown inside a cached function arrives as a new
  // Error that keeps only the digest of the one that was thrown.
  const rebuilt = (original: { digest: string }) =>
    Object.assign(new Error("message omitted in production"), { digest: original.digest });

  it("recovers the status, code and message of an API error", () => {
    const facts = readErrorDigest(rebuilt(new ApiError(404, "NOT_FOUND", "No such token.")));
    expect(facts).toEqual({ kind: "api", status: 404, code: "NOT_FOUND", message: "No such token." });
  });

  it("recovers a provider failure and its status", () => {
    expect(readErrorDigest(rebuilt(new UpstreamError("Helius", "responded 429", 429)))).toEqual({
      kind: "upstream",
      upstreamStatus: 429,
    });
    expect(readErrorDigest(rebuilt(new UpstreamError("Helius", "timed out")))).toEqual({
      kind: "upstream",
      upstreamStatus: null,
    });
  });

  it("ignores errors that carry no facts of ours", () => {
    expect(readErrorDigest(new Error("boom"))).toBeNull();
    expect(readErrorDigest(Object.assign(new Error("x"), { digest: "2049619409" }))).toBeNull();
    expect(readErrorDigest(null)).toBeNull();
  });
});
