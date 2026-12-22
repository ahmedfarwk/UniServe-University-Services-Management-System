"use client";

import { KeyRound, LockKeyholeOpen, ShieldCheck, UserRoundCheck, UserRoundX } from "lucide-react";

import {
  changeRoleAction,
  clearLockoutAction,
  resetPasswordAction,
  setActiveAction,
} from "@/app/actions/accounts";
import { ActionDialog } from "@/components/app/action-dialog";
import { PasswordInput } from "@/components/app/password-input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import type { AccountActions as Allowed } from "@/lib/authz/account-rules";
import { LOCK_MS } from "@/lib/auth/throttle-rules";
import type { Role } from "@/lib/authz/capabilities";

const LOCK_MINUTES = Math.round(LOCK_MS / 60_000);

const requests = (n: number) => (n === 1 ? "1 open request" : `${n} open requests`);

const PASSWORD_HINT =
  "At least 8 characters. Not a common password, and not their username or student code.";

/**
 * What an admin may do to one account, each behind a dialog that says what will happen
 * before it does (design §6.7). Which buttons appear comes from the shared rules
 * (lib/authz/account-rules.ts); the server checks them all again.
 */
export function AccountActions({
  account,
  allowed,
  departments,
}: {
  account: {
    id: string;
    fullName: string;
    role: Role;
    departmentName: string | null;
    openRequests: number;
    locked: boolean;
  };
  allowed: Allowed;
  departments: { id: number; name: string }[];
}) {
  const name = account.fullName;
  const reloadHref = `/admin/users/${account.id}`;
  const base = { reloadHref, reloadLabel: "Reload this account", hidden: { userId: account.id } };
  const queueNote =
    account.role === "STAFF" && account.openRequests > 0 ? (
      <p>
        {`Their ${requests(account.openRequests)} ${account.openRequests === 1 ? "goes" : "go"} back to ${account.departmentName ?? "their department"}’s queue, unassigned, for an admin to give to someone else.`}
      </p>
    ) : null;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      {allowed.resetPassword ? (
        <ActionDialog
          {...base}
          testId="reset-password-dialog"
          action={resetPasswordAction}
          trigger={{ label: "Reset password", icon: KeyRound }}
          title={`Set a temporary password for ${name}`}
          description={
            <>
              <p>
                They sign in with it once, then must choose their own. Give it to them in person.
              </p>
              <p>Every session they have open ends now.</p>
            </>
          }
          labels={{ password: "Temporary password" }}
          confirmLabel="Reset password"
          pendingLabel="Resetting password…"
          fields={(errors) => (
            <Field error={errors.password} hint={PASSWORD_HINT}>
              <FieldLabel>Temporary password</FieldLabel>
              <PasswordInput
                name="password"
                autoComplete="new-password"
                maxLength={128}
                required
                toggleLabel="Show temporary password"
              />
            </Field>
          )}
        />
      ) : null}

      {allowed.clearLockout && account.locked ? (
        <ActionDialog
          {...base}
          testId="clear-lockout-dialog"
          action={clearLockoutAction}
          trigger={{ label: "Clear sign-in lockout", icon: LockKeyholeOpen }}
          title={`Let ${name} sign in again now?`}
          description={
            <p>
              {`Their failed sign-ins are cleared, so the ${LOCK_MINUTES}-minute pause ends at once.`}{" "}
              Do this only when you know it’s really them asking.
            </p>
          }
          confirmLabel="Clear lockout"
          pendingLabel="Clearing lockout…"
        />
      ) : null}

      {allowed.changeRole && account.role === "STAFF" ? (
        <ActionDialog
          {...base}
          hidden={{ userId: account.id, role: "ADMIN" }}
          testId="role-dialog"
          action={changeRoleAction}
          trigger={{ label: "Make admin", icon: ShieldCheck }}
          title={`Make ${name} an admin?`}
          description={
            <>
              <p>
                Admins manage requests, services and accounts for every department. They leave{" "}
                {account.departmentName ?? "their department"} and its queue.
              </p>
              {queueNote}
              <p>They’re signed out now, and see admin pages when they sign in again.</p>
            </>
          }
          confirmLabel="Make admin"
          pendingLabel="Changing role…"
        />
      ) : null}

      {allowed.changeRole && account.role === "ADMIN" ? (
        <ActionDialog
          {...base}
          hidden={{ userId: account.id, role: "STAFF" }}
          testId="role-dialog"
          action={changeRoleAction}
          trigger={{ label: "Make staff member", icon: UserRoundCheck }}
          title={`Make ${name} a staff member?`}
          description={
            <>
              <p>
                They lose admin access and work on one department’s requests. They’re signed out
                now.
              </p>
            </>
          }
          labels={{ departmentId: "Department", employeeId: "Employee ID", role: "Role" }}
          confirmLabel="Make staff member"
          pendingLabel="Changing role…"
          fields={(errors, values, attempt) => (
            <>
              <Field error={errors.departmentId}>
                <FieldLabel>Department</FieldLabel>
                <NativeSelect
                  key={`department-${attempt}`}
                  name="departmentId"
                  defaultValue={values.departmentId ?? ""}
                  required
                >
                  <option value="" disabled>
                    Choose a department
                  </option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field error={errors.employeeId} hint="As on their staff card, for example EMP-1042.">
                <FieldLabel>Employee ID</FieldLabel>
                <Input
                  key={`employee-${attempt}`}
                  name="employeeId"
                  defaultValue={values.employeeId ?? ""}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={32}
                  required
                />
              </Field>
            </>
          )}
        />
      ) : null}

      {allowed.deactivate ? (
        <ActionDialog
          {...base}
          hidden={{ userId: account.id, active: "false" }}
          testId="deactivate-dialog"
          action={setActiveAction}
          tone="danger"
          trigger={{ label: "Deactivate account", icon: UserRoundX }}
          title={`Deactivate ${name}?`}
          description={
            <>
              <p>
                They’re signed out at once and can’t sign in until an admin activates the account
                again. Their requests, comments and history stay.
              </p>
              {queueNote}
            </>
          }
          confirmLabel="Deactivate account"
          pendingLabel="Deactivating…"
        />
      ) : null}

      {allowed.activate ? (
        <ActionDialog
          {...base}
          hidden={{ userId: account.id, active: "true" }}
          testId="activate-dialog"
          action={setActiveAction}
          trigger={{ label: "Activate account", icon: UserRoundCheck, variant: "primary" }}
          title={`Activate ${name}?`}
          description={
            <p>
              They can sign in again with their current password. Reset it as well if they’ve
              forgotten it.
            </p>
          }
          confirmLabel="Activate account"
          pendingLabel="Activating…"
        />
      ) : null}
    </div>
  );
}
