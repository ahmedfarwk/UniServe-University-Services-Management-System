"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertDialog } from "radix-ui";
import { RotateCw, type LucideIcon } from "lucide-react";

import { FormAlert } from "@/components/app/form-alert";
import { Button } from "@/components/ui/button";

/** What a management action answers (accounts, services): field errors or a form error. */
export type DialogFormState = {
  attempt: number;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  /** `reload`: the page is out of date, so the form is hidden until it is reloaded. */
  formError?: { title: string; detail?: string; reload?: boolean };
};

type Action = (previous: DialogFormState, data: FormData) => Promise<DialogFormState>;

type DialogProps = {
  action: Action;
  /** What to change, and on which record; checked again on the server. */
  hidden: Record<string, string>;
  trigger: { label: string; icon: LucideIcon; variant?: "primary" | "secondary" };
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  tone?: "primary" | "danger";
  /**
   * Inputs inside the dialog, given the server's field errors and what was typed. Key them by
   * `attempt` so a refusal fills them again (a form action resets its fields).
   */
  fields?: (
    errors: Record<string, string>,
    values: Record<string, string>,
    attempt: number,
  ) => ReactNode;
  /** The fields' labels, in the order they appear, for the summary of their problems. */
  labels?: Record<string, string>;
  testId?: string;
  /** The record's own page, loaded afresh when the dialog finds it out of date. */
  reloadHref: string;
  /** The reload link's words, e.g. "Reload this account". */
  reloadLabel: string;
};

/**
 * A sensitive change (an account, a service), confirmed in a dialog (design §8.2: keyboard-operable dialogs).
 * Focus starts on the question, as in every confirmation; Cancel and Escape return it to the
 * button. The form lives inside the dialog, so each opening starts afresh, and its errors show
 * where the admin is looking. It can't be closed while the change is being saved. Success
 * navigates away, which closes it.
 */
export function ActionDialog({ trigger, testId, title, ...form }: DialogProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const Icon = trigger.icon;

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        setOpen(next);
      }}
    >
      <AlertDialog.Trigger asChild>
        <Button variant={trigger.variant ?? "secondary"} className="w-full sm:w-auto">
          <Icon aria-hidden="true" />
          {trigger.label}
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-petrol-950/45" />
        <AlertDialog.Content
          data-testid={testId}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            titleRef.current?.focus();
          }}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-panel border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none focus-visible:ring-[3px] focus-visible:ring-petrol-700 sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[min(32rem,calc(100%-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-panel sm:p-6"
        >
          <AlertDialog.Title
            ref={titleRef}
            tabIndex={-1}
            className="rounded-control text-section font-bold text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-petrol-700"
          >
            {title}
          </AlertDialog.Title>
          <DialogForm {...form} onSaving={setSaving} />
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function DialogForm({
  action,
  hidden,
  description,
  confirmLabel,
  pendingLabel,
  tone = "primary",
  fields,
  labels = {},
  reloadHref,
  reloadLabel,
  onSaving,
}: Omit<DialogProps, "trigger" | "testId" | "title"> & { onSaving: (saving: boolean) => void }) {
  const [state, formAction, pending] = useActionState(action, { attempt: 0 });
  const errors = state.fieldErrors ?? {};
  // In the order of the fields (the order of `labels`), as focus meets them.
  const order = Object.keys(labels);
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  const problems = Object.entries(errors).sort(([a], [b]) => rank(a) - rank(b));
  const stale = state.formError?.reload === true;
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    onSaving(pending);
  }, [pending, onSaving]);

  // A refused change: the first field with a problem takes focus, as on every other form.
  useEffect(() => {
    if (state.fieldErrors) {
      formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
    }
  }, [state]);

  return (
    <>
      <AlertDialog.Description asChild>
        <div className="mt-2 flex flex-col gap-2 text-small text-ink">{description}</div>
      </AlertDialog.Description>
      <form ref={formRef} action={formAction} noValidate className="mt-5 flex flex-col gap-4">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {problems.length > 0 ? (
          <FormAlert key={`fields-${state.attempt}`} title="Check the highlighted fields">
            <ul className="mt-1 list-disc pl-5">
              {problems.map(([name, message]) => (
                <li key={name}>{`${labels[name] ?? name}: ${message}`}</li>
              ))}
            </ul>
          </FormAlert>
        ) : null}
        {state.formError ? (
          <FormAlert key={`error-${state.attempt}`} title={state.formError.title} takeFocus>
            {state.formError.detail ? <p>{state.formError.detail}</p> : null}
            {stale ? (
              // A real page load: the record may look different, and focus starts afresh.
              <a
                href={reloadHref}
                className="mt-2 flex min-h-11 w-fit items-center gap-2 font-semibold text-petrol-700 underline underline-offset-2"
              >
                <RotateCw aria-hidden="true" className="size-4" />
                {reloadLabel}
              </a>
            ) : null}
          </FormAlert>
        ) : null}
        {!stale && fields ? fields(errors, state.values ?? {}, state.attempt) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <AlertDialog.Cancel asChild>
            <Button type="button" variant="secondary" disabled={pending}>
              {stale ? "Close" : "Cancel"}
            </Button>
          </AlertDialog.Cancel>
          {stale ? null : (
            <Button
              type="submit"
              variant={tone === "danger" ? "danger" : "primary"}
              pending={pending}
              pendingLabel={pendingLabel}
            >
              {confirmLabel}
            </Button>
          )}
        </div>
      </form>
    </>
  );
}
