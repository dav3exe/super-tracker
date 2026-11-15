import { describe, expect, it } from "vitest";
import { findFundingClusters } from "@/server/services/holder-origins";
import type { WalletOrigin } from "@/types/holders";

const fundedBy = (funder: string | null): WalletOrigin => ({ txCount: 5, firstSeen: 1000, funder });

describe("findFundingClusters", () => {
  it("groups holders that share a funder", () => {
    const clusters = findFundingClusters({
      a: fundedBy("F1"),
      b: fundedBy("F1"),
      c: fundedBy("F1"),
      d: fundedBy("F2"),
    });
    expect(clusters).toEqual([{ funder: "F1", wallets: ["a", "b", "c"] }]);
  });

  it("does not report a funder with a single holder", () => {
    expect(findFundingClusters({ a: fundedBy("F1"), b: fundedBy("F2") })).toEqual([]);
  });

  it("links a holder to the top holder that funded it", () => {
    const clusters = findFundingClusters({ a: fundedBy(null), b: fundedBy("a") });
    expect(clusters).toEqual([{ funder: "a", wallets: ["a", "b"] }]);
  });

  it("ignores wallets with no known funder", () => {
    expect(findFundingClusters({ a: fundedBy(null), b: fundedBy(null) })).toEqual([]);
  });

  it("lists the largest group first", () => {
    const clusters = findFundingClusters({
      a: fundedBy("F1"),
      b: fundedBy("F1"),
      c: fundedBy("F2"),
      d: fundedBy("F2"),
      e: fundedBy("F2"),
    });
    expect(clusters.map((c) => c.funder)).toEqual(["F2", "F1"]);
  });
});
