import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/app/auth-frame";
import { Notice } from "@/components/ui/notice";
import { getCurrentUser, ROLE_HOME } from "@/lib/auth/current-user";
import { safeNextPath } from "@/lib/auth/input";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (user) redirect(user.mustChangePassword ? "/change-password" : ROLE_HOME[user.role]);

  const kind = one(params.as) === "staff" ? "staff" : "student";
  const next = safeNextPath(one(params.next));
  const signedOut = one(params.signedOut) === "1";
  const ended = one(params.ended);

  return (
    <AuthFrame>
      {signedOut ? <Notice tone="success" title="You’ve signed out." className="mb-8" /> : null}
      {ended === "sessionEnded" ? (
        <Notice title="Sign in again to continue." className="mb-8">
          Your session ended, for example because your password was changed in another window. Sign
          in with your current password.
        </Notice>
      ) : null}
      {ended === "tooManyWrongPasswords" ? (
        <Notice
          tone="error"
          live={false}
          title="You’ve been signed out to protect your account."
          className="mb-8"
        >
          The current password was entered wrongly 5 times. Signing in from this device pauses for
          15 minutes. If you’ve forgotten your password, ask an administrator to reset it.
        </Notice>
      ) : null}
      <h1 className="text-title font-bold text-ink">Sign in to UniServe</h1>
      <p className="mt-1.5 text-ink-muted">
        Students use their student code. Staff and admins use their username.
      </p>
      <div className="mt-8">
        <LoginForm defaultKind={kind} next={next} />
      </div>
      <p className="mt-8 border-t border-line pt-6 text-small text-ink-muted">
        New student?{" "}
        <Link
          href="/register"
          className="font-semibold text-petrol-700 underline underline-offset-2 hover:text-petrol-900"
        >
          Create your account
        </Link>
      </p>
    </AuthFrame>
  );
}
