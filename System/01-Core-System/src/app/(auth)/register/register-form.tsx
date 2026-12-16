"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { FormAlert } from "@/components/app/form-alert";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { registerAction, type RegisterState } from "@/app/actions/auth";

type FieldErrors = NonNullable<RegisterState["fieldErrors"]>;
const ORDER = ["studentCode", "password", "confirmPassword"] as const;
const LABELS: Record<(typeof ORDER)[number], string> = {
  studentCode: "Student code",
  password: "Password",
  confirmPassword: "Confirm password",
};

/** Checks the browser can make; the server repeats them and adds the common-password check. */
function checkInBrowser(data: FormData): FieldErrors {
  const code = String(data.get("studentCode") ?? "").trim();
  const password = String(data.get("password") ?? "");
  const confirm = String(data.get("confirmPassword") ?? "");
  const errors: FieldErrors = {};
  if (!code) errors.studentCode = "Enter your student code.";
  else if (!/^[A-Za-z0-9]{4,20}$/.test(code)) {
    errors.studentCode = "A student code has 4 to 20 letters or digits, with no spaces or symbols.";
  }
  if (!password) errors.password = "Enter a password.";
  else if ([...password].length < 8) errors.password = "Use at least 8 characters.";
  else if (!confirm) errors.confirmPassword = "Enter the password again.";
  else if (confirm !== password) {
    errors.confirmPassword = "The passwords don’t match. Type the same password twice.";
  }
  return errors;
}

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(registerAction, { attempt: 0 });
  const [local, setLocal] = useState<{ attempt: number; errors: FieldErrors } | null>(null);

  const useLocal = local !== null && local.attempt > state.attempt;
  const fieldErrors = useLocal ? local.errors : (state.fieldErrors ?? {});
  const formError = useLocal ? undefined : state.error;
  const invalid = ORDER.filter((name) => fieldErrors[name]);
  const formRef = useRef<HTMLFormElement>(null);

  // Field errors found on the server (such as a common password) move focus to that field.
  useEffect(() => {
    const first = ORDER.find((name) => state.fieldErrors?.[name]);
    if (first) formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const errors = checkInBrowser(new FormData(event.currentTarget));
    if (Object.keys(errors).length === 0) {
      setLocal(null);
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
                    href={`#register-${name}`}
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
        id="register-studentCode"
        error={fieldErrors.studentCode}
        hint="The code printed on your student ID card."
      >
        <FieldLabel>Student code</FieldLabel>
        <Input
          key={`code-${state.attempt}`}
          name="studentCode"
          defaultValue={state.studentCode ?? ""}
          autoComplete="username"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="characters"
          maxLength={20}
          className="font-mono tracking-[0.04em]"
        />
      </Field>
      <Field
        id="register-password"
        error={fieldErrors.password}
        hint="At least 8 characters. Avoid common passwords and your student code."
      >
        <FieldLabel>Password</FieldLabel>
        <PasswordInput
          key={`password-${state.attempt}`}
          name="password"
          autoComplete="new-password"
          maxLength={1024}
        />
      </Field>
      <Field id="register-confirmPassword" error={fieldErrors.confirmPassword}>
        <FieldLabel>Confirm password</FieldLabel>
        <PasswordInput
          key={`confirm-${state.attempt}`}
          name="confirmPassword"
          autoComplete="new-password"
          maxLength={1024}
        />
      </Field>
      <Button
        type="submit"
        pending={pending}
        pendingLabel="Creating your account…"
        className="mt-1 w-full"
      >
        Create account
      </Button>
    </form>
  );
}
