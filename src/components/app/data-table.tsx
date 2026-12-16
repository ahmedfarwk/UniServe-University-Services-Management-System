import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A scrollable, keyboard-reachable region holding a plain semantic table. */
export function TableFrame({
  label,
  className,
  children,
}: { label: string } & ComponentProps<"div">) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn("overflow-x-auto rounded-b-panel", className)}
    >
      {children}
    </div>
  );
}

export function Table({ className, ...props }: ComponentProps<"table">) {
  return <table className={cn("w-full border-collapse text-small", className)} {...props} />;
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "h-10 border-b border-line bg-paper/60 px-4 text-left text-caption font-semibold whitespace-nowrap text-ink-muted first:pl-5 last:pr-5",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      className={cn("border-b border-line px-4 py-3 align-middle first:pl-5 last:pr-5", className)}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn(
        "transition-[background-color] duration-150 hover:bg-petrol-50/50 [&:last-child>td]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}
