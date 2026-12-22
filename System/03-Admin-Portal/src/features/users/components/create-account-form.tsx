"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { UserRoundPlus } from "lucide-react";

import { createAccountAction, type AccountFormState } from "@/app/actions/accounts";
import { FormAlert } from "@/components/app/form-alert";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";

const FIELDS = ["role", "fullName", "username", "departmentId", "employeeId", "password"] as const;
const LABELS: Record<(typeof FIELDS)[number], string> = {
  role: "Role",
  fullName: "Full name",
  username: "Username",
  departmentId: "Department",
  employeeId: "Employee ID",
  password: "Temporary password",
};

/**
 * A new Staff Member or Admin account with a Temporary Password (US-15, design §6.7). The
 * staff-only fields appear only for a staff member. Students register themselves with their
 * student code, so they aren't created here. Field rules match the server's; the server
 * checks everything again.
 */
export function CreateAccountForm({
  departments,
}: {
  departments: { id: number; name: string }[];
}) {
  const [state, formAction, pending] = useActionState<AccountFormState, FormData>(
    createAccountAction,
    { attempt: 0 },
  );
  const [role, setRole] = useState<"STAFF" | "ADMIN">("STAFF");
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state.fieldErrors ?? {};
  // A refused submit fills the form again with what was typed (never the password).
  const typed = (name: string) => ({
    key: `${name}-${state.attempt}`,
    defaultValue: state.values?.[name] ?? "",
  });
  const problems = FIELDS.filter(
    (f) => errors[f] && (f === "departmentId" || f === "employeeId" ? role === "STAFF" : true),
  );

  // After a failed submit, the first field with a problem takes focus.
  useEffect(() => {
    const first = FIELDS.find((f) => state.fieldErrors?.[f]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (pending) event.preventDefault();
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={submit}
      noValidate
      aria-labelledby="create-title"
      className="flex flex-col gap-5"
    >
      {problems.length > 0 ? (
        <FormAlert key={`fields-${state.attempt}`} title="Check the highlighted fields">
          <ul className="mt-1 list-disc pl-5">
            {problems.map((f) => (
              <li key={f}>{`${LABELS[f]}: ${errors[f]}`}</li>
            ))}
          </ul>
        </FormAlert>
      ) : null}
      {state.formError ? (
        <FormAlert key={`form-${state.attempt}`} title={state.formError.title} takeFocus>
          {state.formError.detail}
        </FormAlert>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-small font-semibold text-ink">Role</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["STAFF", "Staff member", "Works on one department’s requests."],
              ["ADMIN", "Admin", "Manages requests, services and accounts for everyone."],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-control-line bg-surface p-3 has-checked:border-petrol-700 has-checked:bg-petrol-50 has-focus-visible:ring-[3px] has-focus-visible:ring-petrol-700"
            >
              <input
                type="radio"
                name="role"
                value={value}
                checked={role === value}
                onChange={() => setRole(value)}
                className="mt-1 size-4 accent-petrol-700 outline-none"
              />
              <span>
                <span className="block font-semibold text-ink">{label}</span>
                <span className="block text-small text-ink-muted">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 md:grid-cols-2">
        <Field error={errors.fullName}>
          <FieldLabel>Full name</FieldLabel>
          <Input
            {...typed("fullName")}
            name="fullName"
            autoComplete="off"
            maxLength={120}
            required
          />
        </Field>
        <Field
          error={errors.username}
          hint="They sign in with it. 3 to 32 lower-case letters, digits, dots, underscores or hyphens."
        >
          <FieldLabel>Username</FieldLabel>
          <Input
            {...typed("username")}
            name="username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={32}
            required
          />
        </Field>
        {/* Staff only. Hidden, not removed, for an admin, so switching back keeps what was typed;
            disabled while hidden, so it isn't sent. */}
        <div hidden={role !== "STAFF"} className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <Field error={errors.departmentId}>
            <FieldLabel>Department</FieldLabel>
            <NativeSelect
              {...typed("departmentId")}
              name="departmentId"
              required
              disabled={role !== "STAFF"}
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
              {...typed("employeeId")}
              name="employeeId"
              disabled={role !== "STAFF"}
              autoComplete="off"
              spellCheck={false}
              maxLength={32}
              required
            />
          </Field>
        </div>
        <Field
          className="md:col-span-2"
          error={errors.password}
          hint={
            <>
              {state.attempt > 0 ? (
                <span className="block font-semibold text-ink">
                  Type the temporary password again.
                </span>
              ) : null}
              Give it to them in person; they choose their own when they first sign in. At least 8
              characters, not a common password, and not their username.
            </>
          }
        >
          <FieldLabel>Temporary password</FieldLabel>
          <PasswordInput
            name="password"
            autoComplete="new-password"
            maxLength={128}
            required
            toggleLabel="Show temporary password"
          />
        </Field>
      </div>

      <div>
        <Button
          type="submit"
          pending={pending}
          pendingLabel="Creating account…"
          className="w-full sm:w-auto"
        >
          <UserRoundPlus aria-hidden="true" />
          Create account
        </Button>
      </div>
    </form>
  );
}
