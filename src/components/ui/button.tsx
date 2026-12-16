"use client";

import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Slot } from "radix-ui";
import { LoaderCircle } from "lucide-react";

/**
 * One button family. 44px is the default so every button is a comfortable
 * touch target; `sm` (36px) is for dense desktop tables only.
 */
const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-button font-semibold whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,transform] duration-150 ease-out",
    "active:not-disabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-55",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[1.125rem]",
  ],
  {
    variants: {
      variant: {
        primary: "bg-petrol-700 text-white hover:bg-petrol-900",
        secondary:
          "border border-control-line bg-surface text-ink hover:border-petrol-700 hover:bg-petrol-50",
        quiet: "text-petrol-700 hover:bg-petrol-50 hover:text-petrol-900",
        danger: "bg-rejected-ink text-white hover:bg-danger-strong",
      },
      size: {
        md: "h-11 px-4 text-body",
        sm: "h-11 px-3 text-small lg:h-9",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** While true the button shows a spinner and its pending label; it stays focusable. */
    pending?: boolean;
    pendingLabel?: string;
  };

function Button({
  className,
  variant,
  size,
  asChild = false,
  pending = false,
  pendingLabel,
  children,
  onClick,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      className={cn(buttonVariants({ variant, size }), pending && "cursor-wait", className)}
      {...props}
      onClick={(event) => {
        // A pending button stays focusable but never submits twice (Enter included).
        if (pending) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {pending ? (
        <>
          <LoaderCircle aria-hidden="true" className="animate-spin" />
          {pendingLabel ?? children}
        </>
      ) : (
        children
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
