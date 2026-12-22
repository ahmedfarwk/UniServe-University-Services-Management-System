import { CircleCheck, CircleSlash, MapPin } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * A service's state, always as icon plus words (design §8.2): never colour alone. Active
 * borrows the completed tone, deactivated the neutral one, as account badges do; the location
 * badge is information, not a state, so it stays neutral and quiet.
 */
export function ServiceStatusBadge({
  isActive,
  className,
}: {
  isActive: boolean;
  className?: string;
}) {
  const Icon = isActive ? CircleCheck : CircleSlash;
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-control px-2.5 text-small font-semibold whitespace-nowrap",
        isActive
          ? "bg-completed-tint text-completed-ink"
          : "border border-control-line bg-paper text-ink",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {isActive ? "Active" : "Deactivated"}
    </span>
  );
}

export function LocationBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-control px-2.5 text-small whitespace-nowrap text-ink-muted ring-1 ring-line ring-inset",
        className,
      )}
    >
      <MapPin aria-hidden="true" className="size-4" />
      Asks for a location
    </span>
  );
}
