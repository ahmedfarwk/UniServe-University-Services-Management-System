"use client";

import { useState, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { Menu, X } from "lucide-react";

import { BrandMark, BrandName } from "./brand";

/** The phone menu: a sheet from the left, closed with Escape, the close button or the overlay. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label="Open menu"
        className="grid size-11 place-items-center rounded-button text-white transition-[background-color] duration-150 hover:bg-petrol-800"
      >
        <Menu aria-hidden="true" className="size-6" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-petrol-950/55 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          data-surface="petrol"
          className="fixed inset-y-0 left-0 z-50 flex w-[min(320px,86vw)] flex-col overscroll-contain bg-petrol-900 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white shadow-float duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left"
        >
          <div className="flex h-16 items-center justify-between px-3">
            <span className="flex items-center gap-2.5 px-2">
              <BrandMark className="[&_rect]:fill-petrol-800" />
              <BrandName />
            </span>
            <Dialog.Close
              aria-label="Close menu"
              className="grid size-11 place-items-center rounded-button transition-[background-color] duration-150 hover:bg-petrol-800"
            >
              <X aria-hidden="true" className="size-6" />
            </Dialog.Close>
          </div>
          <Dialog.Title className="sr-only">Menu</Dialog.Title>
          <Dialog.Description className="sr-only">Pages you can open</Dialog.Description>
          {/* Following a link closes the sheet; the shell stays mounted across navigation. */}
          <div
            className="flex flex-1 flex-col px-3 pt-2"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) setOpen(false);
            }}
          >
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
