"use server";

import { notFound, redirect } from "next/navigation";

import { addComment } from "@/features/comments/add-comment";
import { REQUEST_NUMBER } from "@/features/requests/request-details";
import { requireCapability } from "@/lib/authz/require";
import { db } from "@/lib/prisma";

export type CommentState = {
  attempt: number;
  error?: string;
  formError?: { title: string; detail?: string };
};

const RAW_COMMENT_MAX = 20_000;
const TOO_LONG = "Keep the comment to 1,000 characters or fewer.";

const text = (data: FormData, key: string, max: number) => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, max) : "";
};

/**
 * Comment on a Request (US-08, US-18, UFR-12). The author is the signed-in user, never the
 * form; the request number is only a choice, checked again in the transaction against what
 * the author may see and comment on (lib/authz).
 */
export async function addCommentAction(
  previous: CommentState,
  data: FormData,
): Promise<CommentState> {
  const rawNumber = text(data, "requestNumber", 20);
  const requestNumber = REQUEST_NUMBER.test(rawNumber) ? rawNumber : null;
  const user = await requireCapability("commentOnRequest", {
    returnTo: requestNumber ? `/requests/${requestNumber}` : "/requests",
  });
  if (!requestNumber) notFound();
  const attempt = previous.attempt + 1;

  // Checked whole after cleaning, never cut first: cutting could save a shortened comment.
  // Only an absurd paste is refused before cleaning, so the work stays bounded.
  const raw = data.get("comment");
  const content = typeof raw === "string" ? raw : "";
  if (content.length > RAW_COMMENT_MAX) return { attempt, error: TOO_LONG };

  const result = await addComment(db, { actor: user, requestNumber, content });
  if (result.ok) redirect(`/requests/${requestNumber}?commented=1#event-c${result.commentId}`);
  switch (result.reason) {
    case "invalid":
      return { attempt, error: result.error };
    case "notFound":
      notFound();
    case "final":
      return {
        attempt,
        formError: {
          title: "This request is closed for comments",
          detail:
            user.role === "STUDENT"
              ? "It was completed or rejected while you were writing. Your text is still here, so you can copy it into a new request."
              : "It was completed or rejected while you were writing. Your text is still here, so you can copy it.",
        },
      };
    case "notAllowed":
      return {
        attempt,
        formError: {
          title: "Your comment wasn’t posted",
          detail:
            user.role === "STAFF"
              ? "Only the staff member assigned to this request can comment on it. It may have been reassigned while you were writing; reload the page to see who has it now."
              : "This account can’t post comments on this request. Sign in again and try once more.",
        },
      };
  }
}
