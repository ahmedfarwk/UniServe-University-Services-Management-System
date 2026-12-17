"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { CircleCheck, CircleX, Play, RotateCw } from "lucide-react";

import { changeStatusAction, type StatusState } from "@/app/actions/request-status";
import { FormAlert } from "@/components/app/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import {
  REJECTION_REASON_MAX,
  REJECTION_REASON_MIN,
  validateRejectionReason,
} from "@/features/requests/rejection-reason";
import type { RequestStatus } from "@/lib/domain/status";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Mode = "choose" | "complete" | "reject";

/**
 * The next step, for the assigned staff member or an admin (US-09, US-10, SFR-11, SFR-12,
 * design §7). Start work (for an admin, "Mark in progress") is one
 * press. Completing asks once more, because a completed request is closed for good. Rejecting
 * needs the reason the student will read. Every form says which status the page showed, so a
 * change someone else made in between is refused, never applied on top (design §6.1).
 */
export function StatusActions({
  requestNumber,
  status,
  choices,
  studentName,
  admin = null,
}: {
  requestNumber: string;
  status: RequestStatus;
  choices: RequestStatus[];
  studentName: string;
  /** Set when an admin acts: who else hears about it (the assignee, if any). */
  admin?: { assigneeName: string | null } | null;
}) {
  const [state, formAction, pending] = useActionState<StatusState, FormData>(changeStatusAction, {
    attempt: 0,
  });
  const [mode, setMode] = useState<Mode>("choose");
  const [reason, setReason] = useState("");
  const [local, setLocal] = useState<{ attempt: number; error: string } | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const confirmRef = useRef<HTMLHeadingElement>(null);
  // The buttons that open each step: the step replaces them, so Cancel focuses the new copy.
  const completeRef = useRef<HTMLButtonElement>(null);
  const rejectRef = useRef<HTMLButtonElement>(null);

  // Cancel puts away what the server said about the last try, as well as the browser's own check.
  const [dismissed, setDismissed] = useState(0);
  const fresh = state.attempt > dismissed;
  const useLocal = local !== null && local.attempt > state.attempt;
  const error = useLocal ? local.error : fresh ? state.error : undefined;
  const formError = useLocal || !fresh ? undefined : state.formError;
  const stale = formError?.reload === true;
  const length = [...reason].length;
  const forward = choices.find((s) => s !== "REJECTED");
  // Who hears about the change (design §6.6): the student, and the assignee when an admin acts.
  const told = admin?.assigneeName ? `${studentName} and ${admin.assigneeName}` : studentName;

  useEffect(() => {
    if (state.error) reasonRef.current?.focus();
  }, [state]);

  function open(next: Mode) {
    setMode(next);
    // Focus moves into what opened: the reason field, or the question to confirm.
    requestAnimationFrame(() =>
      (next === "reject" ? reasonRef.current : confirmRef.current)?.focus(),
    );
  }
  function cancel() {
    const from = mode;
    setMode("choose");
    setLocal(null);
    setDismissed(state.attempt);
    requestAnimationFrame(() =>
      (from === "reject" ? rejectRef.current : completeRef.current)?.focus(),
    );
  }
  function guard(event: FormEvent<HTMLFormElement>) {
    if (pending) event.preventDefault();
  }
  function submitReject(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    const checked = validateRejectionReason(reason);
    if (checked.ok) {
      setLocal(null);
      return;
    }
    event.preventDefault();
    setLocal({ attempt: Math.max(state.attempt, local?.attempt ?? 0) + 1, error: checked.error });
    reasonRef.current?.focus();
  }

  const hidden = (to: RequestStatus) => (
    <>
      <input type="hidden" name="requestNumber" value={requestNumber} />
      <input type="hidden" name="expected" value={status} />
      <input type="hidden" name="to" value={to} />
    </>
  );

  return (
    <section
      aria-labelledby="next-step"
      className="mt-4 rounded-panel border border-petrol-700/30 bg-surface p-5 sm:px-8"
      data-testid="status-actions"
    >
      <h2 id="next-step" className="text-section font-bold text-ink">
        Next step
      </h2>
      <p className="mt-1 text-small text-ink-muted">
        {status === "PENDING"
          ? forward
            ? `${admin ? "Marking it in progress" : "Starting work"} or rejecting it can’t be undone; `
            : "Rejecting it can’t be undone; "
          : choices.length > 1
            ? "Completing or rejecting it closes the request; "
            : "Completing it closes the request; "}
        {`${told} ${told === studentName ? "gets" : "get"} a notification${choices.length > 1 ? " either way" : ""}.`}
      </p>
      {formError ? (
        <div className="mt-4">
          <FormAlert key={`error-${state.attempt}`} title={formError.title} takeFocus>
            {formError.detail}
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

      {stale ? null : mode === "choose" ? (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {forward === "IN_PROGRESS" ? (
            <form action={formAction} onSubmit={guard}>
              {hidden("IN_PROGRESS")}
              <Button
                type="submit"
                pending={pending}
                pendingLabel={admin ? "Marking in progress…" : "Starting work…"}
                className="w-full sm:w-auto"
              >
                <Play aria-hidden="true" />
                {admin ? "Mark in progress" : "Start work"}
              </Button>
            </form>
          ) : null}
          {forward === "COMPLETED" ? (
            <Button
              type="button"
              ref={completeRef}
              onClick={() => open("complete")}
              className="w-full sm:w-auto"
            >
              <CircleCheck aria-hidden="true" />
              Mark completed
            </Button>
          ) : null}
          {choices.includes("REJECTED") ? (
            <Button
              type="button"
              variant="secondary"
              ref={rejectRef}
              onClick={() => open("reject")}
              className="w-full sm:w-auto"
            >
              <CircleX aria-hidden="true" />
              Reject request
            </Button>
          ) : null}
        </div>
      ) : null}

      {!stale && mode === "complete" ? (
        <form
          action={formAction}
          onSubmit={guard}
          aria-labelledby="confirm-complete"
          className="mt-4 flex flex-col gap-4 rounded-panel border border-line bg-paper/60 p-4"
        >
          {hidden("COMPLETED")}
          <div>
            <h3
              id="confirm-complete"
              ref={confirmRef}
              tabIndex={-1}
              className="rounded-control font-bold text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:ring-offset-2"
            >
              Mark this request completed?
            </h3>
            <p className="mt-1 text-small text-ink">
              {told} {told === studentName ? "is" : "are"} told it’s done, and the request closes:
              its status can’t change again and it takes no more comments.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" pending={pending} pendingLabel="Marking it completed…">
              <CircleCheck aria-hidden="true" />
              Yes, mark completed
            </Button>
            <Button type="button" variant="secondary" onClick={cancel} disabled={pending}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {!stale && mode === "reject" ? (
        <form
          action={formAction}
          onSubmit={submitReject}
          noValidate
          aria-labelledby="reject-title"
          className="mt-4 flex flex-col gap-4 rounded-panel border border-rejected-line bg-rejected-tint/50 p-4"
        >
          {hidden("REJECTED")}
          <h3 id="reject-title" className="font-bold text-ink">
            Reject this request
          </h3>
          <Field
            id="rejection-reason"
            error={error}
            hint={
              <span className="flex flex-wrap justify-between gap-x-4">
                <span>
                  {studentName} reads this on the request. {REJECTION_REASON_MIN} to{" "}
                  {REJECTION_REASON_MAX} characters.
                </span>
                <span
                  className={cn(
                    "tabular-nums",
                    length > REJECTION_REASON_MAX - 50 && "font-semibold text-ink",
                  )}
                >
                  {formatNumber(length)} of {formatNumber(REJECTION_REASON_MAX)} characters
                </span>
              </span>
            }
          >
            <FieldLabel>Reason for rejecting</FieldLabel>
            <Textarea
              ref={reasonRef}
              name="reason"
              aria-required="true"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              autoComplete="off"
            />
          </Field>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" variant="danger" pending={pending} pendingLabel="Rejecting…">
              <CircleX aria-hidden="true" />
              Reject request
            </Button>
            <Button type="button" variant="secondary" onClick={cancel} disabled={pending}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
