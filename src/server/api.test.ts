import { describe, expect, it } from "vitest";
import { z } from "zod";
import { handle } from "@/server/api";
import { ApiError, UpstreamError, notFound } from "@/server/errors";

let bucket = 0;
/** A fresh rate-limit bucket per test, so tests don't count against each other. */
const options = (limit = 100) => ({
  name: `test-${bucket++}`,
  rateLimit: { limit, windowMs: 60_000 },
});

const request = (ip = "203.0.113.7") =>
  new Request("http://localhost/api/test", { headers: { "x-forwarded-for": ip } });

/** What production hands the route when an error crosses a `use cache` boundary. */
const rebuilt = (original: { digest: string }) =>
  Object.assign(new Error("message omitted in production"), { digest: original.digest });

describe("handle", () => {
  it("wraps the result in { data } and marks it uncacheable by default", async () => {
    const response = await handle(request(), options(), async () => ({ ok: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { ok: true } });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("sets a shared cache lifetime, which may depend on the result", async () => {
    const fixed = await handle(request(), { ...options(), cacheSeconds: 30 }, async () => 1);
    expect(fixed.headers.get("cache-control")).toBe("public, s-maxage=30, stale-while-revalidate=60");

    const byResult = await handle(
      request(),
      { ...options(), cacheSeconds: (data: { partial: boolean }) => (data.partial ? 5 : 600) },
      async () => ({ partial: true })
    );
    expect(byResult.headers.get("cache-control")).toBe("public, s-maxage=5, stale-while-revalidate=10");
  });

  it("answers 400 with the first validation message for bad input", async () => {
    const schema = z.string().min(5, "Too short.");
    const response = await handle(request(), options(), async () => schema.parse("abc"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "Too short.", code: "VALIDATION_ERROR" });
  });

  it("passes an API error through with its status, code and message", async () => {
    const response = await handle(request(), options(), async () => {
      throw notFound("No such token.");
    });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ message: "No such token.", code: "NOT_FOUND" });
  });

  it("still recognises an API error that lost its class on the way out of a cache", async () => {
    const response = await handle(request(), options(), async () => {
      throw rebuilt(new ApiError(503, "BUDGET_EXHAUSTED", "Allowance used up."));
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "Allowance used up.", code: "BUDGET_EXHAUSTED" });
  });

  it("answers 502 for a provider failure without leaking its detail", async () => {
    const response = await handle(request(), options(), async () => {
      throw rebuilt(new UpstreamError("Helius", "responded 401 for key abc123", 401));
    });
    const body = await response.json();
    expect(response.status).toBe(502);
    expect(body.code).toBe("UPSTREAM_ERROR");
    expect(JSON.stringify(body)).not.toContain("abc123");
  });

  it("answers 503 when the provider is rate limiting", async () => {
    const response = await handle(request(), options(), async () => {
      throw new UpstreamError("Jupiter", "responded 429", 429);
    });
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("UPSTREAM_RATE_LIMITED");
  });

  it("answers a plain 500 for an unexpected error, without its message", async () => {
    const response = await handle(request(), options(), async () => {
      throw new Error("secret internal detail");
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      message: "Something went wrong on our side.",
      code: "INTERNAL_ERROR",
    });
  });

  it("answers 429 with Retry-After once a client passes the limit, and doesn't run the work", async () => {
    const limited = options(2);
    let runs = 0;
    const run = async () => ++runs;

    await handle(request(), limited, run);
    await handle(request(), limited, run);
    const third = await handle(request(), limited, run);

    expect(third.status).toBe(429);
    expect((await third.json()).code).toBe("RATE_LIMITED");
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(runs).toBe(2);
  });

  it("limits each client separately", async () => {
    const limited = options(1);
    await handle(request("198.51.100.1"), limited, async () => 1);
    const other = await handle(request("198.51.100.2"), limited, async () => 1);
    expect(other.status).toBe(200);
  });
});
