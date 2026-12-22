import { type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, KeyRound } from "lucide-react";

import { FocusOnArrival } from "@/components/app/focus-on-arrival";
import { ForgetParams } from "@/components/app/forget-params";
import { Panel } from "@/components/app/panel";
import { Code } from "@/components/app/request-number";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  getAccount,
  type AccountDetails,
  type AccountEventAction,
} from "@/features/users/accounts";
import { AccountActions } from "@/features/users/components/account-actions";
import { AccountBadges, ROLE_LABEL } from "@/features/users/components/account-badges";
import type { Actor } from "@/lib/authz/request-rules";
import { requireCapability } from "@/lib/authz/require";
import { formatDate, formatTime } from "@/lib/format";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "Account" };

type Done = "created" | "reset" | "activated" | "deactivated" | "role" | "unlocked";
const DONE: Done[] = ["created", "reset", "activated", "deactivated", "role", "unlocked"];

const EVENT_LABEL: Record<AccountEventAction, string> = {
  ACCOUNT_CREATED: "Account created",
  PASSWORD_RESET: "Password reset by an admin",
  PASSWORD_CHANGED: "Password changed",
  USER_ACTIVATED: "Account activated",
  USER_DEACTIVATED: "Account deactivated",
  ROLE_CHANGED: "Role changed",
  LOCKOUT_CLEARED: "Sign-in lockout cleared",
};

/**
 * One account (US-15, design §6.7): who it is, its state, and what an admin may do to it.
 * Anyone but an active admin, and any unknown account, gets not found.
 */
export default async function AccountPage({
  params,
  searchParams,
}: PageProps<"/admin/users/[userId]">) {
  const { userId } = await params;
  const query = await searchParams;
  const user = await requireCapability("manageServicesAndUsers", {
    returnTo: `/admin/users/${encodeURIComponent(userId)}`,
  });
  const done =
    typeof query.done === "string" && DONE.includes(query.done as Done)
      ? (query.done as Done)
      : null;
  return (
    <RoleShell user={user} current="/admin/users">
      <Link
        href="/admin/users"
        className="inline-flex min-h-11 items-center gap-1 rounded-control text-small font-semibold text-petrol-700 hover:underline focus-visible:ring-[3px] focus-visible:ring-petrol-700 focus-visible:outline-none"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Users
      </Link>
      <Account viewer={user} userId={userId} done={done} />
    </RoleShell>
  );
}

async function Account({
  viewer,
  userId,
  done,
}: {
  viewer: Actor;
  userId: string;
  done: Done | null;
}) {
  const account = await getAccount(db, viewer, userId);
  if (!account) notFound();
  const departments = await db.department.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const notice = done ? doneNotice(done, account) : null;
  const anyAction = Object.values(account.actions).some(Boolean);

  return (
    <div className="mt-3 flex flex-col gap-6">
      {done ? <ForgetParams names={["done"]} /> : null}
      {notice ? (
        <FocusOnArrival>
          <Notice tone="success" title={notice.title}>
            {notice.detail}
          </Notice>
        </FocusOnArrival>
      ) : null}

      <header className="flex flex-col gap-3">
        <h1 className="text-title font-bold break-words text-ink lg:text-title-lg">
          {account.fullName}
        </h1>
        <AccountBadges
          isActive={account.isActive}
          mustChangePassword={account.mustChangePassword}
          lockedUntil={account.lockedUntil}
        />
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel aria-labelledby="details-title">
            <Panel.Header title={<span id="details-title">Details</span>} />
            <Panel.Body>
              <dl className="grid gap-x-6 gap-y-4 text-small tabular-nums sm:grid-cols-2">
                <Detail term="Role">{ROLE_LABEL[account.role]}</Detail>
                {account.role === "STUDENT" ? (
                  <Detail term="Student code">
                    <Code>{account.studentCode ?? ""}</Code>
                  </Detail>
                ) : (
                  <Detail term="Username">
                    <span translate="no">{account.username}</span>
                  </Detail>
                )}
                {account.role === "STAFF" ? (
                  <>
                    <Detail term="Department">{account.departmentName ?? "None"}</Detail>
                    <Detail term="Employee ID">
                      <span translate="no">{account.employeeId}</span>
                    </Detail>
                    <Detail term="Open requests assigned">
                      {account.openRequests === 0 ? "None" : String(account.openRequests)}
                    </Detail>
                  </>
                ) : null}
                <Detail term="Created">{formatDate(account.createdAt.toISOString())}</Detail>
                <Detail term="Last signed in">
                  {account.lastSignIn
                    ? `${formatDate(account.lastSignIn.toISOString())}, ${formatTime(account.lastSignIn.toISOString())}`
                    : "Never"}
                </Detail>
              </dl>
            </Panel.Body>
          </Panel>

          <Panel aria-labelledby="history-title">
            <Panel.Header
              title={<span id="history-title">Account history</span>}
              description="The last 10 changes to this account."
            />
            {account.history.length === 0 ? (
              <Panel.Body>
                <p className="text-small text-ink-muted">
                  No changes recorded yet. Accounts made before the system kept this history show
                  none.
                </p>
              </Panel.Body>
            ) : (
              <ol className="flex flex-col" aria-label="Account history">
                {account.history.map((event, i) => (
                  <li
                    key={`${event.at.toISOString()}-${i}`}
                    className="flex flex-col gap-0.5 border-b border-line px-5 py-3 text-small last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                  >
                    <span className="font-semibold text-ink">
                      {EVENT_LABEL[event.action]}
                      {event.actorName && event.action !== "PASSWORD_CHANGED" ? (
                        <span className="font-normal text-ink-muted">{` by ${event.actorName}`}</span>
                      ) : null}
                    </span>
                    <time
                      dateTime={event.at.toISOString()}
                      className="whitespace-nowrap text-ink-muted tabular-nums"
                    >
                      {`${formatDate(event.at.toISOString())}, ${formatTime(event.at.toISOString())}`}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <Panel aria-labelledby="actions-title" className="h-fit max-lg:order-first">
          <Panel.Header title={<span id="actions-title">Manage this account</span>} />
          <Panel.Body className="flex flex-col gap-4">
            {account.isSelf ? (
              <>
                <p className="text-small text-ink">
                  This is your own account. Another admin can reset, deactivate or change it; you
                  can change your own password.
                </p>
                <Button asChild variant="secondary" className="w-full sm:w-auto">
                  <Link href="/change-password">
                    <KeyRound aria-hidden="true" />
                    Change your password
                  </Link>
                </Button>
              </>
            ) : anyAction ? (
              <>
                <AccountActions
                  account={{
                    id: account.id,
                    fullName: account.fullName,
                    role: account.role,
                    departmentName: account.departmentName,
                    openRequests: account.openRequests,
                    locked: account.lockedUntil !== null,
                  }}
                  allowed={account.actions}
                  departments={departments}
                />

                {account.role === "STUDENT" ? (
                  <p className="text-small text-ink-muted">
                    Students keep the student role: their code is their sign-in.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-small text-ink-muted">Nothing can be changed here.</p>
            )}
          </Panel.Body>
        </Panel>
      </div>
    </div>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-caption font-semibold text-ink-muted">{term}</dt>
      <dd className="break-words text-ink">{children}</dd>
    </div>
  );
}

/**
 * The message after a change, shown only while the account still looks that way: a reload
 * after someone else undid it says nothing rather than something untrue.
 */
function doneNotice(done: Done, a: AccountDetails): { title: string; detail: string } | null {
  switch (done) {
    case "created":
      return a.mustChangePassword
        ? {
            title: "Account created",
            detail: `Give ${a.fullName} their username and temporary password in person. They choose their own password when they first sign in.`,
          }
        : null;
    case "reset":
      return a.mustChangePassword
        ? {
            title: "Password reset",
            detail: `${a.fullName} was signed out everywhere. Give them the temporary password in person; they choose a new one when they sign in.`,
          }
        : null;
    case "activated":
      return a.isActive
        ? { title: "Account activated", detail: `${a.fullName} can sign in again.` }
        : null;
    case "deactivated":
      return a.isActive
        ? null
        : {
            title: "Account deactivated",
            detail: `${a.fullName} was signed out and can’t sign in until the account is activated again.`,
          };
    case "role":
      return a.role === "STUDENT"
        ? null
        : {
            title: `Role changed to ${ROLE_LABEL[a.role].toLowerCase()}`,
            detail: `${a.fullName} was signed out, and sees the new pages when they sign in again.`,
          };
    case "unlocked":
      return a.lockedUntil === null
        ? {
            title: "Sign-in lockout cleared",
            detail: `${a.fullName} can try signing in again now.`,
          }
        : null;
  }
}
