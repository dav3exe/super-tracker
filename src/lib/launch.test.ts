import { describe, expect, it } from "vitest";
import { analyzeLaunch } from "@/lib/launch";
import { findEarlyBuys, type EarlyTransaction } from "@/server/services/launch-history";
import { summarizeLiquidityLock } from "@/server/services/liquidity-lock";
import type { EarlyBuy } from "@/types/launch";

const SUPPLY = 1_000_000_000;
const buy = (wallet: string, blocksAfterLaunch: number, tokens: number): EarlyBuy => ({
  wallet,
  signature: `${wallet}-${blocksAfterLaunch}`,
  blocksAfterLaunch,
  tokens,
});
const context = { creator: "dev", totalSupply: SUPPLY };

describe("analyzeLaunch", () => {
  it("keeps the creator's own buy separate from groups", () => {
    const analysis = analyzeLaunch([buy("dev", 0, 100_000_000)], context);
    expect(analysis.creatorTokens).toBe(100_000_000);
    expect(analysis.creatorShare).toBe(10);
    expect(analysis.groups).toEqual([]);
  });

  it("flags any other wallet that buys in the creation block", () => {
    const analysis = analyzeLaunch([buy("dev", 0, 50_000_000), buy("sniper", 0, 30_000_000)], context);
    expect(analysis.groups).toHaveLength(1);
    expect(analysis.groups[0]).toMatchObject({ blocksAfterLaunch: 0, tokens: 30_000_000, supplyShare: 3 });
    expect(analysis.groupedWallets.has("sniper")).toBe(true);
    expect(analysis.groupedWallets.has("dev")).toBe(false);
  });

  it("flags three or more wallets buying in the same later block", () => {
    const analysis = analyzeLaunch(
      [buy("a", 40, 2_000_000), buy("b", 40, 2_000_000), buy("c", 40, 2_000_000)],
      context
    );
    expect(analysis.groups).toHaveLength(1);
    expect(analysis.groups[0].buyers).toHaveLength(3);
    expect(analysis.groupedShare).toBeCloseTo(0.6);
  });

  it("does not flag two wallets sharing a later block, or wallets in different blocks", () => {
    const analysis = analyzeLaunch(
      [buy("a", 40, 2_000_000), buy("b", 40, 2_000_000), buy("c", 41, 2_000_000), buy("d", 42, 2_000_000)],
      context
    );
    expect(analysis.groups).toEqual([]);
    expect(analysis.groupedWallets.size).toBe(0);
  });

  it("ignores dust buys when counting a group", () => {
    // Two real buyers and three bots buying a few hundred tokens each.
    const analysis = analyzeLaunch(
      [buy("a", 40, 2_000_000), buy("b", 40, 2_000_000), buy("x", 40, 500), buy("y", 40, 500), buy("z", 40, 500)],
      context
    );
    expect(analysis.groups).toEqual([]);
  });

  it("counts a wallet once when it buys twice in a block", () => {
    const analysis = analyzeLaunch(
      [buy("a", 40, 1_000_000), buy("a", 40, 1_000_000), buy("b", 40, 2_000_000)],
      context
    );
    expect(analysis.groups).toEqual([]);
  });

  it("lists the largest group first and works without a known supply", () => {
    const analysis = analyzeLaunch(
      [
        buy("a", 5, 10), buy("b", 5, 10), buy("c", 5, 10),
        buy("d", 9, 500), buy("e", 9, 500), buy("f", 9, 500),
      ],
      { creator: null, totalSupply: null }
    );
    expect(analysis.groups.map((g) => g.blocksAfterLaunch)).toEqual([9, 5]);
    expect(analysis.groupedShare).toBeNull();
  });
});

describe("findEarlyBuys", () => {
  const MINT = "Mint";
  const balance = (owner: string, amount: number) => ({
    mint: MINT,
    owner,
    uiTokenAmount: { amount: String(amount * 1e6), decimals: 6 },
  });
  /** The signer pays the fee and, unless told otherwise, 1 SOL to the curve. */
  const tx = (
    slot: number,
    signer: string,
    pre: ReturnType<typeof balance>[],
    post: ReturnType<typeof balance>[],
    paidLamports = 1e9
  ): EarlyTransaction => ({
    slot,
    blockTime: 1000 + slot,
    transaction: {
      signatures: [`sig-${slot}-${signer}`],
      message: { accountKeys: [{ pubkey: signer, signer: true }, { pubkey: "curve" }] },
    },
    meta: {
      fee: 5_000,
      preBalances: [5e9, 1e9],
      postBalances: [5e9 - paidLamports - 5_000, 1e9 + paidLamports],
      preTokenBalances: pre,
      postTokenBalances: post,
    },
  });

  it("counts the signer who received tokens, not the pool that was minted to", () => {
    const buys = findEarlyBuys(
      [
        // Creation: the whole supply is minted to the bonding curve, and the creator buys some.
        tx(100, "dev", [], [balance("curve", 900), balance("dev", 100)]),
        tx(103, "alice", [balance("curve", 900)], [balance("curve", 850), balance("alice", 50)]),
      ],
      MINT
    );
    expect(buys.map((b) => [b.wallet, b.blocksAfterLaunch, b.tokens])).toEqual([
      ["dev", 0, 100],
      ["alice", 3, 50],
    ]);
  });

  it("ignores sells and tokens sent to a wallet that didn't sign", () => {
    const buys = findEarlyBuys(
      [
        tx(100, "dev", [], [balance("curve", 1000)]),
        tx(101, "alice", [balance("alice", 50)], [balance("alice", 0), balance("bob", 50)]),
      ],
      MINT
    );
    expect(buys).toEqual([]);
  });

  it("does not count tokens minted or airdropped to the signer, who paid only the fee and rent", () => {
    const mintToSelf: EarlyTransaction = {
      slot: 100,
      blockTime: 1100,
      transaction: {
        signatures: ["sig-mint"],
        message: { accountKeys: [{ pubkey: "dev", signer: true }, { pubkey: "devTokenAccount" }] },
      },
      meta: {
        fee: 5_000,
        preBalances: [5e9, 0],
        postBalances: [5e9 - 5_000 - 2_039_280, 2_039_280],
        preTokenBalances: [],
        postTokenBalances: [balance("dev", 1_000_000)],
      },
    };
    expect(findEarlyBuys([mintToSelf], MINT)).toEqual([]);
  });

  it("does not count a claim whose priority fee and rent pass the payment threshold", () => {
    const claim: EarlyTransaction = {
      slot: 100,
      blockTime: 1100,
      transaction: {
        signatures: ["sig-claim"],
        message: { accountKeys: [{ pubkey: "alice", signer: true }, { pubkey: "aliceTokenAccount" }] },
      },
      meta: {
        fee: 1_500_000,
        preBalances: [5e9, 0],
        postBalances: [5e9 - 1_500_000 - 2_039_280, 2_039_280],
        preTokenBalances: [balance("distributor", 1000)],
        postTokenBalances: [balance("distributor", 900), balance("alice", 100)],
      },
    };
    expect(findEarlyBuys([claim], MINT)).toEqual([]);
  });
});

describe("summarizeLiquidityLock", () => {
  const SYSTEM = "11111111111111111111111111111111";

  it("reports the locked share of pools that have LP tokens", () => {
    const result = summarizeLiquidityLock([
      { lp: { lpMint: "LP1", quoteUSD: 500, baseUSD: 500, lpLockedUSD: 1000 } },
      { lp: { lpMint: "LP2", quoteUSD: 500, baseUSD: 500, lpLockedUSD: 0 } },
    ]);
    expect(result).toEqual({ status: "measured", lockedPct: 50, lockedUsd: 1000, pooledUsd: 2000 });
  });

  it("says it can't tell when most liquidity is in concentrated pools", () => {
    const result = summarizeLiquidityLock([
      { lp: { lpMint: SYSTEM, quoteUSD: 5000, baseUSD: 5000, lpLockedUSD: 0 } },
      { lp: { lpMint: "LP1", quoteUSD: 100, baseUSD: 100, lpLockedUSD: 200 } },
    ]);
    expect(result).toEqual({ status: "unmeasurable", reason: "concentrated" });
  });

  it("ignores a near-empty concentrated pool beside the real one", () => {
    const result = summarizeLiquidityLock([
      { lp: { lpMint: "LP1", quoteUSD: 900, baseUSD: 900, lpLockedUSD: 1800 } },
      { lp: { lpMint: SYSTEM, quoteUSD: 0.001, baseUSD: 0.001 } },
    ]);
    expect(result).toMatchObject({ status: "measured", lockedPct: 100 });
  });

  it("handles a token with no pools", () => {
    expect(summarizeLiquidityLock([])).toEqual({ status: "unmeasurable", reason: "no-pools" });
  });
});
