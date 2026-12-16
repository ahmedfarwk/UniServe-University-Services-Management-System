import { expect, test } from "vitest";
import { BusyError, createLimiter } from "@/lib/auth/limiter";

test("never runs more than the limit at once, even when new work arrives as a slot frees", async () => {
  const limit = createLimiter(2);
  let running = 0;
  let peak = 0;
  const releases: (() => void)[] = [];
  const job = (): Promise<void> =>
    limit(async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise<void>((resolve) => releases.push(resolve));
      running -= 1;
    });

  const late: Promise<void>[] = [];
  // Two jobs finish in the same tick while two more wait. Each finishing job
  // hands its slot to a waiter; a newcomer arriving in that moment must queue.
  const first = job().then(() => {
    late.push(job());
  });
  const others = [job(), job(), job()];
  await new Promise((resolve) => setTimeout(resolve, 0));
  releases.shift()!();
  releases.shift()!();
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    releases.shift()?.();
  }
  await Promise.all([first, ...others, ...late]);
  expect(late).toHaveLength(1);
  expect(peak).toBe(2);
});

test("a failing job frees its slot", async () => {
  const limit = createLimiter(1);
  await expect(limit(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
  await expect(limit(async () => "ok")).resolves.toBe("ok");
});

test("past the waiting limit, new work fails at once with BusyError", async () => {
  const limit = createLimiter(1, { maxWaiting: 1 });
  let release!: () => void;
  const running = limit(() => new Promise<void>((resolve) => (release = resolve)));
  const waiting = limit(async () => "second");
  await expect(limit(async () => "third")).rejects.toBeInstanceOf(BusyError);
  release();
  await running;
  await expect(waiting).resolves.toBe("second");
});
