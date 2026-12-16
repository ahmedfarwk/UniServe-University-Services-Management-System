import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/app/auth-frame";
import { getCurrentUser, ROLE_HOME } from "@/lib/auth/current-user";

import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create your account" };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.mustChangePassword ? "/change-password" : ROLE_HOME[user.role]);

  return (
    <AuthFrame>
      <h1 className="text-title font-bold text-ink">Create your student account</h1>
      <p className="mt-1.5 text-ink-muted">
        Use the student code from your university ID card. Your name comes from the
        university&rsquo;s records, so there&rsquo;s nothing else to fill in.
      </p>
      <div className="mt-8">
        <RegisterForm />
      </div>
      <p className="mt-8 border-t border-line pt-6 text-small text-ink-muted">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-petrol-700 underline underline-offset-2 hover:text-petrol-900"
        >
          Sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
