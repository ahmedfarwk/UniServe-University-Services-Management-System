"use server";

import { notFound, redirect } from "next/navigation";

import type { DialogFormState } from "@/components/app/action-dialog";
import {
  createService,
  setServiceActive,
  updateService,
} from "@/features/services/manage-services";
import { requestClientKey } from "@/lib/auth/current-user";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

/**
 * Service management (US-12, design §5). Who acts comes from the session; the form says only
 * which service and what to change, and the transaction checks all of it again against the
 * database (lib/authz/service-rules.ts). Anyone but an admin, and an unknown service, gets
 * "not found".
 */
export type ServiceFormState = DialogFormState;

const field = (data: FormData, key: string, max = 2048) => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
};

/** The service the form is about, or a generic not-found. */
function serviceIdOf(data: FormData): number {
  const raw = field(data, "serviceId", 16);
  if (!/^[1-9]\d{0,8}$/.test(raw)) notFound();
  return Number(raw);
}

const servicePage = (id: number, done: string) => `/admin/services/${id}?done=${done}`;

const STALE: ServiceFormState["formError"] = {
  title: "This service has changed since the page loaded",
  detail:
    "Another admin may have changed it. Nothing you typed was saved. Reload to see it now, then make your change again.",
  reload: true,
};

/** What was typed, to fill the form again after a refusal. */
function typed(data: FormData) {
  return {
    name: field(data, "name", 200),
    description: field(data, "description", 2048),
    categoryId: field(data, "categoryId", 16),
    requiresLocation: field(data, "requiresLocation", 8),
  };
}

export async function createServiceAction(
  previous: ServiceFormState,
  data: FormData,
): Promise<ServiceFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/services" });
  const values = typed(data);
  const result = await createService(db, {
    actor: user,
    input: values,
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(servicePage(result.id, "created"));
  if (result.reason === "notAllowed") notFound();
  return { attempt: previous.attempt + 1, values, fieldErrors: result.fieldErrors };
}

export async function updateServiceAction(
  previous: ServiceFormState,
  data: FormData,
): Promise<ServiceFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/services" });
  const serviceId = serviceIdOf(data);
  const values = typed(data);
  const result = await updateService(db, {
    actor: user,
    serviceId,
    version: field(data, "version", 40),
    input: values,
    clientKey: await requestClientKey(),
  });
  if (result.ok)
    redirect(servicePage(serviceId, result.changed.length > 0 ? "saved" : "unchanged"));
  const attempt = previous.attempt + 1;
  switch (result.reason) {
    case "invalid":
      return { attempt, values, fieldErrors: result.fieldErrors };
    case "stale":
      return { attempt, values, formError: STALE };
    case "notAllowed":
    case "notFound":
      notFound();
  }
}

export async function setServiceActiveAction(
  previous: ServiceFormState,
  data: FormData,
): Promise<ServiceFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/services" });
  const serviceId = serviceIdOf(data);
  const active = field(data, "active", 8);
  if (active !== "true" && active !== "false") notFound();
  const result = await setServiceActive(db, {
    actor: user,
    serviceId,
    active: active === "true",
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(servicePage(serviceId, active === "true" ? "activated" : "deactivated"));
  if (result.reason === "unchanged") {
    return {
      attempt: previous.attempt + 1,
      formError: {
        title: `This service is already ${active === "true" ? "active" : "deactivated"}`,
        detail: "Another admin may have changed it since the page loaded. Reload to see it now.",
        reload: true,
      },
    };
  }
  notFound();
}
