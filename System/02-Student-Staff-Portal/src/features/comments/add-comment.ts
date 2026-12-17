import type { PrismaClient } from "@/generated/prisma/client";
import { notify } from "@/features/notifications/notify";
import { lockActor, lockRequestFacts } from "@/features/requests/locks";
import { REQUEST_NUMBER } from "@/features/requests/request-details";
import { canViewRequest, commentBlock, type Actor } from "@/lib/authz/request-rules";

import { validateComment } from "./comment-input";

/** The same words again this soon are a double-submit, not a second comment. */
export const COMMENT_REPEAT_WINDOW_MS = 2 * 60 * 1000;

const TRANSACTION_LIMITS = { maxWait: 10_000, timeout: 15_000 };

export type AddCommentResult =
  | { ok: true; commentId: number; duplicate: boolean }
  | { ok: false; reason: "invalid"; error: string }
  | { ok: false; reason: "notFound" }
  | { ok: false; reason: "final" }
  | { ok: false; reason: "notAllowed" };

/**
 * A comment on a Request (US-08, US-18, design §6.1, §6.6, §7), in one transaction: the
 * comment and its Notifications are written together.
 *
 * - The author is re-read and locked: a deactivated account, a closed student record or a
 *   role change since the page loaded is refused.
 * - The request row is locked next, so a status change or reassignment waits for the comment
 *   (or the comment sees it), and two copies of one comment can't both get in.
 * - Who may comment comes from lib/authz: the student on their own request, the assigned
 *   staff member, an admin; never on a Completed or Rejected request.
 * - A request the author may not see is "not found", exactly like a made-up number.
 *
 * `beforeWrite` lets tests widen the gap between the checks and the insert.
 */
export async function addComment(
  db: PrismaClient,
  input: { actor: Actor; requestNumber: string; content: string },
  beforeWrite: () => Promise<void> = async () => undefined,
): Promise<AddCommentResult> {
  if (!REQUEST_NUMBER.test(input.requestNumber)) return { ok: false, reason: "notFound" };

  return db.$transaction(async (tx) => {
    const author = await lockActor(tx, input.actor.id);
    if (!author) return { ok: false, reason: "notAllowed" } as const;

    const request = await lockRequestFacts(tx, input.requestNumber);
    if (!request || !canViewRequest(author, request)) {
      return { ok: false, reason: "notFound" } as const;
    }
    const block = commentBlock(author, request);
    if (block === "final") return { ok: false, reason: "final" } as const;
    if (block !== null) return { ok: false, reason: "notAllowed" } as const;

    const checked = validateComment(input.content);
    if (!checked.ok) return { ok: false, reason: "invalid", error: checked.error } as const;

    const earlier = await tx.comment.findFirst({
      where: {
        requestId: request.id,
        authorId: author.id,
        content: checked.value,
        createdAt: { gte: new Date(Date.now() - COMMENT_REPEAT_WINDOW_MS) },
      },
      orderBy: { id: "desc" },
      select: { id: true },
    });
    if (earlier) return { ok: true, commentId: earlier.id, duplicate: true } as const;

    await beforeWrite();

    const comment = await tx.comment.create({
      data: { requestId: request.id, authorId: author.id, content: checked.value },
      select: { id: true },
    });

    // Recipients (design §6.6). A student's comment goes to the assigned staff member (an
    // unassigned request is seen in its Department Queue instead); a staff or admin comment
    // goes to the student, and an admin's also to the assigned staff member. Nobody is told
    // about their own comment.
    const recipients = new Set<string>();
    if (author.role === "STUDENT") {
      if (request.assignedStaffId) recipients.add(request.assignedStaffId);
    } else {
      recipients.add(request.studentId);
      if (author.role === "ADMIN" && request.assignedStaffId) {
        recipients.add(request.assignedStaffId);
      }
    }
    recipients.delete(author.id);
    for (const userId of recipients) {
      const message =
        userId === request.studentId
          ? `${author.fullName} replied on your request ${input.requestNumber}: “${request.title}”.`
          : `${author.fullName} commented on ${input.requestNumber}: “${request.title}”.`;
      await notify(tx, { userId, requestId: request.id, message });
    }
    return { ok: true, commentId: comment.id, duplicate: false } as const;
  }, TRANSACTION_LIMITS);
}
