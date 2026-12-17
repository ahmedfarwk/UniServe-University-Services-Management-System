import Link from "next/link";

import { cn } from "@/lib/utils";

import { queueAddress, type QueueParams, type QueueView } from "../queue-params";

const VIEWS: { value: QueueView; label: string }[] = [
  { value: "mine", label: "Assigned to me" },
  { value: "department", label: "My department" },
];

/**
 * The queue's two views as links, each with its own address (design §8.1). The count is the
 * open requests on that view, whatever the search, so it is the same as on a fresh visit.
 */
export function QueueViews({
  params,
  counts,
}: {
  params: QueueParams;
  counts: Record<QueueView, number>;
}) {
  return (
    <nav aria-label="Queue views" className="border-b border-line">
      <ul className="flex gap-1">
        {VIEWS.map((v) => {
          const current = v.value === params.view;
          return (
            <li key={v.value}>
              <Link
                // A new view starts from its defaults; the search is kept.
                href={queueAddress({ view: v.value, query: params.query, sort: params.sort })}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative -mb-px flex h-11 items-center gap-2 border-b-[3px] px-3 text-small font-semibold transition-[color,border-color] duration-150",
                  current
                    ? "border-petrol-700 text-ink"
                    : "border-transparent text-ink-muted hover:border-line hover:text-ink",
                )}
              >
                {v.label}
                <span className="rounded-full bg-paper px-2 text-caption text-ink-muted tabular-nums">
                  <span aria-hidden="true">{counts[v.value]}</span>
                  <span className="sr-only">{`, ${counts[v.value]} open`}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
