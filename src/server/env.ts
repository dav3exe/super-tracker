import { z } from "zod";

// An empty value in .env means "not set".
const optional = (schema: z.ZodString) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const envSchema = z.object({
  HELIUS_API_KEY: z.string().min(1, "HELIUS_API_KEY is required"),
  // Birdeye is only the fallback chart source, so the app runs without it.
  BIRDEYE_API_KEY: optional(z.string()),
  BIRDEYE_API_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().default("https://public-api.birdeye.so")
  ),
  // The free plan gives 1,000,000 credits a month, about 33,000 a day.
  // Empty means "not set"; coercing "" would give 0 and block every request.
  HELIUS_DAILY_CREDIT_BUDGET: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().positive().default(30_000)
  ),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/**
 * Server-only configuration. Read on first use rather than at import so a
 * build without secrets still compiles; the first request then fails with a
 * message that names the missing variable.
 */
export const getEnv = (): Env => {
  if (!cached) {
    const result = envSchema.safeParse(process.env);
    if (!result.success) {
      const problems = result.error.issues.map((issue) => issue.message).join("; ");
      throw new Error(`Invalid server environment: ${problems}`);
    }
    cached = result.data;
  }
  return cached;
};
