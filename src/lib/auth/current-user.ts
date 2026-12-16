import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { Role } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { db } from "@/lib/prisma";

import { clientKeyFrom } from "./client-key";
import { sessionCookieConfig } from "./cookie-config";
import { validateSession, type AuthUser } from "./sessions";

export const sessionCookie = sessionCookieConfig(env.APP_URL);

/** Where each role lands after signing in. */
export const ROLE_HOME: Record<Role, string> = {
  STUDENT: "/home",
  STAFF: "/queue",
  ADMIN: "/admin",
};

/** The signed-in user for this request, read fresh from the database once per request. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(sessionCookie.name)?.value;
  return validateSession(db, token);
});

/**
 * Every page and Server Action reaches this through requireCapability (lib/authz/require.ts). Signed-out visitors go to sign-in;
 * while a Temporary Password is active, the only page that opens is /change-password.
 */
export async function requireUser({
  allowTemporaryPassword = false,
  returnTo,
}: { allowTemporaryPassword?: boolean; returnTo?: string } = {}): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login");
  if (user.mustChangePassword && !allowTemporaryPassword) redirect("/change-password");
  return user;
}

export async function requestClientKey(): Promise<string> {
  return clientKeyFrom(await headers(), env.TRUSTED_PROXY_HOPS);
}
