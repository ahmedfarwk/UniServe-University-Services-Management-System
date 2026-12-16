import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

const link =
  "inline-flex min-h-11 items-center gap-1 rounded-button border border-control-line bg-surface px-3 text-small font-semibold text-ink hover:border-petrol-700 hover:bg-petrol-50";

/** Previous and next links for a list split into pages; `hrefFor` keeps the list's filters. */
export function Pagination({
  page,
  pageCount,
  hrefFor,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={link} rel="prev">
          <ChevronLeft aria-hidden="true" className="size-4" />
          Previous<span className="sr-only"> page</span>
        </Link>
      ) : (
        <span />
      )}
      <p className="text-small text-ink-muted">
        Page {page} of {pageCount}
      </p>
      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} className={link} rel="next">
          Next<span className="sr-only"> page</span>
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
