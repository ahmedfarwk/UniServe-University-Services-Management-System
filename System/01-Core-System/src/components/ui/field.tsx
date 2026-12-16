"use client";

import { createContext, use, useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CircleAlert } from "lucide-react";

type FieldContextValue = {
  id: string;
  hintId: string;
  errorId: string;
  invalid: boolean;
  hasHint: boolean;
};

const FieldContext = createContext<FieldContextValue | null>(null);

/** Gives a control the ids, `aria-describedby` and `aria-invalid` of the Field around it. */
export function useFieldControl() {
  const field = use(FieldContext);
  if (!field) return {};
  const describedBy = [field.hasHint && field.hintId, field.invalid && field.errorId]
    .filter(Boolean)
    .join(" ");
  return {
    id: field.id,
    "aria-describedby": describedBy || undefined,
    "aria-invalid": field.invalid || undefined,
  };
}

/**
 * <Field error="..." hint="...">
 *   <FieldLabel>Student code</FieldLabel>
 *   <Input name="studentCode" />
 * </Field>
 */
export function Field({
  id: controlId,
  error,
  hint,
  className,
  children,
}: {
  /** A fixed id for the control, for links such as an error summary's. Generated otherwise. */
  id?: string;
  error?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const value: FieldContextValue = {
    id: controlId ?? `${id}-control`,
    hintId: `${id}-hint`,
    errorId: `${id}-error`,
    invalid: Boolean(error),
    hasHint: Boolean(hint),
  };
  return (
    <FieldContext value={value}>
      <div className={cn("flex flex-col gap-1.5", className)}>
        {children}
        {hint ? (
          <div id={value.hintId} className="text-small text-ink-muted">
            {hint}
          </div>
        ) : null}
        {error ? (
          <p
            id={value.errorId}
            className="flex items-start gap-1.5 text-small font-semibold text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext>
  );
}

export function FieldLabel({ className, children, ...props }: ComponentProps<"label">) {
  const field = use(FieldContext);
  return (
    <label
      htmlFor={field?.id}
      className={cn("text-small font-semibold text-ink", className)}
      {...props}
    >
      {children}
    </label>
  );
}
