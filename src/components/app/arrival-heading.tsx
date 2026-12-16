"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A section heading that takes focus when it appears, so a keyboard or screen-reader user
 * who opened the section (Create account, Create service) starts reading there instead of at the top.
 */
export function ArrivalHeading({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h2
      ref={ref}
      id={id}
      tabIndex={-1}
      className="rounded-control text-section font-bold text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-petrol-700"
    >
      {children}
    </h2>
  );
}
