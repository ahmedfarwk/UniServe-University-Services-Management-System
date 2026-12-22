/**
 * What an admin types for a Service (US-12, design §5), checked and normalized before
 * anything touches the database. Messages name the problem and the fix. The database keeps
 * its own limits (1 to 120 and 1 to 1,000 characters, one name per category).
 */
export type ServiceInput = {
  name: string;
  description: string;
  categoryId: number;
  requiresLocation: boolean;
};

export type ServiceField = keyof ServiceInput;

export const NAME_MIN = 3;
export const NAME_MAX = 120;
export const DESCRIPTION_MIN = 10;
export const DESCRIPTION_MAX = 1000;

export const NO_CATEGORY = "Choose one of the categories in the list.";

// Control characters (other than the line breaks and tabs a description may hold) and
// invisible format characters (zero-width spaces, direction overrides): either would let
// two names look the same, or show text other than what was saved.
const CONTROL_IN_NAME = /[\p{Cc}\p{Cf}]/u;
const CONTROL_IN_DESCRIPTION = /[\p{Cf}]|[^\P{Cc}\n\t]/u;

/** The form duplicates are compared in: NFKC, trimmed, every run of spaces one space. */
export function normalizeServiceName(raw: string): string {
  return raw.normalize("NFKC").replace(/\s+/g, " ").trim();
}

function normalizeDescription(raw: string): string {
  return raw.normalize("NFKC").replace(/\r\n?/g, "\n").trim();
}

function categoryIdFrom(raw: string | undefined): number | null {
  const value = (raw ?? "").trim();
  return /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}

type Result =
  | { ok: true; value: ServiceInput }
  | { ok: false; fieldErrors: Partial<Record<ServiceField, string>> };

export function validateService(input: {
  name?: string;
  description?: string;
  categoryId?: string;
  requiresLocation?: string;
}): Result {
  const fieldErrors: Partial<Record<ServiceField, string>> = {};

  const name = normalizeServiceName(input.name ?? "");
  if (name === "") fieldErrors.name = "Enter the service’s name.";
  else if (CONTROL_IN_NAME.test(name)) {
    fieldErrors.name = "Use letters, digits, spaces and punctuation only.";
  } else if (name.length < NAME_MIN || name.length > NAME_MAX) {
    fieldErrors.name = `Use ${NAME_MIN} to ${NAME_MAX} characters.`;
  }

  const description = normalizeDescription(input.description ?? "");
  if (description === "") fieldErrors.description = "Describe the service.";
  else if (CONTROL_IN_DESCRIPTION.test(description)) {
    fieldErrors.description = "Use letters, digits, spaces, line breaks and punctuation only.";
  } else if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) {
    fieldErrors.description = `Use ${DESCRIPTION_MIN} to 1,000 characters.`;
  }

  const categoryId = categoryIdFrom(input.categoryId);
  if (categoryId === null) fieldErrors.categoryId = NO_CATEGORY;

  if (Object.keys(fieldErrors).length > 0 || categoryId === null) return { ok: false, fieldErrors };
  const flag = input.requiresLocation;
  return {
    ok: true,
    value: { name, description, categoryId, requiresLocation: flag === "on" || flag === "true" },
  };
}
