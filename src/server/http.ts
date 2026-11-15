import { UpstreamError } from "@/server/errors";

type FetchJsonOptions = {
  source: string;
  headers?: Record<string, string>;
  method?: "GET" | "POST";
  body?: unknown;
  timeoutMs?: number;
};

/** JSON request to a data provider with a timeout and a uniform failure type. */
export const fetchJson = async <T>(
  url: string,
  { source, headers, method = "GET", body, timeoutMs = 15_000 }: FetchJsonOptions
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new UpstreamError(source, error instanceof Error ? error.message : "request failed");
  }

  if (!response.ok) {
    throw new UpstreamError(source, `responded ${response.status}`, response.status);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new UpstreamError(source, "returned a body that isn't JSON");
  }
};
