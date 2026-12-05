import { chargeHeliusCredits } from "@/server/credit-budget";
import { getEnv } from "@/server/env";
import { UpstreamError } from "@/server/errors";
import { fetchJson } from "@/server/http";

type RpcResponse<T> = {
  result?: T;
  error?: { code: number; message: string };
};

// Helius answers this for heavy lookups (the largest accounts of a token with
// a million holders, say) when its index is busy. The same call usually works
// a moment later, so it is worth one more try before failing the request.
const isOverloaded = (message: string) => /overloaded|try again/i.test(message);

const RETRY_DELAY_MS = 600;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * JSON-RPC reports failures with HTTP 200 and an `error` body. Throw for
 * those, or callers read a missing result as "no data".
 */
export const heliusRpc = async <T>(
  method: string,
  params: unknown,
  retryDelayMs = RETRY_DELAY_MS
): Promise<T> => {
  const { HELIUS_API_KEY } = getEnv();

  const call = () => {
    chargeHeliusCredits(method);
    return fetchJson<RpcResponse<T>>(`https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`, {
      source: "Helius",
      method: "POST",
      body: { jsonrpc: "2.0", id: method, method, params },
      timeoutMs: 25_000,
    });
  };

  let response = await call();
  if (response.error && isOverloaded(response.error.message)) {
    await wait(retryDelayMs);
    response = await call();
  }

  if (response.error) {
    throw new UpstreamError("Helius", `${method} failed: ${response.error.message}`);
  }
  if (response.result === undefined) {
    throw new UpstreamError("Helius", `${method} returned no result`);
  }
  return response.result;
};
