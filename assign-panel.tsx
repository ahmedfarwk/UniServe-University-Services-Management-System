"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { RotateCw, UserRoundCheck } from "lucide-react";

import { assignAction, type AssignState } from "@/app/actions/request-assign";
import { FormAlert } from "@/components/app/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/input";
import type { AssignableStaff } from "@/features/requests/assign-request";

const openLabel = (n: number) =>
  n === 0 ? "no open requests" : n === 1 ? "1 open request" : `${n} open requests`;

/**
 * An admin's assignment of a Pending or In Progress request (US-14, SFR-15, design §6.3). The
 * list holds only the active staff of the request's Department, each with their open requests
 * so the work can be spread. The form says who the page showed as the assignee, so someone
 * else's assignment in between is refused, never overwritten.
 */
export function AssignPanel({
  requestNumber,
  departmentName,
  studentName,
  current,
  staff,
}: {
  requestNumber: string;
  departmentName: string;
  studentName: string;
  /** Who has it now, as the page shows it. */
  current: { id: string; fullName: string } | null;
  staff: AssignableStaff[];
}) {
  const [state, formAction, pending] = useActionState<AssignState, FormData>(assignAction, {
    attempt: 0,
  });
  const selectRef = useRef<HTMLSelectElement>(null);
  const others = staff.filter((s) => s.id !== current?.id);
  const [local, setLocal] = useState<{ attempt: number; error: string } | null>(null);

  const serverError = state.error && state.attempt > (local?.attempt ?? 0) ? state.error : null;
  const error = local && local.attempt >= state.attempt ? local.error : serverError;
  const stale = state.formError?.reload === true;

  useEffect(() => {
    if (state.error) selectRef.current?.focus();
  }, [state]);

  // Arriving from "Assign staff" (…#assign): the list itself takes focus, not just the scroll.
  useEffect(() => {
    if (window.location.hash === "#assign") selectRef.current?.focus();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    // Read from the form, not from state: a choice made before the page finished loading
    // must count too.
    if (!new FormData(event.currentTarget).get("staffId")) {
      event.preventDefault();
      setLocal({ attempt: state.attempt + 1, error: "Choose who should handle it." });
      selectRef.current?.focus();
      return;
    }
    setLocal(null);
  }

  return (
    <section
      aria-labelledby="assign-title"
      id="assign"
      className="mt-4 scroll-mt-24 rounded-panel border border-petrol-700/30 bg-surface p-5 sm:px-8"
      data-testid="assign-panel"
    >
      <h2 id="assign-title" className="text-section font-bold text-ink">
        {current ? "Reassign" : "Assign"}
      </h2>
      <p className="mt-1 text-small text-ink-muted">
        {current
          ? `${current.fullName} has it now. Only active staff of ${departmentName} can take it.`
          : `Nobody has it yet. Only active staff of ${departmentName} can take it.`}
      </p>

      {state.formError ? (
        <div className="mt-4">
          <FormAlert key={`error-${state.attempt}`} title={state.formError.title} takeFocus>
            {state.formError.detail}
            {stale ? (
              // A real page load: the panel may be gone afterwards, and focus starts afresh.
              <a
                href={`/requests/${requestNumber}`}
                className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-petrol-700 underline underline-offset-2"
              >
                <RotateCw aria-hidden="true" className="size-4" />
                Reload this request
              </a>
            ) : null}
          </FormAlert>
        </div>
      ) : null}

      {stale ? null : others.length === 0 ? (
        <p className="mt-4 rounded-control border border-dashed border-line-strong px-4 py-3 text-small text-ink">
          {current
            ? `Nobody else in ${departmentName} can take it: ${current.fullName} is its only active staff member.`
            : `${departmentName} has no active staff members, so it can’t be assigned yet.`}
        </p>
      ) : (
        <form action={formAction} onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="requestNumber" value={requestNumber} />
          <input type="hidden" name="expected" value={current?.id ?? ""} />
          <Field
            className="max-w-xl"
            error={error ?? undefined}
            hint={`${studentName} and the person you choose get a notification.`}
          >
            <FieldLabel>{current ? "Give it to" : "Assign to"}</FieldLabel>
            <NativeSelect
              ref={selectRef}
              name="staffId"
              defaultValue=""
              aria-required="true"
              onChange={() => setLocal(null)}
            >
              <option value="">Choose a staff member</option>
              {others.map((s) => (
                <option key={s.id} value={s.id}>
                  {`${s.fullName} (${openLabel(s.openRequests)})`}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button
            type="submit"
            pending={pending}
            pendingLabel={current ? "Reassigning…" : "Assigning…"}
            className="w-full sm:w-auto sm:self-start"
          >
            <UserRoundCheck aria-hidden="true" />
            {current ? "Reassign" : "Assign"}
          </Button>
        </form>
      )}
    </section>
  );
}
