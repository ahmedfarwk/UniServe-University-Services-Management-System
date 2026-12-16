"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

import { Notice } from "@/components/ui/notice";

/**
 * A form-level error. It mounts again for every failed submit (give it a new key).
 * - Field problems are announced as an alert and leave focus on the first invalid field.
 * - A whole-form error (takeFocus) is announced once, by moving focus to it, so keyboard and
 *   screen-reader users start reading from it. It is not also a live region, which would
 *   read it twice.
 */
export function FormAlert({
  title,
  takeFocus = false,
  children,
}: {
  title: string;
  takeFocus?: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (takeFocus) ref.current?.focus();
  }, [takeFocus]);
  return (
    <div
      ref={ref}
      data-form-alert=""
      tabIndex={takeFocus ? -1 : undefined}
      role={takeFocus ? "group" : undefined}
      aria-labelledby={takeFocus ? titleId : undefined}
      className="rounded-panel"
    >
      <Notice tone="error" title={title} titleId={titleId} live={!takeFocus}>
        {children}
      </Notice>
    </div>
  );
}
