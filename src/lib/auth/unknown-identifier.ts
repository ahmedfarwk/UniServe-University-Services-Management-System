import "server-only";

import { createHmac, randomBytes } from "node:crypto";

import type { SignInKind } from "./input";

// A random key held only in this server's memory: never stored, never logged. A restart
// picks a new one, which at most ends a lockout on an identifier that names no account.
const KEY = randomBytes(32);

/**
 * The attempt key for an identifier that names no account (security audit F13). Someone may
 * have typed their password into the identifier field, so the text itself is never stored:
 * only a keyed hash, which still counts repeated guesses at the same identifier, so a
 * lockout never tells real accounts from made-up ones. 8 + 56 characters: within the column's 64.
 */
export function unknownAttemptKey(kind: SignInKind, identifier: string): string {
  const mac = createHmac("sha256", KEY).update(`${kind}:${identifier}`).digest("hex");
  return `unknown:${mac.slice(0, 56)}`;
}

/** What the audit log keeps for a typed identifier or code that names nothing. */
export const UNKNOWN_ACCOUNT = "unknown account";
export const UNKNOWN_CODE = "unknown code";
