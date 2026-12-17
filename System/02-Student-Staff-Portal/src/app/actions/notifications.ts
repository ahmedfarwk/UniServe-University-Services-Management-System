"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { markAllRead, markRead } from "@/features/notifications/notifications";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export type MarkState = { done: number };

const id = (data: FormData, key: string): number | null => {
  const value = data.get(key);
  return typeof value === "string" && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : null;
};

/** Mark one Notification as read (UFR-13): only the signed-in user's own. */
export async function markNotificationReadAction(
  previous: MarkState,
  data: FormData,
): Promise<MarkState> {
  const user = await requireCapability("viewNotifications", { returnTo: "/notifications" });
  const notification = id(data, "notificationId");
  if (!notification || !(await markRead(db, user, notification))) notFound();
  revalidatePath("/", "layout");
  return { done: previous.done + 1 };
}

/**
 * Mark as read everything up to the newest notification the page showed, so one that
 * arrived since stays unread.
 */
export async function markAllNotificationsReadAction(
  previous: MarkState,
  data: FormData,
): Promise<MarkState> {
  const user = await requireCapability("viewNotifications", { returnTo: "/notifications" });
  const upTo = id(data, "upToId");
  if (upTo) await markAllRead(db, user, upTo);
  revalidatePath("/", "layout");
  return { done: previous.done + 1 };
}
