/**
 * Next rebuilds an error thrown inside a `use cache` function before the
 * route sees it: in production the class, name and message are all gone and
 * only `digest` survives. So each error also carries what the API needs in
 * its digest, and `readErrorDigest` gets it back.
 */
const DIGEST_PREFIX = "ST_API";

type ErrorFacts =
  | { kind: "api"; status: number; code: string; message: string }
  | { kind: "upstream"; upstreamStatus: number | null };

const toDigest = (facts: ErrorFacts) => `${DIGEST_PREFIX}:${JSON.stringify(facts)}`;

/** The facts an error was created with, whether or not it kept its class. */
export const readErrorDigest = (error: unknown): ErrorFacts | null => {
  if (typeof error !== "object" || error === null || !("digest" in error)) return null;
  const { digest } = error;
  if (typeof digest !== "string" || !digest.startsWith(`${DIGEST_PREFIX}:`)) return null;
  try {
    return JSON.parse(digest.slice(DIGEST_PREFIX.length + 1)) as ErrorFacts;
  } catch {
    return null;
  }
};

/** An error with a status and a stable code that is safe to send to the client. */
export class ApiError extends Error {
  readonly digest: string;

  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
    this.digest = toDigest({ kind: "api", status, code, message });
  }
}

/** A data provider failed or answered with something unusable. */
export class UpstreamError extends Error {
  readonly digest: string;

  constructor(
    readonly source: string,
    message: string,
    readonly upstreamStatus?: number
  ) {
    super(`${source}: ${message}`);
    this.name = "UpstreamError";
    this.digest = toDigest({ kind: "upstream", upstreamStatus: upstreamStatus ?? null });
  }
}

export const notFound = (message: string) => new ApiError(404, "NOT_FOUND", message);

/** The day's provider budget is spent; nothing more is requested until it resets. */
export const budgetExhausted = () =>
  new ApiError(
    503,
    "BUDGET_EXHAUSTED",
    "Today's data allowance is used up. Wallet and holder lookups are back tomorrow (UTC)."
  );
