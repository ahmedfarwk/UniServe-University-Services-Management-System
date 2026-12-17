import { cleanText } from "./request-input";

/** The database allows 5 to 500 characters (ServiceRequest_rejection_check). */
export const REJECTION_REASON_MIN = 5;
export const REJECTION_REASON_MAX = 500;

export type ReasonCheck = { ok: true; value: string } | { ok: false; error: string };

/** The reason a student reads when their request is rejected (SFR-12). */
export function validateRejectionReason(raw: string): ReasonCheck {
  const value = cleanText(raw)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
  const length = [...value].length;
  if (length === 0) return { ok: false, error: "Write the reason the student will read." };
  if (length < REJECTION_REASON_MIN) {
    return { ok: false, error: "Give the student a reason of at least 5 characters." };
  }
  if (length > REJECTION_REASON_MAX) {
    return { ok: false, error: "Keep the reason to 500 characters or fewer." };
  }
  return { ok: true, value };
}
