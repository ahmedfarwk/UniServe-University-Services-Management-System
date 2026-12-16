"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";

import { BrandMark, BrandName } from "@/components/app/brand";
import { Button } from "@/components/ui/button";

/**
 * When a signed-in page can't load its data (the database is down, say), say so plainly and
 * offer a retry. The error itself is never shown: it may hold internal details.
 */
export default function SignedInError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <main
      id="main"
      className="grid min-h-dvh place-items-center bg-paper px-5 py-12"
      data-error-digest={error.digest}
    >
      <div className="w-full max-w-[460px] rounded-panel border border-line bg-surface p-8 shadow-float">
        <span className="flex items-center gap-2.5">
          <BrandMark />
          <BrandName />
        </span>
        <span
          aria-hidden="true"
          className="mt-8 grid size-12 place-items-center rounded-button bg-rejected-tint text-rejected-ink"
        >
          <TriangleAlert className="size-6" />
        </span>
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-title font-bold text-ink outline-none">
          This page didn’t load
        </h1>
        <p className="mt-2 text-ink-muted">
          UniServe couldn’t read your information just now. Nothing you sent was lost. Try again in
          a moment.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={reset}>
            <RotateCw aria-hidden="true" />
            Try again
          </Button>
          <Button asChild variant="secondary">
            <Link href="/">Go to your home page</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
