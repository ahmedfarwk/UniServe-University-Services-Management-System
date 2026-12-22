import Link from "next/link";

import type { CategoryFigures } from "../dashboard";
import { adminRequestsAddress } from "../requests-params";

/** The same colours as the status badges and the department board: one colour, one status. */
const SEGMENTS = [
  { key: "pending", name: "Pending", mark: "bg-pending" },
  { key: "inProgress", name: "In progress", mark: "bg-progress" },
  { key: "completed", name: "Completed", mark: "bg-completed" },
  { key: "rejected", name: "Rejected", mark: "bg-rejected" },
] as const;

const LINK =
  "rounded-control font-semibold text-ink underline decoration-ink-muted/50 underline-offset-2 hover:text-petrol-700 hover:decoration-petrol-700 focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none";

/**
 * Requests by Service Category: the numbers in columns (the table is the data), and one bar a
 * row that shows where each category's requests stand, scaled to the busiest category. The
 * legend names the colours, and every value is also written, so nothing rests on colour. On a
 * phone each category is a short block instead of a cramped table.
 */
export function CategoryTable({ rows }: { rows: CategoryFigures[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  const th =
    "h-10 border-b border-line bg-paper/60 px-4 text-caption font-semibold whitespace-nowrap text-ink-muted first:pl-5 last:pr-5";
  const td = "border-b border-line px-4 py-3 align-middle first:pl-5 last:pr-5";
  const href = (r: CategoryFigures) => adminRequestsAddress({ categoryId: r.id, status: "all" });
  return (
    <div>
      <ul
        aria-label="Bar colours"
        className="flex flex-wrap gap-x-5 gap-y-1 px-5 pb-3 text-caption text-ink-muted"
      >
        {SEGMENTS.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className={`size-2.5 rounded-sm ${s.mark}`} />
            {s.name}
          </li>
        ))}
      </ul>

      <table className="w-full border-collapse text-small max-sm:hidden">
        <caption className="sr-only">
          Requests by service category: open, completed, rejected and in all.
        </caption>
        <thead>
          <tr>
            <th scope="col" className={`${th} text-left`}>
              Category
            </th>
            {/* The bar repeats the numbers beside it, so assistive tech skips its column. */}
            <td aria-hidden="true" className={`${th} w-[34%]`} />
            <th scope="col" className={`${th} text-right`}>
              Open
            </th>
            <th scope="col" className={`${th} text-right`}>
              Completed
            </th>
            <th scope="col" className={`${th} text-right`}>
              Rejected
            </th>
            <th scope="col" className={`${th} text-right`}>
              All
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-paper/60 [&:last-child>*]:border-b-0">
              <th scope="row" className={`${td} text-left font-normal`}>
                <Link href={href(r)} className={LINK}>
                  {r.name}
                </Link>
                <span className="block text-caption text-ink-muted">{r.departmentName}</span>
              </th>
              <td className={td} aria-hidden="true">
                <Bar row={r} max={max} />
              </td>
              <td className={`${td} text-right tabular-nums`}>{r.open}</td>
              <td className={`${td} text-right tabular-nums`}>{r.completed}</td>
              <td className={`${td} text-right tabular-nums`}>{r.rejected}</td>
              <td className={`${td} text-right font-semibold tabular-nums`}>{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul
        aria-label="Service categories"
        className="divide-y divide-line border-t border-line sm:hidden"
      >
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 px-5 py-4 text-small">
            <span>
              <Link href={href(r)} className={LINK}>
                {r.name}
              </Link>
              <span className="block text-caption text-ink-muted">{r.departmentName}</span>
            </span>
            <span aria-hidden="true" className="block">
              <Bar row={r} max={max} />
            </span>
            <span className="text-ink tabular-nums">
              {`${r.open} open, ${r.completed} completed, ${r.rejected} rejected; `}
              <b className="font-semibold">{r.total} in all</b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One category's requests as a bar, scaled to the busiest category, a segment per status. */
function Bar({ row, max }: { row: CategoryFigures; max: number }) {
  return (
    <span className="flex h-3 gap-0.5" style={{ width: `${(row.total / max) * 100}%` }}>
      {SEGMENTS.map((s) =>
        row[s.key] > 0 ? (
          <span
            key={s.key}
            title={`${s.name}: ${row[s.key]}`}
            className={`h-full min-w-1 rounded-[2px] first:rounded-l-sm last:rounded-r-sm ${s.mark}`}
            style={{ flexGrow: row[s.key], flexBasis: 0 }}
          />
        ) : null,
      )}
    </span>
  );
}
