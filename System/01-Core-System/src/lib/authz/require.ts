import "server-only";

import { notFound } from "next/navigation";

import { requireUser } from "@/lib/auth/current-user";

import { can, type Capability } from "./capabilities";

/**
 * Every page and Server Action starts here (design §7): signed-out visitors go to sign-in, a
 * Temporary Password allows only /change-password, and a user without the capability gets a
 * generic not-found, which never confirms what exists elsewhere.
 */
export async function requireCapability(
  capability: Capability,
  options: { returnTo?: string } = {},
) {
  const user = await requireUser(options);
  if (!can(user.role, capability)) notFound();
  return user;
}
