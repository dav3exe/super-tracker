import { describe, expect, it } from "vitest";
import { formatCompact, formatSignedUsd, formatTokenPrice } from "@/lib/format";

describe("formatCompact", () => {
  it("abbreviates thousands, millions and billions", () => {
    expect(formatCompact(1_250)).toBe("1.25K");
    expect(formatCompact(1_250_000)).toBe("1.25M");
    expect(formatCompact(3_000_000_000)).toBe("3B");
  });

  it("moves up a unit when rounding reaches 1000", () => {
    expect(formatCompact(999_999)).toBe("1M");
    expect(formatCompact(999.999)).toBe("1K");
    expect(formatCompact(999_999_999)).toBe("1B");
  });

  it("keeps the sign and handles missing values", () => {
    expect(formatCompact(-2_500)).toBe("-2.5K");
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(null)).toBe("N/A");
    expect(formatCompact(Number.NaN)).toBe("N/A");
  });
});

describe("formatTokenPrice", () => {
  it("collapses leading zeros into a subscript count", () => {
    expect(formatTokenPrice(0.00000123)).toBe("0.0₅123");
    expect(formatTokenPrice(0.0000024093)).toBe("0.0₅2409");
  });

  it("does not shift a digit when rounding carries over", () => {
    // 0.00099996 rounds to 0.001, not to ten times less.
    expect(formatTokenPrice(0.00099996)).toBe("0.001000");
    expect(formatTokenPrice(0.000099996)).toBe("0.0₃1");
  });

  it("handles ordinary and empty prices", () => {
    expect(formatTokenPrice(0.5)).toBe("0.5000");
    expect(formatTokenPrice(72.7068)).toBe("72.7068");
    expect(formatTokenPrice(0)).toBe("0");
  });
});

describe("formatSignedUsd", () => {
  it("shows a minus sign for losses and a plus for gains", () => {
    expect(formatSignedUsd(12)).toBe("+$12.00");
    expect(formatSignedUsd(-12)).toBe("−$12.00");
  });
});
