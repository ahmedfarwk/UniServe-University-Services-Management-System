import { cn } from "@/lib/utils";
import {
  Building2,
  GraduationCap,
  MessageSquareText,
  Wifi,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** Departments are told apart by pictograms on a petrol sign tile, never by colour. */
export const DEPARTMENT_ICONS: Record<string, LucideIcon> = {
  "student-affairs": GraduationCap,
  it: Wifi,
  maintenance: Wrench,
  quality: MessageSquareText,
  other: Building2,
};

/** The pictogram for each seeded Department, by name; any other Department gets the default. */
const KIND_BY_DEPARTMENT: Record<string, string> = {
  "Student Affairs Office": "student-affairs",
  "IT Services": "it",
  "Facilities Maintenance": "maintenance",
  "Quality Assurance Office": "quality",
};

export function departmentKind(departmentName: string): string {
  return KIND_BY_DEPARTMENT[departmentName] ?? "other";
}

export function DepartmentSign({
  kind,
  size = "md",
  className,
}: {
  kind: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Icon = DEPARTMENT_ICONS[kind] ?? Building2;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center bg-petrol-900 text-white",
        size === "sm" && "size-8 rounded-control [&_svg]:size-4",
        size === "md" && "size-10 rounded-md [&_svg]:size-5",
        size === "lg" && "size-12 rounded-button [&_svg]:size-6",
        className,
      )}
    >
      <Icon strokeWidth={2} />
    </span>
  );
}
