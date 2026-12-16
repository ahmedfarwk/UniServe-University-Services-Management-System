import { describe, expect, test } from "vitest";

import { parseEnv } from "@/lib/env-schema";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/uniserve",
  APP_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  test("accepts a complete environment", () => {
    expect(parseEnv(valid).APP_URL).toBe("http://localhost:3000");
  });

  test("rejects a missing DATABASE_URL by name", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  test("rejects a non-postgres DATABASE_URL", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL/);
  });

  test("rejects an APP_URL that is not an http(s) URL", () => {
    expect(() => parseEnv({ ...valid, APP_URL: "localhost" })).toThrow(/APP_URL/);
  });

  test("rejects a SEED_DEMO_PASSWORD shorter than 12 characters", () => {
    expect(() => parseEnv({ ...valid, SEED_DEMO_PASSWORD: "short" })).toThrow(/SEED_DEMO_PASSWORD/);
  });

  test("never includes secret values in the error message", () => {
    expect.assertions(2);
    try {
      parseEnv({
        ...valid,
        DATABASE_URL: "mysql://admin:leakme@x/db",
        SEED_DEMO_PASSWORD: "leak2",
      });
    } catch (error) {
      expect(String(error)).not.toContain("leakme");
      expect(String(error)).not.toContain("leak2");
    }
  });

  test("treats an empty SEED_DEMO_PASSWORD as unset", () => {
    expect(parseEnv({ ...valid, SEED_DEMO_PASSWORD: "" }).SEED_DEMO_PASSWORD).toBeUndefined();
  });

  test("defaults APP_URL to http://localhost:3000 when unset", () => {
    expect(parseEnv({ ...valid, APP_URL: undefined }).APP_URL).toBe("http://localhost:3000");
  });

  test("TRUSTED_PROXY_HOPS defaults to 0 and must be a small whole number", () => {
    expect(parseEnv(valid).TRUSTED_PROXY_HOPS).toBe(0);
    expect(parseEnv({ ...valid, TRUSTED_PROXY_HOPS: "1" }).TRUSTED_PROXY_HOPS).toBe(1);
    expect(() => parseEnv({ ...valid, TRUSTED_PROXY_HOPS: "-1" })).toThrow(/TRUSTED_PROXY_HOPS/);
    expect(() => parseEnv({ ...valid, TRUSTED_PROXY_HOPS: "abc" })).toThrow(/TRUSTED_PROXY_HOPS/);
  });
});
