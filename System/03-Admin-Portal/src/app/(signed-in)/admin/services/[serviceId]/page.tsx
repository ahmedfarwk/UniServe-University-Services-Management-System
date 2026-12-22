import { type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ListTodo } from "lucide-react";

import { FocusOnArrival } from "@/components/app/focus-on-arrival";
import { ForgetParams } from "@/components/app/forget-params";
import { Panel } from "@/components/app/panel";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { adminRequestsAddress } from "@/features/admin/requests-params";
import {
  getServiceDetails,
  type ServiceDetails,
  type ServiceEventAction,
} from "@/features/services/admin-services";
import { LocationBadge, ServiceStatusBadge } from "@/features/services/components/service-badges";
import { ServiceActivation } from "@/features/services/components/service-activation";
import { ServiceForm } from "@/features/services/components/service-form";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import { formatDate, formatTime } from "@/lib/format";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "Service" };

type Done = "created" | "saved" | "unchanged" | "activated" | "deactivated";
const DONE: Done[] = ["created", "saved", "unchanged", "activated", "deactivated"];

const EVENT_LABEL: Record<ServiceEventAction, string> = {
  SERVICE_CREATED: "Created",
  SERVICE_UPDATED: "Changed",
  SERVICE_ACTIVATED: "Activated",
  SERVICE_DEACTIVATED: "Deactivated",
};

const CATEGORY_LOCKED = (n: number) =>
  `Can’t be changed: ${n === 1 ? "its request belongs" : `its ${n} requests belong`} to this category’s department. To offer it elsewhere, create a new service in the other category.`;

/**
 * One service (US-12, design §5): edit it, and take it out of the student catalogue or put it
 * back. Anyone but an active admin, and any unknown service, gets not found.
 */
export default async function ServicePage({
  params,
  searchParams,
}: PageProps<"/admin/services/[serviceId]">) {
  const { serviceId } = await params;
  const query = await searchParams;
  const user = await requireCapability("manageServicesAndUsers", {
    returnTo: `/admin/services/${encodeURIComponent(serviceId)}`,
  });
  if (!/^[1-9]\d{0,8}$/.test(serviceId)) notFound();
  const done =
    typeof query.done === "string" && DONE.includes(query.done as Done)
      ? (query.done as Done)
      : null;
  return (
    <RoleShell user={user} current="/admin/services">
      <Link
        href="/admin/services"
        className="inline-flex min-h-11 items-center gap-1 rounded-control text-small font-semibold text-petrol-700 hover:underline focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Services
      </Link>
      <Service viewer={user} serviceId={Number(serviceId)} done={done} />
    </RoleShell>
  );
}

async function Service({
  viewer,
  serviceId,
  done,
}: {
  viewer: Actor;
  serviceId: number;
  done: Done | null;
}) {
  const service = await getServiceDetails(db, viewer, serviceId);
  if (!service) notFound();
  const notice = done ? doneNotice(done, service) : null;
  // Exactly this service's requests, by its id.
  const requestsHref = adminRequestsAddress({ serviceId: service.id, status: "all" });

  return (
    <div className="mt-3 flex flex-col gap-6">
      {done ? <ForgetParams names={["done"]} /> : null}
      {notice ? (
        <FocusOnArrival>
          <Notice tone={notice.tone ?? "success"} title={notice.title}>
            {notice.detail}
          </Notice>
        </FocusOnArrival>
      ) : null}

      <header className="flex flex-col gap-3">
        <h1 className="text-title font-bold break-words text-ink lg:text-title-lg">
          {service.name}
        </h1>
        <p className="text-small text-ink-muted">
          <span className="font-semibold text-ink">{service.categoryName}</span>
          {` · ${service.departmentName}`}
        </p>
        <span className="flex flex-wrap gap-2">
          <ServiceStatusBadge isActive={service.isActive} />
          {service.requiresLocation ? <LocationBadge /> : null}
        </span>
      </header>

      {/* Reading order on every size: availability, the form, then history; on wide screens
          the form sits on the left, beside the other two. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:items-start">
        <Panel
          aria-labelledby="availability-title"
          className="min-w-0 lg:col-start-2 lg:row-start-1"
        >
          <Panel.Header title={<span id="availability-title">Availability</span>} />
          <Panel.Body className="flex flex-col gap-4">
            <p className="text-small text-ink">
              {service.isActive
                ? "Students can see it in Services and send requests for it."
                : "Hidden from students: no new requests. Open requests stay with staff until they’re finished."}
            </p>
            <dl className="grid grid-cols-2 gap-4 text-small tabular-nums">
              <Detail term="Open requests">{String(service.openRequests)}</Detail>
              <Detail term="Requests in all">{String(service.totalRequests)}</Detail>
            </dl>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              {service.actions.deactivate || service.actions.activate ? (
                <ServiceActivation
                  service={{
                    id: service.id,
                    name: service.name,
                    categoryName: service.categoryName,
                    isActive: service.isActive,
                    openRequests: service.openRequests,
                  }}
                />
              ) : null}
              {service.totalRequests > 0 ? (
                <Button asChild variant="quiet" className="w-full sm:w-auto">
                  <Link href={requestsHref}>
                    <ListTodo aria-hidden="true" />
                    See its requests
                  </Link>
                </Button>
              ) : null}
            </div>
          </Panel.Body>
        </Panel>

        <Panel
          aria-labelledby="edit-title"
          className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1"
        >
          <Panel.Header
            title={<span id="edit-title">Edit service</span>}
            description="Changes show at once in Services and on its requests. Each request keeps its own title, description and location."
          />
          <Panel.Body>
            <ServiceForm
              mode="edit"
              serviceId={service.id}
              version={service.version}
              categories={service.categories}
              categoryLocked={
                service.actions.changeCategory ? null : CATEGORY_LOCKED(service.totalRequests)
              }
              initial={{
                name: service.name,
                description: service.description,
                categoryId: String(service.categoryId),
                requiresLocation: service.requiresLocation ? "on" : "",
              }}
            />
          </Panel.Body>
        </Panel>

        <Panel
          aria-labelledby="history-title"
          className="h-fit min-w-0 lg:col-start-2 lg:row-start-2"
        >
          <Panel.Header
            title={<span id="history-title">History</span>}
            description="The last 10 changes to this service."
          />
          {service.history.length === 0 ? (
            <Panel.Body>
              <p className="text-small text-ink-muted">
                {`Set up with the system on ${formatDate(service.createdAt.toISOString())}. No changes recorded since.`}
              </p>
            </Panel.Body>
          ) : (
            <ol className="flex flex-col" aria-label="Service history">
              {service.history.map((event, i) => (
                <li
                  key={`${event.at.toISOString()}-${i}`}
                  className="flex flex-col gap-0.5 border-b border-line px-5 py-3 text-small last:border-b-0"
                >
                  <span className="font-semibold text-ink">
                    {event.action === "SERVICE_UPDATED" && event.detail
                      ? `Changed: ${event.detail}`
                      : EVENT_LABEL[event.action]}
                    {event.actorName ? (
                      <span className="font-normal text-ink-muted">{` by ${event.actorName}`}</span>
                    ) : null}
                  </span>
                  <time
                    dateTime={event.at.toISOString()}
                    className="whitespace-nowrap text-ink-muted tabular-nums"
                  >
                    {`${formatDate(event.at.toISOString())}, ${formatTime(event.at.toISOString())}`}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-caption font-semibold text-ink-muted">{term}</dt>
      <dd className="text-section font-bold text-ink">{children}</dd>
    </div>
  );
}

/**
 * The message after a change, shown only while the service still looks that way: a reload
 * after someone else undid it says nothing rather than something untrue.
 */
function doneNotice(
  done: Done,
  s: ServiceDetails,
): { title: string; detail: string; tone?: "success" | "info" } | null {
  switch (done) {
    case "created":
      return s.isActive
        ? {
            title: "Service created",
            detail: `Students can now find ${s.name} in Services, under ${s.categoryName}.`,
          }
        : null;
    case "saved":
      return { title: "Changes saved", detail: "Students see the new details in Services now." };
    case "unchanged":
      return {
        title: "Nothing to save",
        detail: "The service already had these details.",
        tone: "info",
      };
    case "activated":
      return s.isActive
        ? {
            title: "Service activated",
            detail: `Students can find ${s.name} in Services again and send requests for it.`,
          }
        : null;
    case "deactivated":
      return s.isActive
        ? null
        : {
            title: "Service deactivated",
            detail:
              s.openRequests > 0
                ? `Students no longer see it in Services. Its ${s.openRequests === 1 ? "open request stays" : `${s.openRequests} open requests stay`} with staff, to be finished as usual.`
                : "Students no longer see it in Services, and can’t send new requests for it.",
          };
  }
}
