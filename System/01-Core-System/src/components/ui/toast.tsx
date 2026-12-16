import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CircleCheck } from "lucide-react";

/**
 * How a confirmation looks after a successful change. The toaster that shows and
 * dismisses it arrives with the first form (batch B1); this is the visual part.
 */
export function ToastView({
  title,
  live = true,
  children,
  className,
}: {
  title: string;
  /** Set false when a live region around the toast already announces it. */
  live?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={live ? "status" : undefined}
      data-surface="petrol"
      className={cn(
        "flex w-full max-w-sm items-start gap-3 rounded-panel bg-petrol-900 p-4 text-white shadow-float",
        className,
      )}
    >
      <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-signal" />
      <div className="min-w-0 text-small">
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-0.5 text-ink-on-petrol-muted">{children}</div> : null}
      </div>
    </div>
  );
}
