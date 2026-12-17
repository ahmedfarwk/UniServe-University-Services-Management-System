import type { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/authz/request-rules";
import { ownNotifications, visibleRequests } from "@/lib/authz/scope";

import { lockNotificationsOf } from "./notify";

/** Like My Requests (spec §9): twenty to a page. */
export const NOTIFICATIONS_PAGE_SIZE = 20;

export type NotificationRow = {
  id: number;
  message: string;
  isRead: boolean;
  createdAt: Date;
  requestNumber: string;
  requestTitle: string;
};

export type NotificationPage = {
  rows: NotificationRow[];
  total: number;
  unread: number;
  page: number;
  pageCount: number;
  /** The newest notification on any page, so "mark all as read" covers only what was shown. */
  newestId: number | null;
};

/**
 * A user's own Notifications (UFR-13): addressed to them and about a Request they may still
 * see (lib/authz/scope.ts), so a misfiled one can never reveal someone else's request. Every
 * function here, the navigation count and Home's panel use this same scope.
 */
export async function listNotifications(
  db: PrismaClient,
  actor: Actor,
  requestedPage: number,
): Promise<NotificationPage> {
  const where = ownNotifications(actor);
  return db.$transaction(async (tx) => {
    // Every notification with a lower id than the newest one read here has committed.
    await lockNotificationsOf(tx, actor.id);
    const [total, unread, newest] = await Promise.all([
      tx.notification.count({ where }),
      tx.notification.count({ where: { ...where, isRead: false } }),
      tx.notification.findFirst({ where, orderBy: { id: "desc" }, select: { id: true } }),
    ]);
    const pageCount = Math.max(1, Math.ceil(total / NOTIFICATIONS_PAGE_SIZE));
    const page = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), pageCount);
    const rows = await tx.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * NOTIFICATIONS_PAGE_SIZE,
      take: NOTIFICATIONS_PAGE_SIZE,
      select: {
        id: true,
        message: true,
        isRead: true,
        createdAt: true,
        request: { select: { requestNumber: true, title: true } },
      },
    });
    return {
      rows: rows.map((n) => ({
        id: n.id,
        message: n.message,
        isRead: n.isRead,
        createdAt: n.createdAt,
        requestNumber: n.request.requestNumber,
        requestTitle: n.request.title,
      })),
      total,
      unread,
      page,
      pageCount,
      newestId: newest?.id ?? null,
    };
  });
}

export function countUnread(db: PrismaClient, actor: Actor): Promise<number> {
  return db.notification.count({ where: { ...ownNotifications(actor), isRead: false } });
}

/** True when the notification is the user's own (read now, or already). */
export async function markRead(db: PrismaClient, actor: Actor, id: number): Promise<boolean> {
  if (!Number.isSafeInteger(id) || id < 1) return false;
  await db.notification.updateMany({
    where: { ...ownNotifications(actor), id, isRead: false },
    data: { isRead: true },
  });
  return (await db.notification.count({ where: { ...ownNotifications(actor), id } })) === 1;
}

/**
 * Marks read every notification up to the newest one the user was shown. listNotifications
 * guarantees nothing with a lower id was still being written when the page was read.
 */
export async function markAllRead(db: PrismaClient, actor: Actor, upToId: number): Promise<number> {
  if (!Number.isSafeInteger(upToId) || upToId < 1) return 0;
  const { count } = await db.notification.updateMany({
    where: { ...ownNotifications(actor), isRead: false, id: { lte: upToId } },
    data: { isRead: true },
  });
  return count;
}

/** Opening a request answers the viewer's notifications about it. */
export async function markRequestRead(
  db: PrismaClient,
  actor: Actor,
  requestNumber: string,
): Promise<number> {
  const { count } = await db.notification.updateMany({
    where: {
      userId: actor.id,
      request: { ...visibleRequests(actor), requestNumber },
      isRead: false,
    },
    data: { isRead: true },
  });
  return count;
}
