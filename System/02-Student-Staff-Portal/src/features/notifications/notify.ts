import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

const key = (userId: string) => `notify:${userId}`;

/**
 * Writes one Notification inside the caller's transaction. It first takes a shared lock for
 * the recipient, before the row gets its id, and holds it until the transaction commits.
 * Reading a user's notifications takes the same lock exclusively (lockNotificationsOf), so
 * every id below the newest one a page reads is already committed. That is what makes
 * "mark all as read up to the newest shown" exact. Every notification goes through here.
 */
export async function notify(
  tx: Tx,
  notification: { userId: string; requestId: number; message: string },
): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(hashtext(${key(notification.userId)}))`;
  await tx.notification.create({
    data: {
      userId: notification.userId,
      requestId: notification.requestId,
      // The database allows 500 characters; titles are at most 120, so this never cuts.
      message: notification.message.slice(0, 500),
    },
  });
}

/** Waits until notifications being written to this user have committed (see notify). */
export async function lockNotificationsOf(tx: Tx, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${key(userId)}))`;
}
