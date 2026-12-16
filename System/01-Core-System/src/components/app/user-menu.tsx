"use client";

import Link from "next/link";
import { useRef } from "react";
import { DropdownMenu } from "radix-ui";
import { KeyRound, LogOut } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";

import { initials, type ShellUser } from "./nav-icons";

/** The signed-in user's menu: change password and sign out (a POST form in the real app). */
export function UserMenu({ user }: { user: ShellUser }) {
  const signOutForm = useRef<HTMLFormElement>(null);
  return (
    <>
      {/*
        Selecting the menu item closes the menu, and React removes the item in the same event,
        so a submit button inside it would be cancelled. The item submits this form instead,
        which stays mounted outside the menu.
      */}
      <form ref={signOutForm} action={signOutAction} hidden />
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="flex h-11 items-center gap-3 rounded-button pr-1 pl-2 transition-[background-color] duration-150 hover:bg-petrol-800">
          <span className="sr-only text-right lg:not-sr-only">
            <span className="sr-only">Account menu: </span>
            <span className="block text-small leading-tight font-semibold">{user.name}</span>
            <span className="block text-caption text-ink-on-petrol-muted tabular-nums">
              {user.detail}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-full bg-petrol-700 text-small font-bold text-white ring-2 ring-petrol-800"
          >
            {initials(user.name)}
          </span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-50 min-w-56 rounded-panel border border-line bg-surface p-1.5 text-ink shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            <div className="px-3 py-2 lg:hidden">
              <p className="text-small font-semibold">{user.name}</p>
              <p className="text-caption text-ink-muted tabular-nums">{user.detail}</p>
            </div>
            <DropdownMenu.Item asChild>
              <Link
                href="/change-password"
                className="flex h-11 items-center gap-3 rounded-control px-3 text-small font-semibold outline-none data-[highlighted]:bg-petrol-50"
              >
                <KeyRound aria-hidden="true" className="size-4 text-ink-muted" />
                Change password
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item onSelect={() => signOutForm.current?.requestSubmit()} asChild>
              <button
                type="button"
                className="w-full flex h-11 cursor-pointer items-center gap-3 rounded-control px-3 text-small font-semibold outline-none data-[highlighted]:bg-petrol-50"
              >
                <LogOut aria-hidden="true" className="size-4 text-ink-muted" />
                Sign out
              </button>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}
