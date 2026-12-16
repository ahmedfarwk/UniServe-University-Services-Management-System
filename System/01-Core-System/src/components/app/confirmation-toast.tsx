"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

import { ToastView } from "@/components/ui/toast";

const SHOW_MS = 8_000;

/**
 * A confirmation after a completed action (registering, changing the password).
 * - The live region is on the page before the message goes into it, so screen readers
 *   announce it.
 * - It slides in above the phone tab bar, when there is one, and the iPhone home indicator,
 *   can be closed,
 *   and leaves after 8 seconds, but never while it is hovered or holds focus.
 * - The flag that asked for it leaves the address, so a reload doesn't show it again.
 */
export function ConfirmationToast({
  title,
  param,
  children,
}: {
  title: string;
  /** The query parameter that asked for this message; removed from the address. */
  param: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<"waiting" | "open" | "closed">("waiting");
  const [paused, setPaused] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(null, "", url);
    const frame = window.requestAnimationFrame(() => setState("open"));
    return () => window.cancelAnimationFrame(frame);
  }, [param]);

  useEffect(() => {
    if (state !== "open" || paused) return;
    const timer = window.setTimeout(() => setState("closed"), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [state, paused]);

  function close() {
    // Don't strand keyboard focus on a button that is about to disappear.
    if (box.current?.contains(document.activeElement)) document.getElementById("main")?.focus();
    setState("closed");
  }

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(var(--tab-bar,0px)+1.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center md:inset-x-auto md:right-6 md:bottom-6"
    >
      {state === "open" ? (
        <div
          ref={box}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
          }}
          className="relative w-full max-w-sm animate-in duration-200 fade-in-0 slide-in-from-bottom-4"
        >
          <ToastView live={false} title={title} className="pr-14">
            {children}
          </ToastView>
          <button
            type="button"
            aria-label="Close message"
            onClick={close}
            className="absolute top-1.5 right-1.5 grid size-11 place-items-center rounded-button text-ink-on-petrol-muted transition-[background-color,color] duration-150 hover:bg-petrol-800 hover:text-white"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
