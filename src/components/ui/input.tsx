"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

import { useFieldControl } from "./field";

const controlClass = cn(
  "w-full rounded-control border border-control-line bg-surface px-3 text-body text-ink",
  "placeholder:text-ink-muted/80 transition-[border-color,box-shadow] duration-150",
  "hover:border-petrol-700 focus-visible:border-petrol-700 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-petrol-700/25",
  "aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/20",
  "disabled:cursor-not-allowed disabled:bg-paper disabled:text-ink-muted",
);

export function Input({ className, ...props }: ComponentProps<"input">) {
  const field = useFieldControl();
  return <input className={cn(controlClass, "h-11", className)} {...field} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  const field = useFieldControl();
  return (
    <textarea
      className={cn(controlClass, "min-h-28 py-2.5 leading-relaxed", className)}
      {...field}
      {...props}
    />
  );
}

export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  const field = useFieldControl();
  return (
    <select
      className={cn(
        controlClass,
        "h-11 appearance-none bg-[url('data:image/svg+xml;utf8,<svg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2216%22%20height=%2216%22%20viewBox=%220%200%2024%2024%22%20fill=%22none%22%20stroke=%22%23506365%22%20stroke-width=%222%22><path%20d=%22m6%209%206%206%206-6%22/></svg>')] bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-10",
        className,
      )}
      {...field}
      {...props}
    >
      {children}
    </select>
  );
}
