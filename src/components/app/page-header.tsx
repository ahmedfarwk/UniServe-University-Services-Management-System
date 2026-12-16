import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Every page opens the same way: a title, one plain sentence, actions on the right. */
export function PageHeader({
  title,
  description,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}
    >
      <div className="min-w-0">
        <h1 className="text-title font-bold text-ink lg:text-title-lg">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-[62ch] text-body text-ink-muted">{description}</p>
        ) : null}
      </div>
      {children ? <div className="flex shrink-0 flex-wrap gap-2">{children}</div> : null}
    </header>
  );
}
