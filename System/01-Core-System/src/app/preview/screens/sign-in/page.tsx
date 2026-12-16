import type { Metadata } from "next";
import Link from "next/link";

import { BrandMark, BrandName } from "@/components/app/brand";
import { DepartmentSign } from "@/components/app/department-sign";

import { CATEGORIES } from "../../_data";
import { SignInForm } from "./sign-in-form";
import { guardDesignPreview } from "../../_gate";

export const metadata: Metadata = { title: "Sign in (preview)" };

export default async function SignInPreview() {
  await guardDesignPreview();
  return (
    <div className="flex min-h-[calc(100dvh-30px)] flex-col lg:flex-row">
      <aside
        aria-label="About UniServe"
        data-surface="petrol"
        className="bg-petrol-900 px-6 py-8 text-white sm:px-10 lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:py-12 xl:px-16"
      >
        <div className="flex items-center gap-2.5">
          <BrandMark className="[&_rect]:fill-petrol-800" />
          <BrandName />
        </div>
        <div className="mt-8 lg:mt-0">
          <p className="max-w-[18ch] text-title font-bold text-balance sm:text-title-lg lg:text-display">
            Ask the university, then follow your request to the finish.
          </p>
          <div className="mt-10 hidden lg:block">
            <p className="mb-3 text-small font-semibold text-ink-on-petrol-muted">
              Where your request goes
            </p>
            <ul className="divide-y divide-petrol-800 border-y border-petrol-800">
              {CATEGORIES.map((c) => (
                <li key={c.kind} className="flex items-center gap-4 py-3">
                  <DepartmentSign kind={c.kind} className="bg-petrol-800" />
                  <div className="min-w-0">
                    <p className="font-semibold">{c.department}</p>
                    <p className="text-small text-ink-on-petrol-muted">{c.examples}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-8 hidden text-small text-ink-on-petrol-muted lg:block">
          Works on the campus network, with no internet connection needed.
        </p>
      </aside>

      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-start justify-center px-5 py-10 sm:px-10 lg:items-center"
      >
        <div className="w-full max-w-[420px]">
          <h1 className="text-title font-bold text-ink">Sign in to UniServe</h1>
          <p className="mt-1.5 text-ink-muted">
            Students use their student code. Staff and admins use their username.
          </p>
          <div className="mt-8">
            <SignInForm />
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
        </div>
      </main>
    </div>
  );
}
