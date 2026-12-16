import { cache, type ReactNode } from "react";

import { countUnread } from "@/features/notifications/notifications";
import type { AuthUser } from "@/lib/auth/sessions";
import { can } from "@/lib/authz/capabilities";
import { db } from "@/lib/prisma";

import type { NavItem } from "./nav-icons";
import { StudentShell } from "./student-shell";
import { WorkShell } from "./work-shell";

/** Each role's destinations. Later batches add theirs here, so every page shows the same nav. */
const NAV: Record<AuthUser["role"], NavItem[]> = {
  STUDENT: [
    { href: "/home", label: "Home", icon: "home" },
    { href: "/services", label: "Services", icon: "services" },
    { href: "/requests", label: "My requests", icon: "requests" },
    { href: "/notifications", label: "Notifications", icon: "notifications" },
  ],
  STAFF: [
    { href: "/queue", label: "Queue", icon: "queue" },
    { href: "/notifications", label: "Notifications", icon: "notifications" },
  ],
  ADMIN: [
    { href: "/admin", label: "Overview", icon: "dashboard" },
    { href: "/admin/requests", label: "All requests", icon: "allRequests" },
    { href: "/admin/services", label: "Services", icon: "catalogue" },
    { href: "/admin/users", label: "Users", icon: "users" },
  ],
};

/** A staff member's department name, looked up once per request. */
export const getDepartmentName = cache(async (departmentId: number | null) =>
  departmentId
    ? ((await db.department.findUnique({ where: { id: departmentId }, select: { name: true } }))
        ?.name ?? null)
    : null,
);

/** The signed-in frame for the user's role: navigation, their name, and sign-out. */
export async function RoleShell({
  user,
  current,
  children,
}: {
  user: AuthUser;
  /** The nav entry to mark as this page, or none (account pages such as Change password). */
  current?: string;
  children: ReactNode;
}) {
  // Read on every page load (design §6.6), with the same scope as the Notifications page.
  const unread = can(user.role, "viewNotifications") ? await countUnread(db, user) : 0;
  const nav = NAV[user.role].map((item) =>
    item.href === "/notifications" && unread > 0
      ? { ...item, count: unread, countNoun: "unread" }
      : item,
  );
  if (user.role === "STUDENT") {
    return (
      <StudentShell
        nav={nav}
        current={current ?? ""}
        user={{ name: user.fullName, detail: user.studentCode ?? "" }}
      >
        {children}
      </StudentShell>
    );
  }
  const detail =
    user.role === "ADMIN"
      ? "Administrator"
      : ((await getDepartmentName(user.departmentId)) ?? "Staff");
  return (
    <WorkShell nav={nav} current={current ?? ""} user={{ name: user.fullName, detail }}>
      {children}
    </WorkShell>
  );
}
