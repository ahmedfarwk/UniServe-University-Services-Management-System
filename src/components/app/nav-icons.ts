import {
  Bell,
  ChartColumn,
  House,
  Inbox,
  LayoutGrid,
  ListChecks,
  ListTodo,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/** Nav items name their icon by key, so server and client components can share them. */
export const NAV_ICONS = {
  home: House,
  services: LayoutGrid,
  requests: ListChecks,
  notifications: Bell,
  queue: Inbox,
  dashboard: ChartColumn,
  allRequests: ListTodo,
  catalogue: LayoutGrid,
  users: UsersRound,
} satisfies Record<string, LucideIcon>;

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof NAV_ICONS;
  count?: number;
  /** What the count counts, for screen readers ("3 unread"). */
  countNoun?: string;
};
export type ShellUser = { name: string; detail: string };

export function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
