"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronRight, MapPin, Search, SearchX, X } from "lucide-react";

import { DepartmentSign, departmentKind } from "@/components/app/department-sign";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import {
  MAX_QUERY_LENGTH,
  catalogueAddress,
  filterCatalogue,
  type CatalogueCategory,
} from "../catalogue";

const addressFor = catalogueAddress;

const count = (n: number) => `${n} ${n === 1 ? "service" : "services"}`;

/**
 * Search and category filter over the active catalogue. Without JavaScript it is a plain GET
 * form and links, answered by the server; with it, results follow every keystroke and the
 * address keeps up, so a filtered view can be bookmarked or shared.
 */
export function ServiceCatalogue({
  categories,
  initialQuery,
  initialCategoryId,
}: {
  categories: CatalogueCategory[];
  initialQuery: string;
  initialCategoryId: number | null;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const deferredQuery = useDeferredValue(query);
  const searchInput = useRef<HTMLInputElement>(null);

  const result = useMemo(
    () => filterCatalogue(categories, { query: deferredQuery, categoryId }),
    [categories, deferredQuery, categoryId],
  );
  // Per-category counts follow the search, so the chips show where the matches are.
  const matchesByCategory = useMemo(() => {
    const all = filterCatalogue(categories, { query: deferredQuery, categoryId: null });
    return new Map(all.categories.map((c) => [c.id, c.services.length]));
  }, [categories, deferredQuery]);
  const allMatches = [...matchesByCategory.values()].reduce((a, b) => a + b, 0);
  const selected = categories.find((c) => c.id === categoryId);

  function update(nextQuery: string, nextCategory: number | null) {
    setQuery(nextQuery);
    setCategoryId(nextCategory);
    window.history.replaceState(null, "", addressFor(nextQuery, nextCategory));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update(query, categoryId);
  }

  const status =
    result.total === 0
      ? `No services match${deferredQuery.trim() ? ` “${deferredQuery.trim()}”` : ""}.`
      : `Showing ${count(result.total)}${selected ? ` in ${selected.name}` : ""}${
          deferredQuery.trim() ? ` for “${deferredQuery.trim()}”` : ""
        }.`;

  // Screen readers hear the result once typing pauses, not after every key.
  const [announced, setAnnounced] = useState(status);
  useEffect(() => {
    const timer = window.setTimeout(() => setAnnounced(status), 500);
    return () => window.clearTimeout(timer);
  }, [status]);

  return (
    <div className="mt-8 flex flex-col gap-6">
      <form
        role="search"
        action="/services"
        method="get"
        onSubmit={onSubmit}
        className="flex min-w-0 flex-col gap-4"
      >
        {categoryId !== null ? <input type="hidden" name="category" value={categoryId} /> : null}
        <Field hint="Search by name, what it’s for, or department.">
          <FieldLabel>Search services</FieldLabel>
          <div className="relative flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-[1.125rem] -translate-y-1/2 text-ink-muted"
              />
              <Input
                ref={searchInput}
                type="search"
                name="q"
                value={query}
                maxLength={MAX_QUERY_LENGTH}
                onChange={(e) => update(e.target.value, categoryId)}
                autoComplete="off"
                spellCheck={false}
                placeholder="For example: transcript, Wi-Fi, air-conditioning"
                className="pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    update("", categoryId);
                    searchInput.current?.focus();
                  }}
                  className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-control text-ink-muted hover:bg-petrol-50 hover:text-ink"
                >
                  <X aria-hidden="true" className="size-4" />
                  <span className="sr-only">Clear search</span>
                </button>
              ) : null}
            </div>
            <Button type="submit" variant="secondary" className="max-sm:hidden">
              Search
            </Button>
          </div>
        </Field>

        <nav aria-label="Service categories" className="min-w-0">
          {/* One sideways-scrolling row on phones, so the results stay near the top. */}
          <ul className="relative flex flex-wrap gap-2 max-sm:-mx-5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-5 max-sm:pb-1">
            <li className="shrink-0">
              <CategoryChip
                href={addressFor(query, null)}
                current={categoryId === null}
                onSelect={() => update(query, null)}
                label="All categories"
                matches={allMatches}
              />
            </li>
            {categories.map((c) => (
              <li key={c.id} className="shrink-0">
                <CategoryChip
                  href={addressFor(query, c.id)}
                  current={categoryId === c.id}
                  onSelect={() => update(query, c.id)}
                  label={c.name}
                  matches={matchesByCategory.get(c.id) ?? 0}
                />
              </li>
            ))}
          </ul>
        </nav>
      </form>

      {/* With no results the empty state says it; the line would only repeat it. */}
      {result.total > 0 ? (
        <p aria-hidden="true" className="text-small text-ink-muted" data-testid="result-status">
          {status}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {announced}
      </p>

      {result.total === 0 ? (
        <div className="rounded-panel border border-line bg-surface">
          <EmptyState
            icon={SearchX}
            title={
              deferredQuery.trim()
                ? `No services match “${deferredQuery.trim()}”`
                : "No services in this category"
            }
            action={
              <Button variant="secondary" size="sm" onClick={() => update("", null)}>
                Show all services
              </Button>
            }
          >
            {categoryId === null
              ? "Try a shorter word or check the spelling."
              : "Try a shorter word, check the spelling, or look in all categories."}
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-10">
          {result.categories.map((c) => (
            <section key={c.id} aria-labelledby={`category-${c.id}`} data-category={c.name}>
              <div className="mb-4 flex items-center gap-3">
                <DepartmentSign kind={departmentKind(c.department.name)} />
                <div className="min-w-0">
                  <h2 id={`category-${c.id}`} className="text-section font-bold text-ink">
                    {c.name}
                  </h2>
                  <p className="text-small text-ink-muted">{c.department.name}</p>
                </div>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {c.services.map((s) => (
                  <li
                    key={s.id}
                    data-service={s.name}
                    className="group relative flex h-full flex-col gap-2 rounded-panel border border-line bg-surface p-5 transition-[border-color] duration-150 hover:border-petrol-700"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-bold text-ink group-hover:text-petrol-700">
                        {/* The link covers the whole card; its name stays the service's name. */}
                        <Link
                          href={`/services/${s.id}/new`}
                          className="outline-none after:absolute after:inset-0 after:rounded-panel after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700"
                        >
                          {s.name}
                        </Link>
                      </h3>
                      <ChevronRight
                        aria-hidden="true"
                        className="mt-0.5 size-5 shrink-0 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5"
                      />
                    </div>
                    <p className="text-small text-ink-muted">{s.description}</p>
                    {s.requiresLocation ? (
                      <p className="mt-auto flex items-center gap-1.5 pt-1 text-caption font-semibold text-ink">
                        <MapPin aria-hidden="true" className="size-3.5 text-petrol-700" />
                        You’ll say where the problem is
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function CategoryChip({
  href,
  current,
  onSelect,
  label,
  matches,
}: {
  href: string;
  current: boolean;
  onSelect: () => void;
  label: string;
  matches: number;
}) {
  return (
    <a
      href={href}
      aria-current={current ? "true" : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        onSelect();
      }}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-small font-semibold transition-[border-color,background-color,color] duration-150",
        current
          ? "border-petrol-700 bg-petrol-700 text-white"
          : matches === 0
            ? "border-line bg-surface text-ink-muted hover:border-petrol-700"
            : "border-control-line bg-surface text-ink hover:border-petrol-700 hover:bg-petrol-50",
      )}
    >
      {label}
      <span
        className={cn(
          "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-micro font-bold tabular-nums",
          current ? "bg-white text-petrol-900" : "bg-paper text-ink",
        )}
      >
        <span aria-hidden="true">{matches}</span>
        <span className="sr-only">{`, ${count(matches)}`}</span>
      </span>
    </a>
  );
}
