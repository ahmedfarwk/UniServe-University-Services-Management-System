import type { Metadata } from "next";

import { PageHeader } from "@/components/app/page-header";
import { RoleShell } from "@/components/app/role-shell";
import { EmptyState } from "@/components/app/empty-state";
import { ServiceCatalogue } from "@/features/services/components/service-catalogue";
import {
  catalogueAddress,
  getCatalogue,
  parseCatalogueParams,
} from "@/features/services/catalogue";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";
import { Store } from "lucide-react";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage({ searchParams }: PageProps<"/services">) {
  const { query, categoryId } = parseCatalogueParams(await searchParams);
  // A visitor sent to sign in comes back to the same search, rebuilt from checked values only.
  const user = await requireCapability("submitRequest", {
    returnTo: catalogueAddress(query, categoryId),
  });

  return (
    <RoleShell user={user} current="/services">
      <Catalogue query={query} categoryId={categoryId} />
    </RoleShell>
  );
}

/** Active services only: an inactive service never reaches the page. */
async function Catalogue({ query, categoryId }: { query: string; categoryId: number | null }) {
  const categories = await getCatalogue(db);
  const services = categories.reduce((n, c) => n + c.services.length, 0);
  const departments = new Set(categories.map((c) => c.department.id)).size;

  return (
    <>
      <PageHeader
        title="University services"
        description={
          services === 0
            ? "The services you can ask the university for."
            : `${services} ${services === 1 ? "service" : "services"} from ${departments} ${
                departments === 1 ? "department" : "departments"
              }. Choose one to send a request.`
        }
      />
      {services === 0 ? (
        <div className="mt-8 rounded-panel border border-line bg-surface">
          <EmptyState icon={Store} title="No services are open right now">
            The university hasn’t opened any services for requests. Check back later.
          </EmptyState>
        </div>
      ) : (
        <ServiceCatalogue
          categories={categories}
          initialQuery={query}
          initialCategoryId={categoryId}
        />
      )}
    </>
  );
}
