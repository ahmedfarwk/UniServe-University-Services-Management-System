/** Sign-in throttling rules (design §3.1), kept pure so they can be tested on their own. */
export const WINDOW_MS = 15 * 60_000;
export const LOCK_MS = 15 * 60_000;
export const MAX_FAILURES = 5;
export const SLOWDOWN_FROM = 20;
export const MAX_SLOWDOWN_MS = 5_000;
export const MAX_REGISTRATION_FAILURES = 10;

/**
 * Given recent failures for one identifier and client key (newest first), returns when
 * the block ends, or null. Five failures within 15 minutes block the pair for 15 minutes
 * after the fifth.
 */
export function blockedUntil(failuresNewestFirst: Date[], now: number): Date | null {
  const fifth = failuresNewestFirst[MAX_FAILURES - 1];
  const newest = failuresNewestFirst[0];
  if (!fifth || !newest) return null;
  if (newest.getTime() - fifth.getTime() > WINDOW_MS) return null;
  const until = newest.getTime() + LOCK_MS;
  return until > now ? new Date(until) : null;
}

/** From 20 failures for one identifier (from anywhere), each attempt waits longer, up to 5 s. */
export function slowdownMs(failures: number): number {
  if (failures < SLOWDOWN_FROM) return 0;
  return Math.min(MAX_SLOWDOWN_MS, (failures - SLOWDOWN_FROM + 1) * 250);
}
