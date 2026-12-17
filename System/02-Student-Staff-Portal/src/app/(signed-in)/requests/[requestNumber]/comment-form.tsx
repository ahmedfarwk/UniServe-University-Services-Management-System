"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { MessageSquarePlus } from "lucide-react";

import { addCommentAction, type CommentState } from "@/app/actions/comments";
import { FormAlert } from "@/components/app/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { COMMENT_MAX, validateComment } from "@/features/comments/comment-input";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Add a comment (US-18). The text is controlled, so nothing typed is lost when the server
 * answers with a problem; the browser runs the server's checks first; a second click while
 * posting does nothing, and the server also refuses a copy (addComment).
 */
export function CommentForm({
  requestNumber,
  audience,
}: {
  requestNumber: string;
  /** Who reads the comment, in one sentence. */
  audience: string;
}) {
  const [state, formAction, pending] = useActionState<CommentState, FormData>(addCommentAction, {
    attempt: 0,
  });
  const [text, setText] = useState("");
  const [local, setLocal] = useState<{ attempt: number; error: string } | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  const useLocal = local !== null && local.attempt > state.attempt;
  const error = useLocal ? local.error : state.error;
  const formError = useLocal ? undefined : state.formError;
  const length = [...text].length;

  // When the server finds a problem with the text, go back to it.
  useEffect(() => {
    if (state.error) fieldRef.current?.focus();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }
    const checked = validateComment(text);
    if (checked.ok) {
      setLocal(null);
      return;
    }
    event.preventDefault();
    setLocal({ attempt: Math.max(state.attempt, local?.attempt ?? 0) + 1, error: checked.error });
    fieldRef.current?.focus();
  }

  return (
    <form
      action={formAction}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="comment-title"
      className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5"
    >
      <h3 id="comment-title" className="font-bold text-ink">
        Add a comment
      </h3>
      <input type="hidden" name="requestNumber" value={requestNumber} />
      {formError ? (
        <FormAlert key={`error-${state.attempt}`} title={formError.title} takeFocus>
          {formError.detail}
        </FormAlert>
      ) : null}
      <Field
        id="comment"
        error={error}
        hint={
          <span className="flex flex-wrap justify-between gap-x-4">
            <span>{audience}</span>
            <span
              className={cn("tabular-nums", length > COMMENT_MAX - 100 && "font-semibold text-ink")}
            >
              {formatNumber(length)} of {formatNumber(COMMENT_MAX)} characters
            </span>
          </span>
        }
      >
        <FieldLabel>Your comment</FieldLabel>
        <Textarea
          ref={fieldRef}
          name="comment"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={4}
          autoComplete="off"
        />
      </Field>
      <div>
        <Button
          type="submit"
          pending={pending}
          pendingLabel="Posting your comment…"
          className="w-full sm:w-auto"
        >
          <MessageSquarePlus aria-hidden="true" />
          Post comment
        </Button>
      </div>
    </form>
  );
}
