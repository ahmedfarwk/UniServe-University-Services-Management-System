import { describe, expect, test } from "vitest";
import { BusyError } from "@/lib/auth/limiter";
import { dummyHash, hashPassword, needsRehash, verifyPassword } from "@/lib/auth/password";

// NODE_ENV is "test" under Vitest, so a low cost keeps these tests fast.
process.env.PASSWORD_HASH_COST = "1024";

describe("password hashing", () => {
  test("produces the scrypt$N$r$p$salt$hash format with a random salt", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).toMatch(/^scrypt\$1024\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain("correct horse battery");
  });

  test("verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
    expect(await verifyPassword("correct horse batterY", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  test("reads the cost settings from the stored hash, not from the environment", async () => {
    const stored = await hashPassword("another secret pw");
    process.env.PASSWORD_HASH_COST = "2048";
    try {
      expect(await verifyPassword("another secret pw", stored)).toBe(true);
    } finally {
      process.env.PASSWORD_HASH_COST = "1024";
    }
  });

  test("a full hashing queue is reported as busy, never as a wrong password", async () => {
    const stored = await hashPassword("correct horse battery");
    // 2 hashes run and 20 wait; everything after that is refused at once.
    const filling = Array.from({ length: 22 }, () => hashPassword("filler password 1"));
    await expect(verifyPassword("correct horse battery", stored)).rejects.toBeInstanceOf(BusyError);
    await Promise.all(filling);
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
  });

  test("treats a malformed stored hash as a failed match", async () => {
    for (const bad of [
      "",
      "plain",
      "scrypt$x$8$1$aa$bb",
      "bcrypt$1$2$3$4$5",
      "scrypt$1024$8$1$$",
      // A 5-byte salt with a correctly sized 64-byte key: only the salt is wrong.
      "scrypt$1024$8$1$c2hvcnQ=$" + "A".repeat(86) + "==",
    ]) {
      expect(await verifyPassword("whatever", bad)).toBe(false);
    }
  });

  test("ignores PASSWORD_HASH_COST outside tests", async () => {
    const env = process.env as Record<string, string | undefined>;
    const original = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      expect(await hashPassword("production password")).toMatch(/^scrypt\$131072\$8\$1\$/);
    } finally {
      env.NODE_ENV = original;
    }
  }, 20_000);
});

describe("upgrading outdated hashes", () => {
  test("a hash made with today's settings needs no upgrade", async () => {
    expect(needsRehash(await hashPassword("lantern-orbit-figs"))).toBe(false);
  });

  test("a hash with a lower cost, or another format, is upgraded at the next sign-in", async () => {
    process.env.PASSWORD_HASH_COST = "512";
    const weak = await hashPassword("lantern-orbit-figs");
    process.env.PASSWORD_HASH_COST = "1024";
    expect(needsRehash(weak)).toBe(true);
    expect(needsRehash("bcrypt$whatever")).toBe(true);
  });

  test("a hash with a higher cost than today's is kept, never weakened", async () => {
    process.env.PASSWORD_HASH_COST = "2048";
    const stronger = await hashPassword("lantern-orbit-figs");
    process.env.PASSWORD_HASH_COST = "1024";
    expect(needsRehash(stronger)).toBe(false);
    expect(needsRehash("scrypt$1024$4$1$c2FsdA==$aGFzaA==")).toBe(true);
    expect(needsRehash("scrypt$junk$8$1$c2FsdA==$aGFzaA==")).toBe(true);
  });
});

describe("the dummy hash for unknown accounts", () => {
  test("is ready without hashing anything, uses today's settings and never matches", async () => {
    const stored = dummyHash();
    expect(stored).toMatch(/^scrypt\$1024\$8\$1\$/);
    expect(needsRehash(stored)).toBe(false);
    expect(await verifyPassword("anything at all", stored)).toBe(false);
  });
});
