"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { changePassword, type PasswordChangeField } from "@/lib/auth/change-password";
import {
  getCurrentUser,
  requestClientKey,
  ROLE_HOME,
  sessionCookie,
} from "@/lib/auth/current-user";
import { db } from "@/lib/prisma";

export type ChangePasswordState = {
  attempt: number;
  fieldErrors?: Partial<Record<PasswordChangeField, string>>;
  error?: { title: string; detail?: string };
};

const text = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, 1024) : "";
};

/** Change password (design §6.5). Open to every signed-in user, temporary password or not. */
export async function changePasswordAction(
  previous: ChangePasswordState,
  data: FormData,
): Promise<ChangePasswordState> {
  const user = await getCurrentUser();
  // The session ended while the form was open (often: the password changed in another window).
  if (!user) return signOutHere("sessionEnded");
  const attempt = previous.attempt + 1;
  const result = await changePassword(db, {
    userId: user.id,
    sessionId: user.sessionId,
    currentPassword: text(data, "currentPassword"),
    newPassword: text(data, "newPassword"),
    confirmPassword: text(data, "confirmPassword"),
    clientKey: await requestClientKey(),
  });
  if (result.ok) {
    const store = await cookies();
    // The old session is gone: this browser continues on a fresh one.
    store.set(sessionCookie.name, result.token, {
      ...sessionCookie.options,
      expires: result.expiresAt,
    });
    redirect(`${ROLE_HOME[result.role]}?passwordChanged=1`);
  }

  switch (result.reason) {
    case "invalid":
      return { attempt, fieldErrors: result.fieldErrors };
    case "incorrect":
      return {
        attempt,
        fieldErrors: {
          currentPassword:
            "That isn’t your current password. After 5 wrong tries in 15 minutes, changes pause for 15 minutes.",
        },
      };
    case "blocked":
      // The session has ended (it may have been stolen): sign in again, after the pause.
      return signOutHere("tooManyWrongPasswords");
    case "busy":
      return {
        attempt,
        error: {
          title: "The service is busy. Try again.",
          detail: "Your password hasn’t changed. Wait a moment, then enter it again.",
        },
      };
    case "stale":
      return signOutHere("sessionEnded");
  }
}

/** This browser's session has ended: clear the cookie and explain why on the sign-in page. */
async function signOutHere(reason: "sessionEnded" | "tooManyWrongPasswords"): Promise<never> {
  (await cookies()).set(sessionCookie.name, "", { ...sessionCookie.options, maxAge: 0 });
  redirect(`/login?ended=${reason}`);
}
