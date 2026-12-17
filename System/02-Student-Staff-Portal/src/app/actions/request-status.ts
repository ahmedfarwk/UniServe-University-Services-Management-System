"use server";

import { notFound, redirect } from "next/navigation";

import { changeRequestStatus } from "@/features/requests/change-status";
import { REQUEST_NUMBER } from "@/features/requests/request-details";
import { requestClientKey } from "@/lib/auth/current-user";
import { requireCapability } from "@/lib/authz/require";
import type { RequestStatus } from "@/lib/domain/status";
import { db } from "@/lib/prisma";

export type StatusState = {
  attempt: number;
  /** The rejection reason's own error, shown under its field. */
  error?: string;
  /** `reload`: the page is out of date, so its buttons are hidden until it is reloaded. */
  formError?: { title: string; detail?: string; reload?: boolean };
};

const STATUSES: readonly RequestStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"];
const RAW_REASON_MAX = 20_000;

const field = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};
const status = (value: string): RequestStatus | null =>
  (STATUSES as readonly string[]).includes(value) ? (value as RequestStatus) : null;

/**
 * Change a Request's status (US-09, US-10, SFR-11, SFR-12). Who acts comes from the session;
 * the form says only which request, the status the user saw and the one they chose, and all
 * of that is checked again in the transaction (lib/authz, lib/domain/status): the assigned
 * staff member, or an admin (design §7).
 */
export async function changeStatusAction(
  previous: StatusState,
  data: FormData,
): Promise<StatusState> {
  const rawNumber = field(data, "requestNumber").slice(0, 20);
  const requestNumber = REQUEST_NUMBER.test(rawNumber) ? rawNumber : null;
  const user = await requireCapability("changeRequestStatus", {
    returnTo: requestNumber ? `/requests/${requestNumber}` : "/queue",
  });
  const expected = status(field(data, "expected"));
  const to = status(field(data, "to"));
  if (!requestNumber || !expected || !to) notFound();
  const attempt = previous.attempt + 1;

  const reason = field(data, "reason");
  if (reason.length > RAW_REASON_MAX) {
    return { attempt, error: "Keep the reason to 500 characters or fewer." };
  }

  const result = await changeRequestStatus(db, {
    actor: user,
    requestNumber,
    expected,
    to,
    reason: to === "REJECTED" ? reason : undefined,
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(`/requests/${requestNumber}?updated=${to}`);
  switch (result.reason) {
    case "notFound":
      notFound();
    case "invalid":
      return { attempt, error: result.error };
    case "conflict":
      return {
        attempt,
        formError: {
          title: "This request was updated by someone else",
          detail: "Reload to see the latest version, then try again if it still needs doing.",
          reload: true,
        },
      };
    case "notAllowed":
      return {
        attempt,
        formError: {
          title: "You can’t change this request",
          detail:
            user.role === "ADMIN"
              ? "It may have changed since the page loaded; reload to see where it stands."
              : "Only the staff member it is assigned to can change it, and only to the next step. It may have been reassigned; reload to see who has it now.",
          reload: true,
        },
      };
  }
}
