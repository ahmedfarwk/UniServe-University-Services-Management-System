import { cn } from "@/lib/utils";

/** Request Numbers and Student Codes: the only text set in mono, never translated. */
export function Code({ children, className }: { children: string; className?: string }) {
  return (
    <span
      translate="no"
      className={cn(
        "font-mono text-[0.9em] whitespace-nowrap font-semibold tracking-[0.01em] tabular-nums",
        className,
      )}
    >
      {children}
    </span>
  );
}
