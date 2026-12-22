"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { RotateCw, Save, SquarePlus } from "lucide-react";

import {
  createServiceAction,
  updateServiceAction,
  type ServiceFormState,
} from "@/app/actions/services";
import { FormAlert } from "@/components/app/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";

import type { CategoryOption } from "../admin-services";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  NAME_MAX,
  NAME_MIN,
  validateService,
  type ServiceField,
} from "../service-input";

/** In the order they appear, for the summary of their problems and the first focus. */
const LABELS: Record<ServiceField, string> = {
  name: "Name",
  description: "Description",
  categoryId: "Category",
  requiresLocation: "Location",
};
const FIELDS = Object.keys(LABELS) as ServiceField[];

type Values = { name: string; description: string; categoryId: string; requiresLocation: string };

type Props = {
  categories: CategoryOption[];
} & (
  | { mode: "create" }
  | {
      mode: "edit";
      serviceId: number;
      /** The service's last change as this page saw it; an older one is refused. */
      version: string;
      initial: Values;
      /** Why the category can't change (it has requests), or null when it can. */
      categoryLocked: string | null;
    }
);

/**
 * Creates a Service, or edits one (US-12, design §5). The browser checks the same rules as
 * the server (service-input.ts) before anything is sent; the server checks them all again,
 * and also that the name is free in its category. A refused submit keeps what was typed.
 */
export function ServiceForm(props: Props) {
  const editing = props.mode === "edit";
  const [state, formAction, pending] = useActionState<ServiceFormState, FormData>(
    editing ? updateServiceAction : createServiceAction,
    { attempt: 0 },
  );
  // Problems the browser found before sending: shown, and the form isn't sent.
  const [local, setLocal] = useState<{ errors: Record<string, string>; round: number } | null>(
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const errors: Record<string, string> = local?.errors ?? state.fieldErrors ?? {};
  const problems = FIELDS.filter((f) => errors[f]);
  const stale = state.formError?.reload === true;

  const start: Values = editing
    ? props.initial
    : { name: "", description: "", categoryId: "", requiresLocation: "" };
  const values = state.values ?? start;
  // Remounted after each refusal so the fields show what was typed (a form action resets them).
  const keyOf = (name: string) => `${name}-${state.attempt}`;

  useEffect(() => {
    const first = FIELDS.find((f) => errors[f]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    // Runs once per refusal, from the browser or the server.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, local?.round]);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    const data = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = data.get(key);
      return typeof value === "string" ? value : "";
    };
    const checked = validateService({
      name: text("name"),
      description: text("description"),
      categoryId: text("categoryId"),
      requiresLocation: text("requiresLocation"),
    });
    if (!checked.ok) {
      event.preventDefault();
      setLocal((previous) => ({
        errors: checked.fieldErrors as Record<string, string>,
        round: (previous?.round ?? 0) + 1,
      }));
    } else {
      setLocal(null);
    }
  }

  // Departments in order, each with its categories, for the category list.
  const departments = [...new Set(props.categories.map((c) => c.departmentName))];
  const locked = editing ? props.categoryLocked : null;

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={submit}
      noValidate
      aria-labelledby={editing ? "edit-title" : "create-title"}
      className="flex flex-col gap-5"
    >
      {editing ? (
        <>
          <input type="hidden" name="serviceId" value={props.serviceId} />
          <input type="hidden" name="version" value={props.version} />
        </>
      ) : null}
      {problems.length > 0 ? (
        <FormAlert
          key={`fields-${state.attempt}-${local?.round ?? 0}`}
          title="Check the highlighted fields"
        >
          <ul className="mt-1 list-disc pl-5">
            {problems.map((f) => (
              <li key={f}>{`${LABELS[f]}: ${errors[f]}`}</li>
            ))}
          </ul>
        </FormAlert>
      ) : null}
      {state.formError ? (
        <FormAlert key={`form-${state.attempt}`} title={state.formError.title} takeFocus>
          {state.formError.detail ? <p>{state.formError.detail}</p> : null}
          {stale && editing ? (
            <a
              href={`/admin/services/${props.serviceId}`}
              className="mt-2 flex min-h-11 w-fit items-center gap-2 font-semibold text-petrol-700 underline underline-offset-2"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              Reload this service
            </a>
          ) : null}
        </FormAlert>
      ) : null}

      <Field
        error={errors.name}
        hint={`What students see in Services. ${NAME_MIN} to ${NAME_MAX} characters, unique in its category.`}
      >
        <FieldLabel>Name</FieldLabel>
        <Input
          key={keyOf("name")}
          name="name"
          defaultValue={values.name}
          autoComplete="off"
          maxLength={NAME_MAX}
          required
        />
      </Field>

      <Field
        error={errors.description}
        hint={`What it is for and what students should include. ${DESCRIPTION_MIN} to 1,000 characters.`}
      >
        <FieldLabel>Description</FieldLabel>
        <Textarea
          key={keyOf("description")}
          name="description"
          defaultValue={values.description}
          rows={4}
          maxLength={DESCRIPTION_MAX}
          required
        />
      </Field>

      <Field
        error={errors.categoryId}
        hint={
          locked ??
          "Its requests go to the department named above the category. Departments and categories are set up with the university."
        }
      >
        <FieldLabel>Category</FieldLabel>
        <NativeSelect
          key={keyOf("categoryId")}
          name="categoryId"
          defaultValue={values.categoryId}
          disabled={locked !== null}
          required
        >
          <option value="" disabled>
            Choose a category
          </option>
          {departments.map((department) => (
            <optgroup key={department} label={department}>
              {props.categories
                .filter((c) => c.departmentName === department)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </NativeSelect>
        {/* A disabled select isn't sent; the server still checks the category is unchanged. */}
        {locked !== null ? (
          <input type="hidden" name="categoryId" value={values.categoryId} />
        ) : null}
      </Field>

      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-control-line bg-surface p-3 has-checked:border-petrol-700 has-checked:bg-petrol-50 has-focus-visible:ring-[3px] has-focus-visible:ring-petrol-700">
        <input
          key={keyOf("requiresLocation")}
          type="checkbox"
          name="requiresLocation"
          defaultChecked={values.requiresLocation === "on" || values.requiresLocation === "true"}
          className="mt-1 size-4 shrink-0 accent-petrol-700 outline-none"
        />
        <span>
          <span className="block font-semibold text-ink">Ask students for a location</span>
          <span className="block text-small text-ink-muted">
            For services done somewhere on campus, such as a repair. Requests already sent keep what
            they had.
          </span>
        </span>
      </label>

      {stale ? null : (
        <div>
          <Button
            type="submit"
            pending={pending}
            pendingLabel={editing ? "Saving changes…" : "Creating service…"}
            className="w-full sm:w-auto"
          >
            {editing ? <Save aria-hidden="true" /> : <SquarePlus aria-hidden="true" />}
            {editing ? "Save changes" : "Create service"}
          </Button>
        </div>
      )}
    </form>
  );
}
