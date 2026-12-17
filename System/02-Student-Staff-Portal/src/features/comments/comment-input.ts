import { cleanText } from "@/features/requests/request-input";

/** Matches the database's CHECK on Comment.content (design §5). */
export const COMMENT_MAX = 1000;

/**
 * A Comment's text (US-18): the student's own line breaks are kept; invisible and
 * direction-changing characters are removed, as for a request's description.
 */
export function validateComment(
  text: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const value = cleanText(text)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
  if (!value) return { ok: false, error: "Write a comment before posting it." };
  if ([...value].length > COMMENT_MAX)
    return { ok: false, error: "Keep the comment to 1,000 characters or fewer." };
  return { ok: true, value };
}
