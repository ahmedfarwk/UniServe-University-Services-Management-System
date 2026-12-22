import Link from "next/link";

import { Code } from "@/components/app/request-number";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { AccountRow } from "../accounts";
import { AccountBadges, ROLE_LABEL } from "./account-badges";

const HEADINGS = ["Account", "Role", "Status", "Created"];

/**
 * Accounts as one semantic table; on phones and tablets each row becomes a card (the headings
 * move to screen-reader text). The name opens the account, and its link covers the row.
 */
export function AccountsTable({ rows, viewerId }: { rows: AccountRow[]; viewerId: string }) {
  const cell =
    "block lg:table-cell lg:border-b lg:border-line lg:px-4 lg:py-3.5 lg:align-middle lg:first:pl-5 lg:last:pr-5";
  return (
    <table
      className="relative block w-full border-collapse text-small lg:table"
      aria-label="Accounts"
      role="table"
    >
      <thead role="rowgroup" className="max-lg:sr-only">
        <tr role="row">
          {HEADINGS.map((h) => (
            <th
              key={h}
              scope="col"
              role="columnheader"
              className="h-10 border-b border-line bg-paper/60 px-4 text-left text-caption font-semibold whitespace-nowrap text-ink-muted first:pl-5 last:pr-5"
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block lg:table-row-group">
        {rows.map((r) => (
          <tr
            role="row"
            key={r.id}
            data-account={r.username ?? r.studentCode ?? r.id}
            className="relative flex flex-col gap-2 border-b border-line px-5 py-4 hover:bg-paper/60 lg:table-row lg:p-0 [&:last-child]:border-b-0 lg:[&:last-child>td]:border-b-0"
          >
            <td role="cell" className={cn(cell, "min-w-0 lg:max-w-[24rem]")}>
              <Link
                href={`/admin/users/${r.id}`}
                className="block font-bold break-words text-ink outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:after:ring-[3px] focus-visible:after:ring-petrol-700 focus-visible:after:ring-inset"
              >
                {r.fullName}
                {r.id === viewerId ? (
                  <span className="font-normal text-ink-muted"> (you)</span>
                ) : null}
              </Link>
              {r.studentCode ? (
                <Code className="block text-caption text-ink-muted">{r.studentCode}</Code>
              ) : (
                <span translate="no" className="block text-caption break-all text-ink-muted">
                  {r.username}
                </span>
              )}
            </td>
            <td role="cell" className={cell}>
              <span className="font-semibold text-ink">{ROLE_LABEL[r.role]}</span>
              {r.departmentName ? (
                <span className="text-ink-muted lg:block">
                  <span aria-hidden="true" className="lg:hidden">
                    {" · "}
                  </span>
                  {r.departmentName}
                </span>
              ) : null}
            </td>
            <td role="cell" className={cell}>
              <AccountBadges
                isActive={r.isActive}
                mustChangePassword={r.mustChangePassword}
                lockedUntil={r.lockedUntil}
              />
            </td>
            <td role="cell" className={cn(cell, "whitespace-nowrap text-ink-muted tabular-nums")}>
              <span className="lg:hidden">Created </span>
              {formatDate(r.createdAt.toISOString())}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
