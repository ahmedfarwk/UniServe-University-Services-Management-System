/**
 * Rules for a new Request's fields (US-04, DFR-06). They match the database's CHECK
 * constraints, so a request that passes here is never refused there for its text.
 */
export type RequestField = "title" | "description" | "location";
export type RequestInput = { title: string; description: string; location: string };
export type CleanRequest = { title: string; description: string; location: string | null };

export const LIMITS = {
  title: { min: 3, max: 120 },
  description: { min: 10, max: 2000 },
  location: { max: 120 },
} as const;

// Control and invisible format characters, except tab and line feed.
const INVISIBLE =
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/** NFC, line feeds only, and no invisible or direction-changing characters. */
export const cleanText = (text: string) =>
  text.normalize("NFC").replace(/\r\n?/g, "\n").replace(INVISIBLE, "");
const clean = cleanText;
const oneLine = (text: string) => clean(text).replace(/\s+/g, " ").trim();
const length = (text: string) => [...text].length;

export function validateRequestInput(
  input: RequestInput,
  requiresLocation: boolean,
):
  | { ok: true; value: CleanRequest }
  | { ok: false; fieldErrors: Partial<Record<RequestField, string>> } {
  const title = oneLine(input.title);
  const description = clean(input.description)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
  const location = oneLine(input.location);
  const fieldErrors: Partial<Record<RequestField, string>> = {};

  if (!title) fieldErrors.title = "Enter a title for your request.";
  else if (length(title) < LIMITS.title.min)
    fieldErrors.title = "Write a title of at least 3 characters.";
  else if (length(title) > LIMITS.title.max)
    fieldErrors.title = "Keep the title to 120 characters or fewer.";

  if (!description) fieldErrors.description = "Describe what you need.";
  else if (length(description) < LIMITS.description.min)
    fieldErrors.description = "Add a little more detail: at least 10 characters.";
  else if (length(description) > LIMITS.description.max)
    fieldErrors.description = "Keep the description to 2,000 characters or fewer.";

  if (requiresLocation) {
    if (!location)
      fieldErrors.location = "Say where the problem is, for example the building and room.";
    else if (length(location) > LIMITS.location.max)
      fieldErrors.location = "Keep the location to 120 characters or fewer.";
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, value: { title, description, location: requiresLocation ? location : null } };
}
