import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Rules for every new password (SFR-19, design §6.4): 8 to 128 characters, not one of
 * the 10,000 most common passwords (checked case-insensitively), and not the user's
 * own student code or username. The list is SecLists' 10k-most-common.txt (MIT),
 * stored in the repository so the check works offline.
 */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

let common: Set<string> | undefined;

function commonPasswords(): Set<string> {
  common ??= new Set(
    readFileSync(path.join(process.cwd(), "src/lib/auth/data/common-passwords.txt"), "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim().toLowerCase())
      .filter(Boolean),
  );
  return common;
}

export function isCommonPassword(password: string): boolean {
  return commonPasswords().has(password.normalize("NFKC").trim().toLowerCase());
}

/** Returns a message for the password field, or null when the password is acceptable. */
export function checkNewPassword(
  password: string,
  { identifier }: { identifier: string },
): string | null {
  // Check the same text that gets hashed (NFKC), so full-width look-alikes can't slip past.
  password = password.normalize("NFKC");
  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (length > MAX_PASSWORD_LENGTH) return `Use ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  if (password.trim().toLowerCase() === identifier.trim().toLowerCase()) {
    return "Don’t use your student code or username as your password.";
  }
  if (isCommonPassword(password)) {
    return "This password is too common and easy to guess. Choose another one.";
  }
  return null;
}
