"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { recordAudit } from "@/lib/auth/audit";
import {
  getCurrentUser,
  requestClientKey,
  ROLE_HOME,
  sessionCookie,
} from "@/lib/auth/current-user";
import { nextPathFor, type SignInKind } from "@/lib/auth/input";
import { registerStudent, type RegistrationField } from "@/lib/auth/register";
import { revokeSession } from "@/lib/auth/sessions";
import { signIn } from "@/lib/auth/sign-in";
import { db } from "@/lib/prisma";

export type SignInState = {
  attempt: number;
  kind?: SignInKind;
  identifier?: string;
  fieldErrors?: Partial<Record<"identifier" | "password", string>>;
  error?: { title: string; detail?: string };
};

const text = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};

async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(sessionCookie.name, token, {
    ...sessionCookie.options,
    expires: expiresAt,
  });
}

/** Sign-in (design §6.5). Every failure for a real or unknown account reads the same. */
export async function signInAction(previous: SignInState, data: FormData): Promise<SignInState> {
  const kind: SignInKind = text(data, "kind") === "staff" ? "staff" : "student";
  const idLabel = kind === "student" ? "student code" : "username";
  const identifier = text(data, "identifier").slice(0, 256);
  const password = text(data, "password");
  const attempt = previous.attempt + 1;

  const fieldErrors: SignInState["fieldErrors"] = {};
  if (!identifier.trim()) fieldErrors.identifier = `Enter your ${idLabel}.`;
  if (!password) fieldErrors.password = "Enter your password.";
  if (fieldErrors.identifier || fieldErrors.password)
    return { attempt, kind, identifier, fieldErrors };

  const result = await signIn(db, {
    kind,
    identifier,
    password,
    clientKey: await requestClientKey(),
    previousToken: (await cookies()).get(sessionCookie.name)?.value,
  });

  if (!result.ok) {
    const error =
      result.reason === "blocked"
        ? {
            title: "Too many attempts. Try again in a few minutes.",
            detail:
              "Sign-in pauses for 15 minutes after 5 failed attempts. If you’ve forgotten your password, ask an administrator to reset it.",
          }
        : result.reason === "busy"
          ? {
              title: "The service is busy. Try again.",
              detail: "Wait a moment, then sign in again.",
            }
          : {
              title: `Incorrect ${idLabel} or password.`,
              detail:
                "Check both and try again. After 5 failed attempts in 15 minutes, sign-in pauses for 15 minutes.",
            };
    return { attempt, kind, identifier, error };
  }

  await setSessionCookie(result.token, result.expiresAt);
  if (result.user.mustChangePassword) redirect("/change-password");
  redirect(nextPathFor(result.user.role, text(data, "next")) ?? ROLE_HOME[result.user.role]);
}

export type RegisterState = {
  attempt: number;
  studentCode?: string;
  fieldErrors?: Partial<Record<RegistrationField, string>>;
  error?: { title: string; detail?: string };
};

/** Student registration (design §6.4). Failed database checks share one message. */
export async function registerAction(
  previous: RegisterState,
  data: FormData,
): Promise<RegisterState> {
  const studentCode = text(data, "studentCode").slice(0, 256);
  const attempt = previous.attempt + 1;
  const result = await registerStudent(db, {
    studentCode,
    password: text(data, "password").slice(0, 1024),
    confirmPassword: text(data, "confirmPassword").slice(0, 1024),
    clientKey: await requestClientKey(),
  });

  if (!result.ok) {
    if (result.reason === "invalid")
      return { attempt, studentCode, fieldErrors: result.fieldErrors };
    const error =
      result.reason === "blocked"
        ? {
            title: "Too many attempts. Try again in a few minutes.",
            detail: "Registration pauses for 15 minutes after 10 unsuccessful attempts.",
          }
        : result.reason === "busy"
          ? {
              title: "The service is busy. Try again.",
              detail: "Wait a moment, then register again.",
            }
          : {
              title: "We couldn’t register this student code.",
              detail:
                "Check the code and try again. If you already have an account, sign in instead. If the problem continues, contact Student Affairs.",
            };
    return { attempt, studentCode, error };
  }

  // Registration starts a fresh session; drop any session the browser already had.
  const store = await cookies();
  await revokeSession(db, store.get(sessionCookie.name)?.value);
  await setSessionCookie(result.token, result.expiresAt);
  redirect("/home?welcome=1");
}

/** Logout (POST only): ends this session and clears the cookie. */
export async function signOutAction(): Promise<void> {
  const store = await cookies();
  const user = await getCurrentUser();
  await revokeSession(db, store.get(sessionCookie.name)?.value);
  // Expire it with the same flags it was set with: browsers ignore a __Host- cookie without Secure.
  store.set(sessionCookie.name, "", { ...sessionCookie.options, maxAge: 0 });
  if (user) {
    await recordAudit(db, {
      action: "SIGNED_OUT",
      clientKey: await requestClientKey(),
      actorId: user.id,
      targetId: user.id,
    });
  }
  redirect("/login?signedOut=1");
}
