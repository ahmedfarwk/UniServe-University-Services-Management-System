import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { DepartmentSign, departmentKind } from "@/components/app/department-sign";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { RoleShell } from "@/components/app/role-shell";
import { getServiceForRequest } from "@/features/services/service-for-request";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

import { RequestForm } from "./request-form";

const SERVICE_ID = /^[1-9]\d{0,8}$/;

/** Each form's tab names its service. Unknown ids get a plain title; the page itself 404s. */
export async function generateMetadata({
  params,
}: PageProps<"/services/[serviceId]/new">): Promise<Metadata> {
  const { serviceId } = await params;
  const service = SERVICE_ID.test(serviceId)
    ? await getServiceForRequest(db, Number(serviceId))
    : null;
  return { title: service ? `New request: ${service.name}` : "New request" };
}

const STEPS = [
  { title: "Sent", text: "Your request gets a number and starts as Pending." },
  { title: "Assigned", text: "The department gives it to a staff member, who starts work." },
  {
    title: "Finished",
    text: "It’s completed, or rejected with a reason. You’ll get a notification at each step.",
  },
];

export default async function NewRequestPage({ params }: PageProps<"/services/[serviceId]/new">) {
  const { serviceId: raw } = await params;
  const serviceId = SERVICE_ID.test(raw) ? Number(raw) : null;
  const user = await requireCapability("submitRequest", {
    returnTo: serviceId ? `/services/${serviceId}/new` : "/services",
  });
  // An unknown or inactive service is simply not here.
  const service = serviceId ? await getServiceForRequest(db, serviceId) : null;
  if (!service) notFound();
  const department = service.category.department.name;

  return (
    <RoleShell user={user} current="/services">
      <Link
        href="/services"
        className="-ml-1 mb-4 inline-flex min-h-11 items-center gap-1 rounded-button px-1 text-small font-semibold text-petrol-700 underline-offset-2 hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        All services
      </Link>
      <PageHeader
        title="New request"
        description="Tell the department what you need. You can follow it on My requests once it’s sent."
      />

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel aria-labelledby="form-title" className="min-w-0">
          <div className="flex items-start gap-4 border-b border-line px-5 py-4">
            <DepartmentSign kind={departmentKind(department)} size="lg" />
            <div className="min-w-0">
              <h2
                id="form-title"
                className="text-section font-bold text-ink"
                data-testid="service-name"
              >
                {service.name}
              </h2>
              <p className="mt-0.5 text-small text-ink-muted">{service.description}</p>
              <p className="mt-2 text-small text-ink">
                Goes to{" "}
                <span className="font-semibold" data-testid="service-department">
                  {department}
                </span>
                <span className="text-ink-muted"> · {service.category.name}</span>
              </p>
            </div>
          </div>
          <Panel.Body className="py-6">
            <RequestForm serviceId={service.id} requiresLocation={service.requiresLocation} />
          </Panel.Body>
        </Panel>

        <Panel aria-labelledby="next-title" className="self-start">
          <Panel.Header title={<span id="next-title">What happens next</span>} />
          <Panel.Body>
            <ol className="flex flex-col gap-4">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-petrol-50 text-small font-bold text-petrol-700"
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 text-small">
                    <span className="block font-semibold text-ink">{step.title}</span>
                    <span className="text-ink-muted">{step.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel.Body>
        </Panel>
      </div>
    </RoleShell>
  );
}
