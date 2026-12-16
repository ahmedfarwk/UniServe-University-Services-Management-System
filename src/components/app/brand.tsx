import { cn } from "@/lib/utils";

/** The UniServe mark: a route bending into a U, ending at the signal stop. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="var(--petrol-900)" />
      <path
        d="M10 8v9a6 6 0 0 0 12 0v-5"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="22" cy="8.5" r="3.25" fill="var(--signal)" />
    </svg>
  );
}

export function BrandName({ className }: { className?: string }) {
  return (
    <span translate="no" className={cn("text-[1.125rem] font-bold tracking-[-0.01em]", className)}>
      UniServe
    </span>
  );
}
