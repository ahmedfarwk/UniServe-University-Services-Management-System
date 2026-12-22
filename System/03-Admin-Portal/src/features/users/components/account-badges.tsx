import { CircleCheck, CircleSlash, KeyRound, LockKeyhole } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * An account's state, always as icon plus words (design §8.2): never colour alone. The tones
 * borrow the status palette: active reads as completed, deactivated as neutral, a temporary
 * password as pending (it waits for the user), a lockout as rejected.
 */
const BADGES = {
  active: { label: "Active", icon: CircleCheck, tone: "bg-completed-tint text-completed-ink" },
  inactive: {
    label: "Deactivated",
    icon: CircleSlash,
    tone: "border border-control-line bg-paper text-ink",
  },
  temporary: {
    label: "Temporary password",
    icon: KeyRound,
    tone: "bg-pending-tint text-pending-ink",
  },
  locked: {
    label: "Sign-in locked",
    icon: LockKeyhole,
    tone: "bg-rejected-tint text-rejected-ink",
  },
} satisfies Record<string, { label: string; icon: LucideIcon; tone: string }>;

export type AccountBadgeKind = keyof typeof BADGES;

export function AccountBadge({
  kind,
  label,
  className,
}: {
  kind: AccountBadgeKind;
  /** Overrides the words, e.g. "Locked until 14:05". */
  label?: string;
  className?: string;
}) {
  const { label: fallback, icon: Icon, tone } = BADGES[kind];
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-control px-2.5 text-small font-semibold whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {label ?? fallback}
    </span>
  );
}

/** Every badge an account carries, in reading order. */
export function AccountBadges({
  isActive,
  mustChangePassword,
  lockedUntil,
}: {
  isActive: boolean;
  mustChangePassword: boolean;
  lockedUntil: Date | null;
}) {
  return (
    <span className="flex flex-wrap gap-2">
      <AccountBadge kind={isActive ? "active" : "inactive"} />
      {mustChangePassword ? <AccountBadge kind="temporary" /> : null}
      {lockedUntil ? (
        <AccountBadge
          kind="locked"
          label={`Sign-in locked until ${formatTime(lockedUntil.toISOString())}`}
        />
      ) : null}
    </span>
  );
}

export const ROLE_LABEL = { STUDENT: "Student", STAFF: "Staff member", ADMIN: "Admin" } as const;
