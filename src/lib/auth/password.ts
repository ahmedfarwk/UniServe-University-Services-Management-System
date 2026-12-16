import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

import { BusyError, createLimiter } from "./limiter";

/**
 * Password hashing (design §3.1): async scrypt with OWASP settings
 * N = 2^17, r = 8, p = 1, a 32-byte salt and a 64-byte key.
 * Stored as `scrypt$N$r$p$salt$hash`; verification reads the settings from the
 * stored value, so the cost can be raised later without breaking old hashes.
 */
const DEFAULT_COST = 2 ** 17;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const SALT_BYTES = 32;
const KEY_BYTES = 64;
// N = 2^17, r = 8 needs 128 * N * r = 128 MiB; Node's default limit is 32 MiB.
const MAX_MEMORY = 256 * 1024 * 1024;
const MAX_CONCURRENT_HASHES = 2;
// About 20 queued hashes is a few seconds of waiting; beyond that, answer "busy" at once.
const MAX_WAITING_HASHES = 20;

function hashCost(): number {
  // A lower cost is honoured only under the test runner, never in the app.
  if (process.env.NODE_ENV !== "test") return DEFAULT_COST;
  const requested = Number(process.env.PASSWORD_HASH_COST);
  const isPowerOfTwo =
    Number.isInteger(requested) && requested >= 2 && (requested & (requested - 1)) === 0;
  return isPowerOfTwo ? requested : DEFAULT_COST;
}

/** Caps concurrent scrypt calls so a burst of sign-ins can't exhaust memory. */
const withHashSlot = createLimiter(MAX_CONCURRENT_HASHES, { maxWaiting: MAX_WAITING_HASHES });

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return withHashSlot(
    () =>
      new Promise((resolve, reject) => {
        scrypt(
          password.normalize("NFKC"),
          salt,
          KEY_BYTES,
          { ...options, maxmem: MAX_MEMORY },
          (error, key) => (error ? reject(error) : resolve(key)),
        );
      }),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const N = hashCost();
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, { N, r: BLOCK_SIZE, p: PARALLELISM });
  return [
    "scrypt",
    N,
    BLOCK_SIZE,
    PARALLELISM,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

/**
 * Returns false for a wrong password or a malformed stored value. Throws BusyError when the
 * hashing queue is full: the password was never checked, so callers must not count it as wrong.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  const salt = Buffer.from(parts[4] ?? "", "base64");
  const expected = Buffer.from(parts[5] ?? "", "base64");
  const valid =
    Number.isInteger(N) &&
    Number.isInteger(r) &&
    Number.isInteger(p) &&
    N! >= 2 &&
    N! <= 2 ** 20 &&
    r! >= 1 &&
    r! <= 32 &&
    p! >= 1 &&
    p! <= 16 &&
    salt.length === SALT_BYTES &&
    expected.length === KEY_BYTES;
  if (!valid) return false;
  try {
    const actual = await derive(password, salt, { N: N!, r: r!, p: p! });
    return timingSafeEqual(actual, expected);
  } catch (error) {
    if (error instanceof BusyError) throw error;
    return false;
  }
}

/**
 * True when a stored hash is weaker than today's settings (a lower cost, other block or
 * parallelism settings, another format), so sign-in should replace it. A hash made with a
 * higher cost is kept: an upgrade never weakens it.
 */
export function needsRehash(stored: string): boolean {
  const [scheme, N, r, p] = stored.split("$");
  const cost = Number(N);
  return (
    scheme !== "scrypt" ||
    !Number.isInteger(cost) ||
    cost < hashCost() ||
    Number(r) !== BLOCK_SIZE ||
    Number(p) !== PARALLELISM
  );
}

// Random salt and key fixed for the life of the process: comparing against them costs one
// full scrypt and can never succeed. Built without hashing, so it can't fail when busy.
const DUMMY_SALT = randomBytes(SALT_BYTES).toString("base64");
const DUMMY_KEY = randomBytes(KEY_BYTES).toString("base64");

/**
 * The stored-hash stand-in for unknown, inactive and wrong-role accounts (design §3.1), so
 * every failed sign-in runs the same scrypt with today's settings.
 */
export function dummyHash(): string {
  return ["scrypt", hashCost(), BLOCK_SIZE, PARALLELISM, DUMMY_SALT, DUMMY_KEY].join("$");
}
