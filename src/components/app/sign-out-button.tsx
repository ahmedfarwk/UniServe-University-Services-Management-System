"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Sign-out buttons go inside `<form action={signOutAction}>` and show progress while it runs. */
export function SignOutButton({ className }: { className?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="secondary"
      pending={pending}
      pendingLabel="Signing out…"
      className={className}
    >
      Sign out
    </Button>
  );
}

/** The icon-only version in the staff and admin sidebar. */
export function SignOutIconButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-label={pending ? "Signing out…" : "Sign out"}
      aria-disabled={pending || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
      className="grid size-11 shrink-0 place-items-center rounded-button text-ink-on-petrol-muted transition-[background-color,color] duration-150 hover:bg-petrol-800 hover:text-white"
    >
      {pending ? (
        <LoaderCircle
          aria-hidden="true"
          className="size-5 animate-spin motion-reduce:animate-none"
        />
      ) : (
        <LogOut aria-hidden="true" className="size-5" />
      )}
    </button>
  );
}
