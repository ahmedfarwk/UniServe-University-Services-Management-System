"use client";

import { useActionState, useState, type FormEvent } from "react";

import { FormAlert } from "@/components/app/form-alert";
import { PasswordInput } from "@/components/app/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { signInAction, type SignInState } from "@/app/actions/auth";
import type { SignInKind } from "@/lib/auth/input";

const TABS = [
  {
    value: "student",
    label: "Student",
    idLabel: "student code",
    fieldLabel: "Student code",
    hint: "The code printed on your student ID card.",
  },
  {
    value: "staff",
    label: "Staff and admin",
    idLabel: "username",
    fieldLabel: "Username",
    hint: "The username your administrator gave you.",
  },
] as const;

type FieldErrors = NonNullable<SignInState["fieldErrors"]>;

export function LoginForm({ defaultKind, next }: { defaultKind: SignInKind; next: string | null }) {
  const [kind, setKind] = useState<SignInKind>(defaultKind);
  const [state, formAction, pending] = useActionState(signInAction, { attempt: 0 });
  // Checks made in the browser before sending; the server repeats every one of them.
  const [local, setLocal] = useState<{ attempt: number; errors: FieldErrors } | null>(null);

  const fromServer = state.kind === kind ? state : null;
  const fieldErrors =
    local && local.attempt > state.attempt ? local.errors : (fromServer?.fieldErrors ?? {});
  const formError = local && local.attempt > state.attempt ? undefined : fromServer?.error;

  function onSubmit(event: FormEvent<HTMLFormElement>, idLabel: string) {
    const data = new FormData(event.currentTarget);
    const errors: FieldErrors = {};
    if (!String(data.get("identifier") ?? "").trim()) errors.identifier = `Enter your ${idLabel}.`;
    if (!String(data.get("password") ?? "")) errors.password = "Enter your password.";
    if (Object.keys(errors).length === 0) {
      setLocal(null); // clear the browser's own errors; the Server Action runs
      return;
    }
    event.preventDefault();
    setLocal({ attempt: Math.max(state.attempt, local?.attempt ?? 0) + 1, errors });
    const first = errors.identifier ? "identifier" : "password";
    event.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  function onTabChange(value: string) {
    const nextKind: SignInKind = value === "staff" ? "staff" : "student";
    setKind(nextKind);
    setLocal(null);
    // Keep the chosen tab in the address, so a reload or a shared link opens the same one.
    const url = new URL(window.location.href);
    if (nextKind === "staff") url.searchParams.set("as", "staff");
    else url.searchParams.delete("as");
    window.history.replaceState(null, "", url);
  }

  const errorCount = Object.keys(fieldErrors).length;

  return (
    <Tabs value={kind} onValueChange={onTabChange}>
      <TabsList aria-label="I am" className="w-full">
        {TABS.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>

      {TABS.map((tab) => (
        <TabsContent
          key={tab.value}
          value={tab.value}
          tabIndex={-1} // it holds fields of its own, so it is not a Tab stop itself
          className="mt-6"
        >
          <form
            action={formAction}
            noValidate
            onSubmit={(event) => onSubmit(event, tab.idLabel)}
            className="flex flex-col gap-5"
          >
            <input type="hidden" name="kind" value={tab.value} />
            {next ? <input type="hidden" name="next" value={next} /> : null}

            {errorCount > 0 ? (
              <FormAlert
                key={`fields-${local?.attempt ?? 0}-${state.attempt}`}
                title={
                  errorCount === 1
                    ? "Check the field marked below."
                    : "Check the 2 fields marked below."
                }
              />
            ) : null}
            {formError ? (
              <FormAlert key={`error-${state.attempt}`} title={formError.title} takeFocus>
                {formError.detail}
              </FormAlert>
            ) : null}

            <Field error={fieldErrors.identifier} hint={tab.hint}>
              <FieldLabel>{tab.fieldLabel}</FieldLabel>
              <Input
                key={`identifier-${state.attempt}`}
                name="identifier"
                defaultValue={fromServer?.identifier ?? ""}
                autoComplete="username"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize={tab.value === "student" ? "characters" : "none"}
                maxLength={64}
                className={tab.value === "student" ? "font-mono tracking-[0.04em]" : undefined}
              />
            </Field>
            <Field error={fieldErrors.password}>
              <FieldLabel>Password</FieldLabel>
              <PasswordInput
                key={`password-${state.attempt}`}
                name="password"
                autoComplete="current-password"
                maxLength={1024}
              />
            </Field>
            <Button
              type="submit"
              pending={pending}
              pendingLabel="Signing in…"
              className="mt-1 w-full"
            >
              Sign in
            </Button>
          </form>
        </TabsContent>
      ))}
    </Tabs>
  );
}
