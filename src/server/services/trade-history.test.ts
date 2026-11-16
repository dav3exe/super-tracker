import { describe, expect, it } from "vitest";
import { toTradeEvent } from "@/server/services/trade-history";
import { getWalletDeltas } from "@/server/services/wallet-history";

const WALLET = "Wa11et1111111111111111111111111111111111111";
const POOL = "Poo1111111111111111111111111111111111111111";
const MINT = "Mint111111111111111111111111111111111111111";
const OTHER = "0ther11111111111111111111111111111111111111";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

type Balance = [owner: string, mint: string, amount: number];

const balance = ([owner, mint, amount]: Balance) => ({
  owner,
  mint,
  uiTokenAmount: { amount: String(Math.round(amount * 1e6)), decimals: 6 },
});

/** A transaction as Helius returns it, with the wallet first and the pool second. */
const tx = (options: {
  lamports?: [before: number, after: number];
  pre?: Balance[];
  post?: Balance[];
}) => ({
  blockTime: 1_700_000_000,
  transaction: {
    signatures: ["sig"],
    message: { accountKeys: [{ pubkey: WALLET }, { pubkey: POOL }] },
  },
  meta: {
    preBalances: [options.lamports?.[0] ?? 5e9, 0],
    postBalances: [options.lamports?.[1] ?? 5e9, 0],
    preTokenBalances: (options.pre ?? []).map(balance),
    postTokenBalances: (options.post ?? []).map(balance),
  },
});

const SOL_PRICE = 100;
const classify = (transaction: ReturnType<typeof tx>) => {
  const deltas = getWalletDeltas(transaction, WALLET);
  return deltas && toTradeEvent(deltas, MINT, () => SOL_PRICE);
};

describe("trade classification from balance changes", () => {
  it("reads a buy paid in native SOL", () => {
    const event = classify(tx({ lamports: [5e9, 4e9], post: [[WALLET, MINT, 1000]] }));
    expect(event).toMatchObject({ kind: "buy", tokenAmount: 1000, solAmount: 1, usdValue: 100 });
  });

  it("reads a buy paid in wrapped SOL, which leaves native SOL almost untouched", () => {
    const event = classify(
      tx({
        lamports: [5e9, 5e9 - 5000],
        pre: [[WALLET, WSOL, 2]],
        post: [
          [WALLET, WSOL, 0.5],
          [WALLET, MINT, 1000],
        ],
      })
    );
    expect(event?.kind).toBe("buy");
    expect(event?.solAmount).toBeCloseTo(1.500005);
  });

  it("reads a buy paid in a stablecoin", () => {
    const event = classify(
      tx({
        pre: [[WALLET, USDC, 50]],
        post: [
          [WALLET, USDC, 10],
          [WALLET, MINT, 1000],
        ],
      })
    );
    expect(event).toMatchObject({ kind: "buy", solAmount: 0, usdValue: 40 });
  });

  it("reads a sell", () => {
    const event = classify(
      tx({ lamports: [5e9, 7e9], pre: [[WALLET, MINT, 1000]], post: [[WALLET, MINT, 400]] })
    );
    expect(event).toMatchObject({ kind: "sell", tokenAmount: 600, solAmount: 2, usdValue: 200 });
  });

  it("treats tokens that arrive for only a fee and rent as a transfer", () => {
    const event = classify(tx({ lamports: [5e9, 5e9 - 2_044_280], post: [[WALLET, MINT, 1000]] }));
    expect(event).toMatchObject({ kind: "transfer_in", usdValue: 0 });
  });

  it("treats tokens that leave with nothing received as a transfer", () => {
    const event = classify(tx({ pre: [[WALLET, MINT, 1000]], post: [[WALLET, MINT, 0]] }));
    expect(event?.kind).toBe("transfer_out");
  });

  it("marks a swap from another token as unpriced", () => {
    const event = classify(
      tx({
        pre: [[WALLET, OTHER, 500]],
        post: [
          [WALLET, OTHER, 0],
          [WALLET, MINT, 1000],
        ],
      })
    );
    expect(event?.kind).toBe("swap_in");
  });

  it("ignores balances owned by someone else in the same transaction", () => {
    const event = classify(
      tx({
        pre: [[POOL, MINT, 9000]],
        post: [[POOL, MINT, 8000]],
      })
    );
    expect(event).toBeNull();
  });
});

describe("network fees and account rent are not a payment", () => {
  const NEW_ACCOUNT = "NewAccount111111111111111111111111111111111";
  const RENT = 2_039_280;

  /** The wallet pays the fee, and optionally the rent for a token account created for it. */
  const txWithOverhead = (options: {
    lamports: [before: number, after: number];
    fee: number;
    createsAccount?: boolean;
    pre?: Balance[];
    post?: Balance[];
  }) => ({
    blockTime: 1_700_000_000,
    transaction: {
      signatures: ["sig"],
      message: { accountKeys: [{ pubkey: WALLET }, { pubkey: POOL }, { pubkey: NEW_ACCOUNT }] },
    },
    meta: {
      fee: options.fee,
      preBalances: [options.lamports[0], 0, 0],
      postBalances: [options.lamports[1], 0, options.createsAccount ? RENT : 0],
      preTokenBalances: (options.pre ?? []).map(balance),
      postTokenBalances: (options.post ?? []).map(balance),
    },
  });

  const classifyWithOverhead = (transaction: ReturnType<typeof txWithOverhead>) => {
    const deltas = getWalletDeltas(transaction, WALLET);
    return deltas && toTradeEvent(deltas, MINT, () => SOL_PRICE);
  };

  it("reads a claim as a transfer even when its priority fee and rent pass the payment threshold", () => {
    const fee = 1_500_000;
    const event = classifyWithOverhead(
      txWithOverhead({
        lamports: [5e9, 5e9 - fee - RENT],
        fee,
        createsAccount: true,
        post: [[WALLET, MINT, 5_000_000]],
      })
    );
    expect(event).toMatchObject({ kind: "transfer_in", solAmount: 0, usdValue: 0 });
  });

  it("leaves the fee and rent out of what a buy cost", () => {
    const fee = 5_000;
    const event = classifyWithOverhead(
      txWithOverhead({
        lamports: [5e9, 4e9 - fee - RENT],
        fee,
        createsAccount: true,
        post: [[WALLET, MINT, 1000]],
      })
    );
    expect(event?.kind).toBe("buy");
    expect(event?.solAmount).toBeCloseTo(1, 9);
  });

  it("adds the fee back to what a sell brought in", () => {
    const fee = 5_000;
    const event = classifyWithOverhead(
      txWithOverhead({
        lamports: [5e9, 7e9 - fee],
        fee,
        pre: [[WALLET, MINT, 1000]],
        post: [[WALLET, MINT, 400]],
      })
    );
    expect(event?.kind).toBe("sell");
    expect(event?.solAmount).toBeCloseTo(2, 9);
  });

  it("does not treat a large deposit into a new account as rent", () => {
    // 1 SOL into a brand-new account is a payment (a first buy from a new pool), not rent.
    const transaction = txWithOverhead({
      lamports: [5e9, 4e9],
      fee: 0,
      post: [[WALLET, MINT, 1000]],
    });
    transaction.meta.postBalances[2] = 1e9;
    expect(classifyWithOverhead(transaction)).toMatchObject({ kind: "buy", solAmount: 1 });
  });
});
