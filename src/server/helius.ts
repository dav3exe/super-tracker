import { getEnv } from "@/server/env";
import { UpstreamError } from "@/server/errors";
import { fetchJson } from "@/server/http";

type RpcResponse<T> = {
  result?: T;
  error?: { code: number; message: string };
};

/**
 * JSON-RPC reports failures with HTTP 200 and an `error` body. Throw for
 * those, or callers read a missing result as "no data".
 */
export const heliusRpc = async <T>(method: string, params: unknown): Promise<T> => {
  const { HELIUS_API_KEY } = getEnv();
  const response = await fetchJson<RpcResponse<T>>(
    `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`,
    {
      source: "Helius",
      method: "POST",
      body: { jsonrpc: "2.0", id: method, method, params },
      timeoutMs: 25_000,
    }
  );

  if (response.error) {
    throw new UpstreamError("Helius", `${method} failed: ${response.error.message}`);
  }
  if (response.result === undefined) {
    throw new UpstreamError("Helius", `${method} returned no result`);
  }
  return response.result;
};
