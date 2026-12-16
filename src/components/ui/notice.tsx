import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

const tones = {
  info: { icon: Info, className: "border-petrol-100 bg-petrol-50 text-petrol-900" },
  success: {
    icon: CircleCheck,
    className: "border-completed-line bg-completed-tint text-completed-ink",
  },
  error: {
    icon: CircleAlert,
    className: "border-rejected-line bg-rejected-tint text-rejected-ink",
  },
} as const;

/** An inline message about the page or a form. Errors are announced at once. */
export function Notice({
  tone = "info",
  title,
  titleId,
  live = true,
  children,
  className,
}: {
  tone?: keyof typeof tones;
  title: string;
  titleId?: string;
  /** Set false when the notice is announced another way (for example by taking focus). */
  live?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const { icon: Icon, className: toneClass } = tones[tone];
  return (
    <div
      role={live ? (tone === "error" ? "alert" : "status") : undefined}
      className={cn("flex gap-3 rounded-panel border p-4", toneClass, className)}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <p id={titleId} className="font-semibold">
          {title}
        </p>
        {children ? <div className="mt-1 text-small text-ink">{children}</div> : null}
      </div>
    </div>
  );
}
