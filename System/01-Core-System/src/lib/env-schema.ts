import { z } from "zod";

/** Treats empty strings from .env files as "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const postgresUrl = z
  .string({ error: "is required" })
  .regex(/^postgres(ql)?:\/\//, { error: "must be a postgresql:// connection URL" });

const envSchema = z.object({
  DATABASE_URL: postgresUrl,
  DATABASE_URL_TEST: optional(postgresUrl),
  DATABASE_URL_SHADOW: optional(postgresUrl),
  APP_URL: z
    .string()
    .regex(/^https?:\/\/[^\s/]+/, { error: "must be an http:// or https:// URL" })
    .default("http://localhost:3000"),
  SEED_DEMO_PASSWORD: optional(z.string().min(12, { error: "must be at least 12 characters" })),
  // How many reverse proxies in front of the app may be trusted for X-Forwarded-For (0 = none).
  TRUSTED_PROXY_HOPS: z.preprocess(
    (value) => (value === "" || value === undefined ? 0 : value),
    z.coerce
      .number({ error: "must be a whole number from 0 to 5" })
      .int({ error: "must be a whole number from 0 to 5" })
      .min(0, { error: "must be a whole number from 0 to 5" })
      .max(5, { error: "must be a whole number from 0 to 5" }),
  ),
});

export type Env = z.infer<typeof envSchema>;

export class EnvError extends Error {
  override name = "EnvError";
}

/**
 * Validates environment variables. Error messages name each invalid variable
 * and the rule it broke, but never include the variable's value.
 */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `- ${issue.path.join(".")} ${issue.message}`);
  throw new EnvError(`Invalid environment configuration:\n${problems.join("\n")}`);
}
