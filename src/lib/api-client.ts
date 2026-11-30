/** A failed call to this app's own API, carrying the server's `{ message, code }`. */
export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

const readString = (body: unknown, key: string): string | undefined => {
  if (typeof body !== "object" || body === null || !(key in body)) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
};

/** GET one of this app's `/api` routes and unwrap its `{ data }` envelope. */
export const apiGet = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(path, { signal });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiClientError(
      readString(body, "message") ?? "The request failed. Try again in a moment.",
      readString(body, "code") ?? "UNKNOWN",
      response.status
    );
  }
  if (typeof body !== "object" || body === null || !("data" in body)) {
    throw new ApiClientError("The server sent an unexpected response.", "BAD_RESPONSE", response.status);
  }
  return body.data as T;
};

/** Retrying a bad address, a missing token or a spent daily allowance only repeats the same answer. */
export const shouldRetry = (failureCount: number, error: unknown) => {
  if (error instanceof ApiClientError) {
    if (error.code === "BUDGET_EXHAUSTED") return false;
    if (error.status < 500 && error.status !== 429) return false;
  }
  return failureCount < 2;
};
