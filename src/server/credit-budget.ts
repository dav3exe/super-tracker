import { getEnv } from "@/server/env";
import { budgetExhausted } from "@/server/errors";

// Helius credits per call. Anything not listed is a plain RPC call (1 credit).
const CREDIT_COSTS: Record<string, number> = {
  // Charged per 100 transactions returned, and every page asks for 100.
  getTransactionsForAddress: 10,
  getAssetsByOwner: 10,
  getTokenAccounts: 10,
};

let day = "";
let spent = 0;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Stops calling Helius once the day's credit budget is spent, so heavy use or
 * abuse can't burn the whole month's allowance. The count lives in memory, so
 * on serverless each instance has its own; a hard global cap needs a shared
 * store (for example Upstash Redis).
 */
export const chargeHeliusCredits = (method: string) => {
  const now = today();
  if (now !== day) {
    day = now;
    spent = 0;
  }

  const cost = CREDIT_COSTS[method] ?? 1;
  if (spent + cost > getEnv().HELIUS_DAILY_CREDIT_BUDGET) {
    console.error(`Helius daily credit budget reached (${spent} spent); refusing ${method}.`);
    throw budgetExhausted();
  }
  spent += cost;
};

/** For tests. */
export const resetHeliusCredits = () => {
  day = "";
  spent = 0;
};
