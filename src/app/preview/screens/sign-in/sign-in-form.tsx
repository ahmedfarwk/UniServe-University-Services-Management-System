"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Errors = Partial<Record<"identifier" | "password", string>>;

/**
 * Preview of the sign-in form's states: inline errors with focus on the first,
 * a pending button, and a form-level error. Nothing is sent anywhere.
 */
export function SignInForm() {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  // A new key remounts the summary, so a repeat failure is announced again.
  const [attempt, setAttempt] = useState(0);

  function onSubmit(event: FormEvent<HTMLFormElement>, idLabel: string) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const next: Errors = {};
    if (!String(data.get("identifier") ?? "").trim()) next.identifier = `Enter your ${idLabel}.`;
    if (!String(data.get("password") ?? "")) next.password = "Enter your password.";
    setErrors(next);
    setFailed(false);
    setAttempt((n) => n + 1);
    if (Object.keys(next).length > 0) {
      const first = next.identifier ? "identifier" : "password";
      event.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
      setFailed(true);
    }, 900);
  }

  return (
    <div>
      <Tabs
        defaultValue="student"
        onValueChange={() => {
          setErrors({});
          setFailed(false);
        }}
      >
        <TabsList aria-label="I am" className="w-full">
          <TabsTrigger value="student">Student</TabsTrigger>
          <TabsTrigger value="staff">Staff and admin</TabsTrigger>
        </TabsList>

        {(
          [
            {
              value: "student",
              idLabel: "student code",
              label: "Student code",
              hint: "The code printed on your student ID card.",
            },
            {
              value: "staff",
              idLabel: "username",
              label: "Username",
              hint: "The username your administrator gave you.",
            },
          ] as const
        ).map((tab) => (
          <TabsContent key={tab.value} value={tab.value} className="mt-6 rounded-control">
            <form
              noValidate
              onSubmit={(e) => onSubmit(e, tab.idLabel)}
              className="flex flex-col gap-5"
            >
              {Object.keys(errors).length > 0 ? (
                <Notice
                  key={`summary-${attempt}`}
                  tone="error"
                  title={
                    Object.keys(errors).length === 1
                      ? "Fill in the field marked below."
                      : "Fill in the 2 fields marked below."
                  }
                />
              ) : null}
              {failed ? (
                <Notice
                  key={`failed-${attempt}`}
                  tone="error"
                  title={`Incorrect ${tab.idLabel} or password.`}
                >
                  Check both and try again. After 5 failed attempts in 15 minutes, sign-in pauses
                  for 15 minutes.
                </Notice>
              ) : null}
              <Field error={errors.identifier} hint={tab.hint}>
                <FieldLabel>{tab.label}</FieldLabel>
                <Input
                  name="identifier"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize={tab.value === "student" ? "characters" : "none"}
                  className={tab.value === "student" ? "font-mono tracking-[0.04em]" : undefined}
                />
              </Field>
              <PasswordField error={errors.password} />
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
    </div>
  );
}

function PasswordField({ error }: { error?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field error={error}>
      <FieldLabel>Password</FieldLabel>
      <div className="relative">
        <Input
          name="password"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          className="pr-12"
        />
        <button
          type="button"
          aria-pressed={visible}
          aria-label="Show password"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-control text-ink-muted transition-[color] duration-150 hover:text-ink"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="size-5" />
          ) : (
            <Eye aria-hidden="true" className="size-5" />
          )}
        </button>
      </div>
    </Field>
  );
}
