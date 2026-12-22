import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, SearchX, SquarePlus } from "lucide-react";

import { ArrivalHeading } from "@/components/app/arrival-heading";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Panel } from "@/components/app/panel";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import {
  categoryOptions,
  listServices,
  SERVICES_PAGE_SIZE,
} from "@/features/services/admin-services";
import { ServiceForm } from "@/features/services/components/service-form";
import { ServicesFilters } from "@/features/services/components/services-filters";
import { ServicesTable } from "@/features/services/components/services-table";
import {
  parseServicesParams,
  servicesAddress,
  type ServicesParams,
} from "@/features/services/services-params";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "Services" };

/**
 * Services (US-12, design §8.1): every university service, deactivated ones too, with search
 * and filters, and the form that creates one (?create=1). Each service opens on its own page,
 * where it is edited, deactivated or activated.
 */
export default async function ServicesPage({ searchParams }: PageProps<"/admin/services">) {
  const raw = await searchParams;
  const params = parseServicesParams(raw);
  const creating = raw.create === "1";
  const user = await requireCapability("manageServicesAndUsers", {
    returnTo: creating ? "/admin/services?create=1" : servicesAddress(params),
  });
  return (
    <RoleShell user={user} current="/admin/services">
      <PageHeader
        title="Services"
        description="What students can ask for, by category and department. Open a service to edit it, or to take it out of the catalogue."
      >
        {creating ? null : (
          <Button asChild>
            <Link href="/admin/services?create=1#create">
              <SquarePlus aria-hidden="true" />
              Create service
            </Link>
          </Button>
        )}
      </PageHeader>
      {creating ? <CreatePanel /> : null}
      <Services params={params} />
    </RoleShell>
  );
}

async function CreatePanel() {
  const categories = await categoryOptions(db);
  return (
    <Panel id="create" aria-labelledby="create-title" className="mt-6 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <ArrivalHeading id="create-title">Create a service</ArrivalHeading>
          <p className="mt-0.5 text-small text-ink-muted">
            Students can ask for it as soon as it is created.
          </p>
        </div>
        <Button asChild variant="quiet" size="sm">
          <Link href="/admin/services">Cancel</Link>
        </Button>
      </div>
      <Panel.Body>
        <ServiceForm mode="create" categories={categories} />
      </Panel.Body>
    </Panel>
  );
}

async function Services({ params }: { params: ServicesParams }) {
  const list = await listServices(db, params);
  const filtered =
    params.query !== "" ||
    params.status !== "all" ||
    params.categoryId !== null ||
    params.departmentId !== null;
  const first = (list.page - 1) * SERVICES_PAGE_SIZE + 1;
  const last = first + list.rows.length - 1;

  return (
    <div className="mt-6 flex flex-col gap-6">
      <ServicesFilters
        params={params}
        counts={list.counts}
        categories={list.categories}
        departments={list.departments}
      />
      <section aria-labelledby="results" className="flex flex-col gap-4">
        <h2 id="results" className="sr-only">
          Services
        </h2>
        {list.total > 0 ? (
          <p className="text-small text-ink-muted" data-testid="result-count">
            {`Showing ${first}–${last} of ${list.total} ${list.total === 1 ? "service" : "services"}.`}
          </p>
        ) : null}
        {list.total === 0 ? (
          <div className="rounded-panel border border-line bg-surface">
            {filtered ? (
              <EmptyState
                icon={SearchX}
                title="No services match"
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/admin/services">Clear the filters</Link>
                  </Button>
                }
              >
                Try another word, or clear the filters.
              </EmptyState>
            ) : (
              <EmptyState
                icon={LayoutGrid}
                title="No services yet"
                action={
                  <Button asChild size="sm">
                    <Link href="/admin/services?create=1#create">Create service</Link>
                  </Button>
                }
              >
                Create the first service students can ask for.
              </EmptyState>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-panel border border-line bg-surface">
            <ServicesTable rows={list.rows} />
          </div>
        )}
        <Pagination
          page={list.page}
          pageCount={list.pageCount}
          hrefFor={(page) => servicesAddress({ ...params, page })}
        />
      </section>
    </div>
  );
}
