"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Moves focus to its content once, when the page arrives with it: a message that is already
 * on the page when it loads isn't read out by a live region, but focused text is. Give a
 * label only when the content has no heading of its own, or it is announced twice.
 */
export function FocusOnArrival({ label, children }: { label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} aria-label={label} role="group" className="outline-none">
      {children}
    </div>
  );
}
