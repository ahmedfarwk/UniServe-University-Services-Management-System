/** Normalizing what people type at sign-in and registration. */
export type SignInKind = "student" | "staff";

export const MAX_IDENTIFIER_LENGTH = 64;

/** Student codes are trimmed and upper-cased, usernames trimmed and lower-cased; both cut to 64. */
export function normalizeIdentifier(kind: SignInKind, raw: string): string {
  const trimmed = raw.trim();
  const cased = kind === "student" ? trimmed.toUpperCase() : trimmed.toLowerCase();
  return cased.slice(0, MAX_IDENTIFIER_LENGTH);
}

/** Keeps a post-sign-in destination only if it is a plain path on this site. */
export function safeNextPath(raw: string | undefined | null): string | null {
  if (!raw || raw.length > 512) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (decoded.startsWith("//") || decoded.includes("\\")) return null;
  if (/[\u0000-\u001f]/.test(decoded)) return null;
  const pathname = raw.split(/[?#]/)[0]!;
  if (pathname === "/login" || pathname === "/register") return null;
  return raw;
}

type RoleName = "STUDENT" | "STAFF" | "ADMIN";

/** The pages each role may be sent back to after signing in (design §9). */
const ROLE_PATHS: Record<RoleName, string[]> = {
  STUDENT: ["/home", "/services", "/requests", "/notifications", "/change-password"],
  STAFF: ["/queue", "/requests", "/notifications", "/change-password"],
  ADMIN: ["/admin", "/requests", "/change-password"],
};

/** A safe same-site path that belongs to the role, resolved the way the browser will read it. */
export function nextPathFor(role: RoleName, raw: string | undefined | null): string | null {
  const path = safeNextPath(raw);
  if (!path) return null;
  const base = "http://uniserve.invalid";
  const resolved = new URL(path, base);
  if (resolved.origin !== base) return null;
  const allowed = ROLE_PATHS[role].some(
    (prefix) => resolved.pathname === prefix || resolved.pathname.startsWith(`${prefix}/`),
  );
  return allowed ? path : null;
}

/**
 * The key an account's sign-in attempts and lockout are counted under: its kind and its
 * identifier, so a staff username that happens to equal a student code (both may be all
 * digits) is still another account (security audit A3).
 */
export function attemptKey(kind: SignInKind, identifier: string): string {
  // Stored keys are at most 64 characters; real usernames (32) and codes (20) always fit whole.
  return `${kind}:${identifier}`.slice(0, MAX_IDENTIFIER_LENGTH);
}

/** The attempt key of a stored account: its student code, or its username. */
export function attemptKeyOf(user: {
  studentCode: string | null;
  username: string | null;
}): string | null {
  if (user.studentCode) return attemptKey("student", user.studentCode);
  return user.username ? attemptKey("staff", user.username) : null;
}
