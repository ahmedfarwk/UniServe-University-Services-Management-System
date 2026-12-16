import { hashPassword } from "@/lib/auth/password";

/** The production cost (design §3.1): one hash takes a few hundred milliseconds. */
const FULL_COST = String(2 ** 17);

/** Runs `make` with the full hashing cost; the cost is read when each hash starts. */
export function atFullCost<T>(make: () => T): T {
  const previous = process.env.PASSWORD_HASH_COST;
  process.env.PASSWORD_HASH_COST = FULL_COST;
  try {
    return make();
  } finally {
    process.env.PASSWORD_HASH_COST = previous;
  }
}

/**
 * Fills the password queue (2 running, 20 waiting) with full-cost hashes, so for the next few
 * hundred milliseconds every further password check is refused as busy.
 */
export function fillPasswordQueue(): Promise<string[]> {
  return Promise.all(atFullCost(() => Array.from({ length: 22 }, () => hashPassword("filler 1"))));
}
