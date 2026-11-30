type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export type RateLimit = { limit: number; windowMs: number };

/**
 * Fixed-window counter held in memory. On serverless each instance keeps its
 * own counts, so this slows a single abusive client down but is not a global
 * guarantee; that needs a shared store (for example Upstash Redis).
 */
export const takeRateLimit = (
  key: string,
  { limit, windowMs }: RateLimit,
  now = Date.now()
): { allowed: boolean; retryAfterSeconds: number } => {
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) {
      for (const [k, b] of buckets) {
        if (b.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size >= MAX_BUCKETS) buckets.clear();
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  bucket.count += 1;
  return {
    allowed: bucket.count <= limit,
    retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
  };
};
