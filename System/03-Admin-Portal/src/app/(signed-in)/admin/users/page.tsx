import type { Metadata } from "next";
import Link from "next/link";
import { SearchX, UserRoundPlus, UsersRound } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Panel } from "@/components/app/panel";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { listAccounts, USERS_PAGE_SIZE } from "@/features/users/accounts";
import { AccountsTable } from "@/features/users/components/accounts-table";
import { ArrivalHeading } from "@/components/app/arrival-heading";
import { CreateAccountForm } from "@/features/users/components/create-account-form";
import { UsersFilters } from "@/features/users/components/users-filters";
import { parseUsersParams, usersAddress, type UsersParams } from "@/features/users/users-params";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "Users" };

/**
 * Users (US-15, design §8.1): every account, with search and filters, and the form that
 * creates staff and admin accounts (?create=1). Each account opens on its own page.
 */
export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  const raw = await searchParams;
  const params = parseUsersParams(raw);
  const creating = raw.create === "1";
  const user = await requireCapability("manageServicesAndUsers", {
    returnTo: creating ? "/admin/users?create=1" : usersAddress(params),
  });
  return (
    <RoleShell user={user} current="/admin/users">
      <PageHeader
        title="Users"
        description="Every account: students, staff members and admins. Open one to reset its password, change its role or deactivate it."
      >
        {creating ? null : (
          <Button asChild>
            <Link href="/admin/users?create=1#create">
              <UserRoundPlus aria-hidden="true" />
              Create account
            </Link>
          </Button>
        )}
      </PageHeader>
      {creating ? <CreatePanel /> : null}
      <Accounts actor={user} params={params} />
    </RoleShell>
  );
}

async function CreatePanel() {
  const departments = await db.department.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return (
    <Panel id="create" aria-labelledby="create-title" className="mt-6 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <ArrivalHeading id="create-title">Create a staff or admin account</ArrivalHeading>
          <p className="mt-0.5 text-small text-ink-muted">
            Students don’t need one made: they register with their student code.
          </p>
        </div>
        <Button asChild variant="quiet" size="sm">
          <Link href="/admin/users">Cancel</Link>
        </Button>
      </div>
      <Panel.Body>
        <CreateAccountForm departments={departments} />
      </Panel.Body>
    </Panel>
  );
}

async function Accounts({ actor, params }: { actor: Actor; params: UsersParams }) {
  const list = await listAccounts(db, actor, params);
  const filtered =
    params.query !== "" ||
    params.role !== "all" ||
    params.status !== "all" ||
    params.departmentId !== null;
  const first = (list.page - 1) * USERS_PAGE_SIZE + 1;
  const last = first + list.rows.length - 1;

  return (
    <div className="mt-6 flex flex-col gap-6">
      <UsersFilters params={params} counts={list.counts} departments={list.departments} />
      <section aria-labelledby="results" className="flex flex-col gap-4">
        <h2 id="results" className="sr-only">
          Accounts
        </h2>
        {list.total > 0 ? (
          <p className="text-small text-ink-muted" data-testid="result-count">
            {`Showing ${first}–${last} of ${list.total} ${list.total === 1 ? "account" : "accounts"}.`}
          </p>
        ) : null}
        {list.total === 0 ? (
          <div className="rounded-panel border border-line bg-surface">
            {filtered ? (
              <EmptyState
                icon={SearchX}
                title="No accounts match"
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/admin/users">Clear the filters</Link>
                  </Button>
                }
              >
                Try another name or username, or clear the filters.
              </EmptyState>
            ) : (
              <EmptyState icon={UsersRound} title="No accounts yet">
                Create a staff or admin account to get started. Students appear here once they
                register.
              </EmptyState>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-panel border border-line bg-surface">
            <AccountsTable rows={list.rows} viewerId={actor.id} />
          </div>
        )}
        <Pagination
          page={list.page}
          pageCount={list.pageCount}
          hrefFor={(page) => usersAddress({ ...params, page })}
        />
      </section>
    </div>
  );
}
