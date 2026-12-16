"use client";

import type { ComponentProps } from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn("flex w-full gap-1 border-b border-line", className)}
      {...props}
    />
  );
}

/** One tab language across UniServe: a petrol underline marks the selected tab. */
export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "-mb-px inline-flex h-11 items-center justify-center gap-2 border-b-[3px] border-transparent px-3 text-small font-semibold text-ink-muted",
        "transition-[color,border-color] duration-150 hover:border-line hover:text-ink",
        "data-[state=active]:border-petrol-700 data-[state=active]:text-ink",
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;
