"use server";

import { notFound, redirect } from "next/navigation";

import {
  changeRole,
  clearLockout,
  createAccount,
  resetPassword,
  setAccountActive,
  type AccountRefusal,
} from "@/features/users/manage-accounts";
import { requestClientKey } from "@/lib/auth/current-user";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

/**
 * Account management (US-15, design §6.7). Who acts comes from the session; the form says
 * only which account and what to change, and the transaction checks all of it again against
 * the database (lib/authz/account-rules.ts). A refusal that would reveal nothing useful to a
 * non-admin answers "not found".
 */
export type AccountFormState = {
  attempt: number;
  fieldErrors?: Record<string, string>;
  /** What was typed, to fill the form again after a refusal. Never a password. */
  values?: Record<string, string>;
  /** `reload`: the page is out of date, so the form is hidden until it is reloaded. */
  formError?: { title: string; detail?: string; reload?: boolean };
};

const ID_MAX = 64;

const field = (data: FormData, key: string, max = 1024) => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
};

const BUSY: AccountFormState["formError"] = {
  title: "The service is busy. Try again.",
  detail: "Nothing has changed. Wait a moment, then send it again.",
};

/** The account the form is about: its id, or a generic not-found. */
function targetOf(data: FormData): string {
  const id = field(data, "userId", ID_MAX + 1);
  if (id === "" || id.length > ID_MAX) notFound();
  return id;
}

const accountPage = (id: string, done: string) =>
  `/admin/users/${encodeURIComponent(id)}?done=${done}`;

function refused(attempt: number, reason: AccountRefusal): AccountFormState {
  switch (reason) {
    case "notAllowed":
    case "notFound":
      notFound();
    case "self":
      return {
        attempt,
        formError: {
          title: "You can’t do this to your own account",
          detail:
            "To change your own password, use Change password in the menu. Another admin can change this account.",
        },
      };
    case "lastAdmin":
      return {
        attempt,
        formError: {
          title: "This is the only active admin",
          detail:
            "UniServe always keeps an active admin. Make another account an admin, or activate one, first.",
          reload: true,
        },
      };
    case "unchanged":
      return {
        attempt,
        formError: {
          title: "This account has already changed",
          detail: "Another admin may have changed it since the page loaded. Reload to see it now.",
          reload: true,
        },
      };
  }
}

export async function createAccountAction(
  previous: AccountFormState,
  data: FormData,
): Promise<AccountFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/users" });
  const attempt = previous.attempt + 1;
  const values = {
    role: field(data, "role", 16),
    username: field(data, "username", 100),
    fullName: field(data, "fullName", 200),
    employeeId: field(data, "employeeId", 100),
    departmentId: field(data, "departmentId", 16),
  };
  const result = await createAccount(db, {
    actor: user,
    input: { ...values, password: field(data, "password") },
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(accountPage(result.id, "created"));
  switch (result.reason) {
    case "invalid":
      return { attempt, values, fieldErrors: result.fieldErrors };
    case "busy":
      return { attempt, values, formError: BUSY };
    case "notAllowed":
      notFound();
  }
}

export async function resetPasswordAction(
  previous: AccountFormState,
  data: FormData,
): Promise<AccountFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/users" });
  const userId = targetOf(data);
  const attempt = previous.attempt + 1;
  const result = await resetPassword(db, {
    actor: user,
    userId,
    password: field(data, "password"),
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(accountPage(userId, "reset"));
  switch (result.reason) {
    case "invalid":
      return { attempt, fieldErrors: result.fieldErrors };
    case "busy":
      return { attempt, formError: BUSY };
    default:
      return refused(attempt, result.reason);
  }
}

export async function setActiveAction(
  previous: AccountFormState,
  data: FormData,
): Promise<AccountFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/users" });
  const userId = targetOf(data);
  const active = field(data, "active", 8);
  if (active !== "true" && active !== "false") notFound();
  const result = await setAccountActive(db, {
    actor: user,
    userId,
    active: active === "true",
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(accountPage(userId, active === "true" ? "activated" : "deactivated"));
  return refused(previous.attempt + 1, result.reason);
}

export async function changeRoleAction(
  previous: AccountFormState,
  data: FormData,
): Promise<AccountFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/users" });
  const userId = targetOf(data);
  const attempt = previous.attempt + 1;
  const values = {
    role: field(data, "role", 16),
    departmentId: field(data, "departmentId", 16),
    employeeId: field(data, "employeeId", 100),
  };
  const result = await changeRole(db, {
    actor: user,
    userId,
    input: values,
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(accountPage(userId, "role"));
  if (result.reason === "invalid") return { attempt, values, fieldErrors: result.fieldErrors };
  return refused(attempt, result.reason);
}

export async function clearLockoutAction(
  previous: AccountFormState,
  data: FormData,
): Promise<AccountFormState> {
  const user = await requireCapability("manageServicesAndUsers", { returnTo: "/admin/users" });
  const userId = targetOf(data);
  const result = await clearLockout(db, {
    actor: user,
    userId,
    clientKey: await requestClientKey(),
  });
  if (result.ok) redirect(accountPage(userId, "unlocked"));
  return refused(previous.attempt + 1, result.reason);
}
