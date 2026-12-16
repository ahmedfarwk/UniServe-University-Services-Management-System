"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { changePasswordAction, type ChangePasswordState } from "@/app/actions/password";
import { FormAlert } from "@/components/app/form-alert";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";

type FieldErrors = NonNullable<ChangePasswordState["fieldErrors"]>;
const ORDER = ["currentPassword", "newPassword", "confirmPassword"] as const;
const LABELS: Record<(typeof ORDER)[number], string> = {
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
};

/** Checks the browser can make; the server repeats them and adds the common-password check. */
function checkInBrowser(data: FormData): FieldErrors {
  const current = String(data.get("currentPassword") ?? "");
  const next = String(data.get("newPassword") ?? "");
  const confirm = String(data.get("confirmPassword") ?? "");
  const errors: FieldErrors = {};
  if (!current) errors.currentPassword = "Enter your current password.";
  if (!next) errors.newPassword = "Enter a new password.";
  else if ([...next.normalize("NFKC")].length < 8)
    errors.newPassword = "Use at least 8 characters.";
  else if (current && next.normalize("NFKC") === current.normalize("NFKC")) {
    errors.newPassword = "Choose a password that’s different from your current one.";
  } else if (!confirm) errors.confirmPassword = "Enter the new password again.";
  else if (confirm !== next) {
    errors.confirmPassword = "The passwords don’t match. Type the same new password twice.";
  }
  return errors;
}

export function ChangePasswordForm({
  identifier,
  identifierLabel,
  temporary,
}: {
  /** The account's student code or username, for password managers. */
  identifier: string;
  identifierLabel: "student code" | "username";
  /** The current password is a temporary one from an administrator. */
  temporary: boolean;
}) {
  const [state, formAction, pending] = useActionState(changePasswordAction, { attempt: 0 });
  const [local, setLocal] = useState<{ attempt: number; errors: FieldErrors } | null>(null);

  const useLocal = local !== null && local.attempt > state.attempt;
  const fieldErrors = useLocal ? local.errors : (state.fieldErrors ?? {});
  const formError = useLocal ? undefined : state.error;
  const invalid = ORDER.filter((name) => fieldErrors[name]);
  const formRef = useRef<HTMLFormElement>(null);
  // The current password as last submitted. Kept only in this browser tab, so that a problem
  // with the new password doesn't make the user type the current one again.
  const submittedCurrent = useRef("");

  // After the server answers, every field is cleared. If the current password was right (the
  // problem is elsewhere), put it back; then focus the field the server flagged.
  useEffect(() => {
    const form = formRef.current;
    const first = ORDER.find((name) => state.fieldErrors?.[name]);
    const current = form?.querySelector<HTMLInputElement>('[name="currentPassword"]');
    if (current && first && first !== "currentPassword") current.value = submittedCurrent.current;
    submittedCurrent.current = "";
    if (first) form?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    submittedCurrent.current = String(data.get("currentPassword") ?? "");
    const errors = checkInBrowser(data);
    if (Object.keys(errors).length === 0) {
      setLocal(null); // clear the browser's own errors; the Server Action runs
      return;
    }
    event.preventDefault();
    setLocal({ attempt: Math.max(state.attempt, local?.attempt ?? 0) + 1, errors });
    const first = ORDER.find((name) => errors[name])!;
    event.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col gap-5"
    >
      {/* Tells password managers which account the new password belongs to. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={identifier}
        readOnly
        hidden
      />
      {invalid.length > 0 ? (
        <FormAlert
          key={`fields-${local?.attempt ?? 0}-${state.attempt}`}
          title={
            invalid.length === 1
              ? "Check the field marked below."
              : `Check the ${invalid.length} fields marked below.`
          }
        >
          {invalid.length > 1 ? (
            <ul className="list-disc pl-5">
              {invalid.map((name) => (
                <li key={name}>
                  <a
                    href={`#change-${name}`}
                    className="font-semibold underline underline-offset-2"
                  >
                    {LABELS[name]}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </FormAlert>
      ) : null}
      {formError ? (
        <FormAlert key={`error-${state.attempt}`} title={formError.title} takeFocus>
          {formError.detail}
        </FormAlert>
      ) : null}

      <Field
        id="change-currentPassword"
        error={fieldErrors.currentPassword}
        hint={temporary ? "The temporary password the administrator gave you." : undefined}
      >
        <FieldLabel>{LABELS.currentPassword}</FieldLabel>
        <PasswordInput
          name="currentPassword"
          toggleLabel="Show current password"
          autoComplete="current-password"
          maxLength={1024}
        />
      </Field>
      <Field
        id="change-newPassword"
        error={fieldErrors.newPassword}
        hint={
          <>
            <p>Your new password must:</p>
            <ul className="mt-1 list-disc pl-5">
              <li>have at least 8 characters</li>
              <li>not be a common, easy-to-guess password</li>
              <li>not be your {identifierLabel}</li>
              <li>be different from your current password</li>
            </ul>
          </>
        }
      >
        <FieldLabel>{LABELS.newPassword}</FieldLabel>
        <PasswordInput
          key={`new-${state.attempt}`}
          name="newPassword"
          toggleLabel="Show new password"
          autoComplete="new-password"
          maxLength={1024}
        />
      </Field>
      <Field id="change-confirmPassword" error={fieldErrors.confirmPassword}>
        <FieldLabel>{LABELS.confirmPassword}</FieldLabel>
        <PasswordInput
          key={`confirm-${state.attempt}`}
          name="confirmPassword"
          toggleLabel="Show confirmed new password"
          autoComplete="new-password"
          maxLength={1024}
        />
      </Field>
      <Button
        type="submit"
        pending={pending}
        pendingLabel="Saving your new password…"
        className="mt-1 w-full"
      >
        Change password
      </Button>
    </form>
  );
}
