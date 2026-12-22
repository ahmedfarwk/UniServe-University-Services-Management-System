"use server";

import { notFound, redirect } from "next/navigation";

import { assignRequestTo } from "@/features/requests/assign-request";
import { REQUEST_NUMBER } from "@/features/requests/request-details";
import { requestClientKey } from "@/lib/auth/current-user";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export type AssignState = {
  attempt: number;
  /** The choice's own error, shown under the field. */
  error?: string;
  /** `reload`: the page is out of date, so the form is hidden until it is reloaded. */
  formError?: { title: string; detail?: string; reload?: boolean };
};

const ID_MAX = 64;

const field = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};

/**
 * Assign or reassign a Request (US-14, SFR-15, design §6.3). Who acts comes from the session;
 * the form says only which request, who the page showed as its assignee and who was chosen,
 * and the transaction checks all of it again (lib/authz).
 */
export async function assignAction(previous: AssignState, data: FormData): Promise<AssignState> {
  const rawNumber = field(data, "requestNumber").slice(0, 20);
  const requestNumber = REQUEST_NUMBER.test(rawNumber) ? rawNumber : null;
  const user = await requireCapability("assignRequests", {
    returnTo: requestNumber ? `/requests/${requestNumber}` : "/admin/requests",
  });
  if (!requestNumber) notFound();
  const attempt = previous.attempt + 1;

  const staffId = field(data, "staffId");
  const expected = field(data, "expected");
  if (staffId === "" || staffId.length > ID_MAX) {
    return { attempt, error: "Choose who should handle it." };
  }
  if (expected.length > ID_MAX) notFound();

  const result = await assignRequestTo(db, {
    actor: user,
    requestNumber,
    staffId,
    expectedAssigneeId: expected === "" ? null : expected,
    clientKey: await requestClientKey(),
  });
  // Says whom this admin chose, so the page confirms it only while that person still has it.
  if (result.ok) redirect(`/requests/${requestNumber}?assigned=${encodeURIComponent(staffId)}`);
  switch (result.reason) {
    case "notFound":
      notFound();
    case "invalid":
      return { attempt, error: result.error };
    case "conflict":
      return {
        attempt,
        formError: {
          title: "This request was assigned by someone else",
          detail: "Reload to see who has it now, then reassign it if it still needs changing.",
          reload: true,
        },
      };
    case "notAllowed":
      return {
        attempt,
        formError: {
          title: "This request can’t be assigned now",
          detail: "It may have been completed or rejected since the page loaded.",
          reload: true,
        },
      };
  }
}
