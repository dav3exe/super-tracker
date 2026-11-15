import axios from "axios";
import type { EnhancedTransaction, RpcResponse } from "@/types/helius";

const HELIUS_KEY = process.env.NEXT_PUBLIC_HELIUS_API_KEY;
const RPC_URL = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_KEY}`;

/**
 * JSON-RPC reports failures with HTTP 200 and an `error` body, so axios
 * doesn't throw for them. Throw here, or callers read a missing result as
 * "no data" and show wrong answers.
 */
export const heliusRpc = async <T>(
  id: string,
  method: string,
  params: unknown,
  signal?: AbortSignal
): Promise<T> => {
  const res = await axios.post<RpcResponse<T>>(
    RPC_URL,
    { jsonrpc: "2.0", id, method, params },
    { signal }
  );
  if (res.data.error) {
    throw new Error(`Helius ${method} failed: ${res.data.error.message}`);
  }
  if (res.data.result === undefined) {
    throw new Error(`Helius ${method} returned no result`);
  }
  return res.data.result;
};

export const SWAP_PAGE_SIZE = 100;

type SwapPage = {
  transactions: EnhancedTransaction[];
  /** Pass as `before` to get the next (older) page. Undefined at the end of the history. */
  nextCursor: string | undefined;
};

// With a `type` filter Helius searches a window of the wallet's history. When
// the window holds no swaps it answers with an error that names the signature
// to continue from, instead of an empty page.
const CONTINUE_FROM = /parameter set to ([A-Za-z0-9]+)/;

const continuationCursor = (body: unknown): string | undefined => {
  if (typeof body !== "object" || body === null || !("error" in body)) return undefined;
  const { error } = body;
  return typeof error === "string" ? error.match(CONTINUE_FROM)?.[1] : undefined;
};

/** One page (newest first) of a wallet's SWAP transactions. */
export const getSwapTransactionsPage = async (
  walletAddress: string,
  before?: string,
  signal?: AbortSignal
): Promise<SwapPage> => {
  const params: Record<string, string | number> = {
    "api-key": HELIUS_KEY ?? "",
    limit: SWAP_PAGE_SIZE,
    type: "SWAP",
  };
  if (before) params["before-signature"] = before;

  let body: unknown;
  try {
    const res = await axios.get<unknown>(
      `https://api.helius.xyz/v0/addresses/${walletAddress}/transactions`,
      { params, signal }
    );
    body = res.data;
  } catch (error) {
    const cursor = axios.isAxiosError(error)
      ? continuationCursor(error.response?.data)
      : undefined;
    if (!cursor) throw error;
    return { transactions: [], nextCursor: cursor };
  }

  if (!Array.isArray(body)) {
    const cursor = continuationCursor(body);
    if (!cursor) throw new Error("Helius returned an unexpected transaction history response");
    return { transactions: [], nextCursor: cursor };
  }

  const transactions = body as EnhancedTransaction[];
  return {
    transactions,
    nextCursor: transactions.at(-1)?.signature,
  };
};

type SwapScanOptions = {
  /** Resume from this signature (exclusive). */
  startBefore?: string;
  /** Hard cap on requests, so one busy wallet can't run up thousands of calls. */
  maxPages: number;
  /** Stop once transactions are older than this unix time. */
  stopBefore?: number | null;
  signal?: AbortSignal;
  onTransaction: (tx: EnhancedTransaction) => void;
};

type SwapScanResult = {
  /** False when `maxPages` ran out before the history (or `stopBefore`) was reached. */
  complete: boolean;
  /** Where to resume from when incomplete. */
  cursor: string | undefined;
  /** Timestamp of the oldest transaction seen, or null if none. */
  oldestTimestamp: number | null;
};

/** Walks a wallet's swaps newest → oldest, within a fixed request budget. */
export const scanSwaps = async (
  walletAddress: string,
  { startBefore, maxPages, stopBefore, signal, onTransaction }: SwapScanOptions
): Promise<SwapScanResult> => {
  let cursor = startBefore;
  let oldestTimestamp: number | null = null;

  for (let page = 0; page < maxPages; page++) {
    const { transactions, nextCursor } = await getSwapTransactionsPage(
      walletAddress,
      cursor,
      signal
    );

    for (const tx of transactions) {
      if (stopBefore && tx.timestamp < stopBefore) {
        return { complete: true, cursor: undefined, oldestTimestamp };
      }
      oldestTimestamp = tx.timestamp;
      onTransaction(tx);
    }

    if (!nextCursor) return { complete: true, cursor: undefined, oldestTimestamp };
    cursor = nextCursor;
  }

  return { complete: false, cursor, oldestTimestamp };
};
