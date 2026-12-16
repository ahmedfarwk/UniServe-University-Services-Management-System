import type { Metadata } from "next";
import Link from "next/link";

import { signOutAction } from "@/app/actions/auth";
import { AuthFrame } from "@/components/app/auth-frame";
import { PageHeader } from "@/components/app/page-header";
import { RoleShell } from "@/components/app/role-shell";
import { SignOutButton } from "@/components/app/sign-out-button";
import { Notice } from "@/components/ui/notice";
import { requireUser, ROLE_HOME } from "@/lib/auth/current-user";

import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Change your password" };

/**
 * Change password (design §6.5, US-20). Every signed-in user can open it. While a Temporary
 * Password is active it is the only page that opens, so it then stands alone, without the
 * navigation, with sign-out as the only other way out.
 */
export default async function ChangePasswordPage() {
  const user = await requireUser({ allowTemporaryPassword: true, returnTo: "/change-password" });
  const form = (
    <ChangePasswordForm
      identifier={user.studentCode ?? user.username ?? ""}
      identifierLabel={user.studentCode ? "student code" : "username"}
      temporary={user.mustChangePassword}
    />
  );

  if (user.mustChangePassword) {
    return (
      <AuthFrame>
        <h1 className="text-title font-bold text-ink">Choose a new password</h1>
        <p className="mt-1.5 text-ink-muted">
          An administrator gave you a temporary password. Replace it with one only you know before
          you continue to UniServe.
        </p>
        <div className="mt-8">{form}</div>
        <div className="mt-8 border-t border-line pt-6">
          <p className="mb-3 text-small text-ink-muted">
            Not ready? Sign out, and you’ll be asked again next time you sign in.
          </p>
          <form action={signOutAction}>
            <SignOutButton className="w-full" />
          </form>
        </div>
      </AuthFrame>
    );
  }

  return (
    <RoleShell user={user}>
      <PageHeader
        title="Change your password"
        description="Enter your current password, then choose a new one."
      />
      <div className="mt-8 max-w-[420px]">
        <Notice className="mb-8" title="This signs out your other devices.">
          Anywhere else you’re signed in, you’ll need to sign in again with the new password.
        </Notice>
        {form}
        <p className="mt-8 border-t border-line pt-6 text-small">
          <Link
            href={ROLE_HOME[user.role]}
            className="font-semibold text-petrol-700 underline underline-offset-2 hover:text-petrol-900"
          >
            Cancel and go back
          </Link>
        </p>
      </div>
    </RoleShell>
  );
}
