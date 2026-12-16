import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A resting placeholder: no shimmer sweep, a slow opacity breath that stops under reduced motion. */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-control bg-line/70", className)}
      {...props}
    />
  );
}
