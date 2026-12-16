"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A password input with a show/hide toggle. Put it inside a Field for its label and errors. */
export function PasswordInput({
  className,
  toggleLabel = "Show password",
  ...props
}: Omit<ComponentProps<"input">, "type"> & {
  /** Names the toggle when a form has several password fields ("Show new password"). */
  toggleLabel?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? "text" : "password"}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        className={cn("pr-12", className)}
      />
      <button
        type="button"
        aria-pressed={visible}
        aria-label={toggleLabel}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-control text-ink-muted transition-[color] duration-150 hover:text-ink"
      >
        {visible ? (
          <EyeOff aria-hidden="true" className="size-5" />
        ) : (
          <Eye aria-hidden="true" className="size-5" />
        )}
      </button>
    </div>
  );
}
