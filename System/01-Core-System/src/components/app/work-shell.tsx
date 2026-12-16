import type { ReactNode } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";

import { signOutAction } from "@/app/actions/auth";
import { SignOutIconButton } from "./sign-out-button";

import { BrandMark, BrandName } from "./brand";
import { MobileMenu } from "./mobile-menu";
import { initials, NAV_ICONS, type NavItem, type ShellUser } from "./nav-icons";
import { CountPill } from "./student-shell";

/**
 * Staff and admins work here for hours: a petrol sidebar (their workstation),
 * icons only on tablets, a top bar with a menu sheet on phones.
 */
export function WorkShell({
  nav,
  current,
  user,
  children,
}: {
  nav: NavItem[];
  current: string;
  user: ShellUser;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh">
      {/* The petrol column runs the full page height; the sidebar sticks inside it. */}
      <div data-surface="petrol" className="hidden shrink-0 bg-petrol-900 md:block">
        <aside
          data-surface="petrol"
          className="sticky top-0 flex h-[calc(100dvh-var(--preview-banner,0px))] w-[76px] flex-col text-white lg:w-[248px]"
        >
          <Link
            href={nav[0]?.href ?? "/"}
            className="m-3 flex h-12 items-center gap-2.5 rounded-button px-2.5 lg:px-3"
          >
            <BrandMark className="[&_rect]:fill-petrol-800" />
            <BrandName className="sr-only lg:not-sr-only" />
          </Link>
          <nav aria-label="Main" className="mt-2 flex-1 px-3">
            <NavList nav={nav} current={current} collapsible />
          </nav>
          <UserBlock user={user} collapsible />
        </aside>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          data-surface="petrol"
          className="sticky top-0 z-30 flex h-16 items-center justify-between bg-petrol-900 px-3 text-white md:hidden"
        >
          <Link
            href={nav[0]?.href ?? "/"}
            className="flex h-11 items-center gap-2.5 rounded-button px-2"
          >
            <BrandMark className="[&_rect]:fill-petrol-800" />
            <BrandName />
          </Link>
          <MobileMenu>
            <nav aria-label="Main" className="flex-1">
              <NavList nav={nav} current={current} />
            </nav>
            <UserBlock user={user} />
          </MobileMenu>
        </header>
        <main id="main" tabIndex={-1} className="flex-1">
          <div className="mx-auto w-full max-w-[1200px] px-5 py-6 md:px-8 md:py-8 lg:px-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function NavList({
  nav,
  current,
  collapsible = false,
}: {
  nav: NavItem[];
  current: string;
  collapsible?: boolean;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {nav.map((item) => {
        const Icon = NAV_ICONS[item.icon];
        const active = item.href === current;
        return (
          <li key={item.href} className="group/nav relative">
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-11 items-center gap-3 rounded-button px-3 text-small font-semibold transition-[background-color,color] duration-150",
                collapsible && "justify-center lg:justify-start",
                active
                  ? "bg-petrol-800 text-white"
                  : "text-ink-on-petrol-muted hover:bg-petrol-800/70 hover:text-white",
              )}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute top-2 bottom-2 -left-3 w-[3px] rounded-r-full bg-signal"
                />
              ) : null}
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className={cn(collapsible && "sr-only lg:not-sr-only", "flex-1")}>
                {item.label}
              </span>
              {item.count ? (
                <span className={cn(collapsible && "absolute top-1 right-1 lg:static")}>
                  <CountPill
                    count={item.count}
                    label={`${item.count} ${item.countNoun ?? "waiting"}`}
                  />
                </span>
              ) : null}
            </Link>
            {collapsible ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-full z-40 ml-3 hidden -translate-y-1/2 rounded-control bg-petrol-950 px-2.5 py-1.5 text-caption font-semibold whitespace-nowrap text-white opacity-0 shadow-float transition-opacity duration-150 group-hover/nav:opacity-100 group-has-[:focus-visible]/nav:opacity-100 md:block lg:hidden"
              >
                {item.label}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function UserBlock({ user, collapsible = false }: { user: ShellUser; collapsible?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-t border-petrol-800 p-3",
        collapsible && "items-center lg:items-stretch",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-petrol-700 text-small font-bold"
        >
          {initials(user.name)}
        </span>
        <div className={cn("min-w-0 flex-1", collapsible && "sr-only lg:not-sr-only")}>
          <p className="truncate text-small font-semibold" title={user.name}>
            {user.name}
          </p>
          <p className="truncate text-caption text-ink-on-petrol-muted" title={user.detail}>
            {user.detail}
          </p>
        </div>
      </div>
      <div className={cn("flex items-center gap-1", collapsible && "flex-col lg:flex-row")}>
        <div
          className={cn("group/act relative", !collapsible && "flex-1", collapsible && "lg:flex-1")}
        >
          <Link
            href="/change-password"
            className="flex h-11 min-w-11 w-full items-center justify-center gap-2.5 rounded-button px-3 text-small font-semibold text-ink-on-petrol-muted transition-[background-color,color] duration-150 hover:bg-petrol-800 hover:text-white lg:justify-start"
          >
            <KeyRound aria-hidden="true" className="size-5 shrink-0" />
            <span className={cn(collapsible && "sr-only lg:not-sr-only")}>Change password</span>
          </Link>
          {collapsible ? <RailTip>Change password</RailTip> : null}
        </div>
        {/* Logout is a POST (a Server Action), never a link: no GET request changes data. */}
        <form action={signOutAction} className="group/act relative">
          <SignOutIconButton />
          {collapsible ? <RailTip>Sign out</RailTip> : null}
        </form>
      </div>
    </div>
  );
}

/** The label beside an icon-only control in the tablet rail, on hover or keyboard focus. */
function RailTip({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-full z-40 ml-3 hidden -translate-y-1/2 rounded-control bg-petrol-950 px-2.5 py-1.5 text-caption font-semibold whitespace-nowrap text-white opacity-0 shadow-float transition-opacity duration-150 group-hover/act:opacity-100 group-has-[:focus-visible]/act:opacity-100 md:block lg:hidden"
    >
      {children}
    </span>
  );
}
