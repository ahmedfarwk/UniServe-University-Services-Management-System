"use client";

import { CircleCheck, CircleSlash } from "lucide-react";

import { setServiceActiveAction } from "@/app/actions/services";
import { ActionDialog } from "@/components/app/action-dialog";

const requests = (n: number) => (n === 1 ? "1 open request" : `${n} open requests`);

/**
 * Takes a service out of the student catalogue, or puts it back, behind a dialog that says
 * what will happen before it does (US-12). Which button appears comes from the shared rules
 * (lib/authz/service-rules.ts); the server checks them again.
 */
export function ServiceActivation({
  service,
}: {
  service: {
    id: number;
    name: string;
    categoryName: string;
    isActive: boolean;
    openRequests: number;
  };
}) {
  const base = {
    reloadHref: `/admin/services/${service.id}`,
    reloadLabel: "Reload this service",
  };
  if (service.isActive) {
    return (
      <ActionDialog
        {...base}
        testId="deactivate-service-dialog"
        action={setServiceActiveAction}
        hidden={{ serviceId: String(service.id), active: "false" }}
        trigger={{ label: "Deactivate service", icon: CircleSlash }}
        title={`Deactivate ${service.name}?`}
        description={
          <>
            <p>Students stop seeing it in Services and can’t send new requests for it.</p>
            <p>
              {service.openRequests === 0
                ? "It has no open requests. Requests already finished stay in everyone’s history."
                : service.openRequests === 1
                  ? "Its open request stays as it is: the student can still follow it, and staff can still work on it to the end."
                  : `Its ${requests(service.openRequests)} stay as they are: students can still follow them, and staff can still work on them to the end.`}
            </p>
            <p>You can activate it again at any time. Nothing is deleted.</p>
          </>
        }
        confirmLabel="Deactivate service"
        pendingLabel="Deactivating…"
        tone="danger"
      />
    );
  }
  return (
    <ActionDialog
      {...base}
      testId="activate-service-dialog"
      action={setServiceActiveAction}
      hidden={{ serviceId: String(service.id), active: "true" }}
      trigger={{ label: "Activate service", icon: CircleCheck, variant: "primary" }}
      title={`Activate ${service.name}?`}
      description={
        <p>{`Students see it again in Services, under ${service.categoryName}, and can send requests for it.`}</p>
      }
      confirmLabel="Activate service"
      pendingLabel="Activating…"
    />
  );
}
