"use client";

import { useActionState, useEffect, useRef } from "react";
import { Check, CheckCheck } from "lucide-react";

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  type MarkState,
} from "@/app/actions/notifications";
import { Button } from "@/components/ui/button";

/**
 * Marks one notification as read. The button goes away once it is read, so focus moves to the
 * notification's own link rather than falling back to the top of the page. The component
 * stays mounted while read (showing nothing) so that it can move the focus.
 */
export function MarkReadButton({ id, label, read }: { id: number; label: string; read: boolean }) {
  const [state, action, pending] = useActionState<MarkState, FormData>(markNotificationReadAction, {
    done: 0,
  });
  useFocusWhenDone(state.done, `notification-link-${id}`);
  if (read) return null;
  return (
    <form action={action} className="relative z-10 shrink-0 self-center">
      <input type="hidden" name="notificationId" value={id} />
      <Button type="submit" variant="quiet" size="sm" pending={pending} pendingLabel="Marking…">
        <Check aria-hidden="true" />
        Mark as read<span className="sr-only">: {label}</span>
      </Button>
    </form>
  );
}

/**
 * Marks read everything up to the newest notification this page showed. With nothing left
 * unread it shows nothing, but stays mounted to move focus to the status line.
 */
export function MarkAllReadButton({ upToId }: { upToId: number | null }) {
  const [state, action, pending] = useActionState<MarkState, FormData>(
    markAllNotificationsReadAction,
    { done: 0 },
  );
  useFocusWhenDone(state.done, "notifications-status");
  if (upToId === null) return null;
  return (
    <form action={action}>
      <input type="hidden" name="upToId" value={upToId} />
      <Button
        type="submit"
        variant="secondary"
        pending={pending}
        pendingLabel="Marking all as read…"
      >
        <CheckCheck aria-hidden="true" />
        Mark all as read
      </Button>
    </form>
  );
}

/** After each completed action, focus the element that now says what happened. */
function useFocusWhenDone(done: number, target: string) {
  const seen = useRef(done);
  useEffect(() => {
    if (done === seen.current) return;
    seen.current = done;
    document.getElementById(target)?.focus();
  }, [done, target]);
}
