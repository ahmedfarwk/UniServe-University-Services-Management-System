import type { Prisma } from "@/generated/prisma/client";

import type { Actor } from "./request-rules";

/**
 * The Requests a user may see, as a query filter: the same rule as canViewRequest, so a list
 * and a single page can never disagree. Staff without a department match nothing.
 */
export function visibleRequests(actor: Actor): Prisma.ServiceRequestWhereInput {
  switch (actor.role) {
    case "STUDENT":
      return { studentId: actor.id };
    case "STAFF":
      return actor.departmentId === null
        ? { id: { lt: 0 } }
        : { service: { category: { departmentId: actor.departmentId } } };
    case "ADMIN":
      return {};
  }
}

/**
 * A user's own Notifications, about Requests they may still see: a notification filed against
 * someone else's request (a bug, or a staff member who changed role) is never shown.
 */
export function ownNotifications(actor: Actor): Prisma.NotificationWhereInput {
  return { userId: actor.id, request: visibleRequests(actor) };
}
