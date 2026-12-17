"use server";

import { redirect } from "next/navigation";

import { createRequest } from "@/features/requests/create-request";
import type { RequestField } from "@/features/requests/request-input";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export type CreateRequestState = {
  attempt: number;
  fieldErrors?: Partial<Record<RequestField, string>>;
  error?: { title: string; detail?: string };
};

const text = (data: FormData, key: string, max: number) => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
};

/**
 * Send a Request (US-04). The student comes from the session, never from the form; the
 * service id from the form is only a choice, checked again inside the transaction.
 */
export async function createRequestAction(
  previous: CreateRequestState,
  data: FormData,
): Promise<CreateRequestState> {
  const rawService = text(data, "serviceId", 12);
  const serviceId = /^[1-9]\d{0,8}$/.test(rawService) ? Number(rawService) : null;
  const user = await requireCapability("submitRequest", {
    returnTo: serviceId ? `/services/${serviceId}/new` : "/services",
  });
  const attempt = previous.attempt + 1;
  if (serviceId === null) return unavailable(attempt);

  const result = await createRequest(db, {
    studentId: user.id,
    serviceId,
    // A little over each limit, so the length messages still show; never unbounded.
    title: text(data, "title", 400),
    description: text(data, "description", 4000),
    location: text(data, "location", 400),
  });
  if (result.ok) {
    redirect(`/requests?sent=${result.requestNumber}${result.duplicate ? "&again=1" : ""}`);
  }
  switch (result.reason) {
    case "invalid":
      return { attempt, fieldErrors: result.fieldErrors };
    case "unavailable":
      return unavailable(attempt);
    case "notAllowed":
      return {
        attempt,
        error: {
          title: "Your request wasn’t sent",
          detail: "This account can’t send requests. Sign in again with your student account.",
        },
      };
    case "numbersExhausted":
      return {
        attempt,
        error: {
          title: "Your request wasn’t sent",
          detail:
            "UniServe has used every request number it can give (999,999), so it can’t take new requests. Your text is still here: copy it and contact the university’s IT office.",
        },
      };
  }
}

function unavailable(attempt: number): CreateRequestState {
  return {
    attempt,
    error: {
      title: "This service isn’t taking requests right now",
      detail:
        "It may have been closed while you were writing. Your text is still here, so you can copy it before choosing another service.",
    },
  };
}
