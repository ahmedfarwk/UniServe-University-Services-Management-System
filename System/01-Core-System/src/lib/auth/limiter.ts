/**
 * Runs at most `max` jobs at once; extra jobs wait in arrival order.
 * A finishing job hands its slot straight to the next waiter, so a newcomer
 * can't slip in between and push the count over the limit. Past `maxWaiting` queued
 * jobs, new work is refused with BusyError.
 */
export class BusyError extends Error {
  override name = "BusyError";
}

export function createLimiter(
  max: number,
  { maxWaiting = Infinity }: { maxWaiting?: number } = {},
) {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async function limit<T>(work: () => Promise<T>): Promise<T> {
    if (running < max) {
      running += 1;
    } else {
      // A burst beyond the queue fails fast instead of piling up memory-hungry hashes.
      if (waiting.length >= maxWaiting) throw new BusyError("The service is busy. Try again.");
      await new Promise<void>((resolve) => waiting.push(resolve)); // slot handed over; count unchanged
    }
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
