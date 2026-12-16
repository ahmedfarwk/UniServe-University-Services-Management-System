import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

/** An empty screen is an invitation to act: say what belongs here and how to start. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 px-5 py-10 sm:items-center sm:text-center",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-12 place-items-center rounded-button bg-petrol-50 text-petrol-700"
      >
        <Icon className="size-6" />
      </span>
      <div>
        <p className="font-bold text-ink">{title}</p>
        {children ? (
          <p className="mt-1 max-w-[46ch] text-small text-ink-muted">{children}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
