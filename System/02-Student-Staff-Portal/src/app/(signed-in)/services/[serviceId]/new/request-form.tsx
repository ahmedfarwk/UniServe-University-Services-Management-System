"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";

import { createRequestAction, type CreateRequestState } from "@/app/actions/requests";
import { FormAlert } from "@/components/app/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { LIMITS, validateRequestInput, type RequestField } from "@/features/requests/request-input";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type FieldErrors = Partial<Record<RequestField, string>>;
const LABELS: Record<RequestField, string> = {
  title: "Title",
  description: "Description",
  location: "Location",
};

/**
 * The request form. Fields are controlled, so nothing typed is lost when the server answers
 * with a problem. The browser runs the same checks as the server first; the button is
 * disabled while a request is being sent, and the server also refuses a copy (createRequest).
 */
export function RequestForm({
  serviceId,
  requiresLocation,
}: {
  serviceId: number;
  requiresLocation: boolean;
}) {
  const [state, formAction, pending] = useActionState<CreateRequestState, FormData>(
    createRequestAction,
    { attempt: 0 },
  );
  const [values, setValues] = useState({ title: "", description: "", location: "" });
  const [local, setLocal] = useState<{ attempt: number; errors: FieldErrors } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const useLocal = local !== null && local.attempt > state.attempt;
  const fieldErrors = useLocal ? local.errors : (state.fieldErrors ?? {});
  const formError = useLocal ? undefined : state.error;
  const order: RequestField[] = requiresLocation
    ? ["title", "description", "location"]
    : ["title", "description"];
  const invalid = order.filter((name) => fieldErrors[name]);

  // When the server flags a field, move to it.
  useEffect(() => {
    const first = order.find((name) => state.fieldErrors?.[name]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    // `order` follows `requiresLocation`, which never changes on this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    // One request at a time: a second Enter or click while sending does nothing.
    if (pending) {
      event.preventDefault();
      return;
    }
    const checked = validateRequestInput(values, requiresLocation);
    if (checked.ok) {
      setLocal(null);
      return;
    }
    event.preventDefault();
    setLocal({
      attempt: Math.max(state.attempt, local?.attempt ?? 0) + 1,
      errors: checked.fieldErrors,
    });
    const first = order.find((name) => checked.fieldErrors[name])!;
    event.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }

  const set = (name: RequestField) => (event: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [name]: event.target.value }));
  const descriptionLength = [...values.description].length;

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="serviceId" value={serviceId} />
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
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {invalid.map((name) => (
                <li key={name}>
                  <a
                    href={`#request-${name}`}
                    className="inline-flex min-h-6 items-center font-semibold underline underline-offset-2"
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
        id="request-title"
        error={fieldErrors.title}
        hint="A short summary, for example “Wi-Fi drops in Block D”."
      >
        <FieldLabel>{LABELS.title}</FieldLabel>
        <Input
          name="title"
          value={values.title}
          onChange={set("title")}
          maxLength={LIMITS.title.max}
          autoComplete="off"
        />
      </Field>

      <Field
        id="request-description"
        error={fieldErrors.description}
        hint={
          <span className="flex flex-wrap justify-between gap-x-4">
            <span>What happened, since when, and anything staff should know.</span>
            <span
              className={cn(
                "tabular-nums",
                descriptionLength > LIMITS.description.max - 100 && "font-semibold text-ink",
              )}
            >
              {formatNumber(descriptionLength)} of {formatNumber(LIMITS.description.max)} characters
            </span>
          </span>
        }
      >
        <FieldLabel>{LABELS.description}</FieldLabel>
        <Textarea
          name="description"
          value={values.description}
          onChange={set("description")}
          rows={6}
        />
      </Field>

      {requiresLocation ? (
        <Field
          id="request-location"
          error={fieldErrors.location}
          hint="The building and room or area, for example “Engineering Building, room 204”."
        >
          <FieldLabel>{LABELS.location}</FieldLabel>
          <Input
            name="location"
            value={values.location}
            onChange={set("location")}
            maxLength={LIMITS.location.max}
            autoComplete="off"
          />
        </Field>
      ) : null}

      <div className="mt-1 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        <Button asChild variant="secondary">
          <Link href="/services">Back to services</Link>
        </Button>
        <Button
          type="submit"
          pending={pending}
          pendingLabel="Sending your request…"
          className="sm:ml-auto"
        >
          <Send aria-hidden="true" />
          Send request
        </Button>
      </div>
    </form>
  );
}
