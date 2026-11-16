import { ZodError } from "zod";
import { readErrorDigest } from "@/server/errors";
import { takeRateLimit, type RateLimit } from "@/server/rate-limit";

type ErrorBody = { message: string; code: string };

const errorResponse = (status: number, body: ErrorBody, headers?: HeadersInit) =>
  Response.json(body, { status, headers });

/** Turns anything thrown into the API's `{ message, code }` shape. */
const toErrorResponse = (error: unknown): Response => {
  // Read from the digest, not the class: an error thrown inside a `use cache`
  // function reaches here rebuilt, with only its digest intact.
  const facts = readErrorDigest(error);

  if (facts?.kind === "api") {
    return errorResponse(facts.status, { message: facts.message, code: facts.code });
  }
  if (error instanceof ZodError) {
    return errorResponse(400, {
      message: error.issues[0]?.message ?? "The request is invalid.",
      code: "VALIDATION_ERROR",
    });
  }
  if (facts?.kind === "upstream") {
    console.error("Upstream failure:", error instanceof Error ? error.message : error);
    const rateLimited = facts.upstreamStatus === 429;
    return errorResponse(rateLimited ? 503 : 502, {
      message: rateLimited
        ? "A data provider is rate limiting us. Try again in a moment."
        : "A data provider didn't respond. Try again in a moment.",
      code: rateLimited ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_ERROR",
    });
  }
  console.error("Unhandled API error:", error);
  return errorResponse(500, { message: "Something went wrong on our side.", code: "INTERNAL_ERROR" });
};

const clientKey = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

type HandleOptions<T> = {
  /** Names the bucket, so cheap and expensive routes are limited separately. */
  name: string;
  rateLimit: RateLimit;
  /** How long a shared cache (the CDN) may reuse the response; may depend on the result. */
  cacheSeconds?: number | ((data: T) => number);
};

/**
 * Shared wrapper for every Route Handler: rate limit, run, shape the result
 * as `{ data }`, and turn any failure into `{ message, code }`.
 */
export const handle = async <T>(
  request: Request,
  { name, rateLimit, cacheSeconds }: HandleOptions<T>,
  run: () => Promise<T>
): Promise<Response> => {
  try {
    const limit = takeRateLimit(`${name}:${clientKey(request)}`, rateLimit);
    if (!limit.allowed) {
      return errorResponse(
        429,
        { message: "Too many requests. Slow down and try again shortly.", code: "RATE_LIMITED" },
        { "Retry-After": String(limit.retryAfterSeconds) }
      );
    }

    const data = await run();
    const seconds = typeof cacheSeconds === "function" ? cacheSeconds(data) : cacheSeconds;
    return Response.json(
      { data },
      {
        headers: seconds
          ? { "Cache-Control": `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 2}` }
          : { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
};

export const LIMITS = {
  /** Cheap lookups: overview, chart, holders. */
  standard: { limit: 60, windowMs: 60_000 },
  /** Wallet history reads, which cost the most provider credits. */
  heavy: { limit: 15, windowMs: 60_000 },
} satisfies Record<string, RateLimit>;
