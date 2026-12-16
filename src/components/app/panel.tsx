import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

function PanelRoot({ className, ...props }: ComponentProps<"section">) {
  return (
    <section className={cn("rounded-panel border border-line bg-surface", className)} {...props} />
  );
}

function PanelHeader({
  title,
  description,
  children,
  className,
  headingLevel: Heading = "h2",
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  headingLevel?: "h2" | "h3";
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4",
        className,
      )}
    >
      <div className="min-w-0">
        <Heading className="text-section font-bold text-ink">{title}</Heading>
        {description ? <p className="mt-0.5 text-small text-ink-muted">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

function PanelBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}

export const Panel = Object.assign(PanelRoot, { Header: PanelHeader, Body: PanelBody });
