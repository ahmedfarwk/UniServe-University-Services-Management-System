import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { DepartmentSign, departmentKind } from "@/components/app/department-sign";

import type { CatalogueCategory } from "../catalogue";

/** One way in per Service Category, straight to that category in the catalogue. */
export function CategoryShortcuts({ categories }: { categories: CatalogueCategory[] }) {
  if (categories.length === 0) return null;
  return (
    <section aria-labelledby="find-title">
      <h2 id="find-title" className="mb-3 text-section font-bold text-ink">
        Find a service
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {categories.map((c) => (
          <li key={c.id}>
            <Link
              href={`/services?category=${c.id}`}
              className="group flex h-full items-center gap-4 rounded-panel border border-line bg-surface p-4 transition-[border-color] duration-150 hover:border-petrol-700"
            >
              <DepartmentSign kind={departmentKind(c.department.name)} size="lg" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-ink group-hover:text-petrol-700">
                  {c.name}
                </span>
                <span className="block text-small text-ink-muted">
                  {c.department.name} · {c.services.length}{" "}
                  {c.services.length === 1 ? "service" : "services"}
                </span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-5 shrink-0 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
