"use client";

import { useEffect } from "react";

/**
 * Removes one-time flags (such as `?updated=` after a change) from the address once their
 * message has been shown, so reloading or sharing the page doesn't repeat it. The hash is kept.
 */
export function ForgetParams({ names }: { names: readonly string[] }) {
  const key = names.join(",");
  useEffect(() => {
    const url = new URL(window.location.href);
    let changed = false;
    for (const name of key.split(",")) {
      if (url.searchParams.has(name)) {
        url.searchParams.delete(name);
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, "", url);
  }, [key]);
  return null;
}
