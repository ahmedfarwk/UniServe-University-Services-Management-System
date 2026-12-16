import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

import { BrandMark, BrandName } from "./brand";
import { NAV_ICONS, type NavItem, type ShellUser } from "./nav-icons";
import { UserMenu } from "./user-menu";

/**
 * Students visit briefly: a petrol sign band on top, and on phones a tab bar
 * within thumb reach. The signal marker shows where they are.
 */
export function StudentShell({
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
  // A tab bar with one destination is no navigation; it appears once there are two.
  const tabBar = nav.length > 1;
  return (
    <div className={cn("flex min-h-dvh flex-col", tabBar && "max-md:[--tab-bar:4rem]")}>
      <header data-surface="petrol" className="sticky top-0 z-30 bg-petrol-900 text-white">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-8 px-5 md:px-8">
          <Link href={nav[0]?.href ?? "/"} className="flex items-center gap-2.5 rounded-button">
            <BrandMark className="[&_rect]:fill-petrol-800" />
            <BrandName />
          </Link>
          <nav aria-label="Main" className="hidden h-full md:block">
            <ul className="flex h-full items-stretch gap-1">
              {nav.map((item) => {
                const active = item.href === current;
                return (
                  <li key={item.href} className="relative flex">
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "my-auto flex h-11 items-center gap-2 rounded-button px-3 text-small font-semibold transition-[background-color,color] duration-150",
                        active
                          ? "text-white"
                          : "text-ink-on-petrol-muted hover:bg-petrol-800 hover:text-white",
                      )}
                    >
                      {item.label}
                      {item.count ? (
                        <CountPill count={item.count} label={`${item.count} unread`} />
                      ) : null}
                    </Link>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-signal"
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="ml-auto">
            <UserMenu user={user} />
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1">
        <div
          className={cn(
            "mx-auto w-full max-w-[1200px] px-5 pt-6 pb-12 md:px-8 md:pt-8",
            tabBar && "max-md:pb-28",
          )}
        >
          {children}
        </div>
      </main>

      {tabBar ? (
        <nav
          aria-label="Main"
          data-tab-bar=""
          data-surface="petrol"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-petrol-800 bg-petrol-900 pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {/* One column per destination, so two tabs share the bar evenly. */}
          <ul
            className="grid"
            style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
          >
            {nav.map((item) => {
              const Icon = NAV_ICONS[item.icon];
              const active = item.href === current;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex h-16 flex-col items-center justify-center gap-1 text-caption font-semibold",
                      active ? "text-white" : "text-ink-on-petrol-muted",
                    )}
                  >
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 h-[3px] w-8 rounded-b-full bg-signal"
                      />
                    ) : null}
                    <span className="relative">
                      <Icon aria-hidden="true" className="size-5" />
                      {item.count ? (
                        <span className="absolute -top-1.5 -right-2.5">
                          <CountPill count={item.count} label={`${item.count} unread`} />
                        </span>
                      ) : null}
                    </span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}

export function CountPill({ count, label }: { count: number; label: string }) {
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1.5 text-micro leading-none font-bold text-petrol-900 tabular-nums">
      <span aria-hidden="true">{count > 9 ? "9+" : count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
