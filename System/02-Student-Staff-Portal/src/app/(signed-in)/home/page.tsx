import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";

import { ConfirmationToast } from "@/components/app/confirmation-toast";
import { PageHeader } from "@/components/app/page-header";
import { PasswordChangedToast } from "@/components/app/password-changed-toast";
import { RoleShell } from "@/components/app/role-shell";
import { Button } from "@/components/ui/button";
import { AccountPanel } from "@/features/dashboard/components/account-panel";
import { NotificationsPanel } from "@/features/dashboard/components/notifications-panel";
import { RecentRequests } from "@/features/dashboard/components/recent-requests";
import { RequestSummary } from "@/features/dashboard/components/request-summary";
import { greetingFor, getStudentDashboard } from "@/features/dashboard/student-dashboard";
import { CategoryShortcuts } from "@/features/services/components/category-shortcuts";
import { getCatalogue } from "@/features/services/catalogue";
import { requireCapability } from "@/lib/authz/require";
import type { AuthUser } from "@/lib/auth/sessions";
import { db } from "@/lib/prisma";

export const metadata: Metadata = { title: "Home" };

export default async function StudentHome({ searchParams }: PageProps<"/home">) {
  const [user, params] = await Promise.all([
    requireCapability("viewOwnRequests", { returnTo: "/home" }),
    searchParams,
  ]);
  const firstName = user.fullName.split(/\s+/)[0] ?? user.fullName;

  return (
    <RoleShell user={user} current="/home">
      <PageHeader
        title={`${greetingFor(new Date())}, ${firstName}`}
        description="Your requests, their latest updates and the services you can ask for."
      >
        <Button asChild>
          <Link href="/services">
            <LayoutGrid aria-hidden="true" />
            Browse services
          </Link>
        </Button>
      </PageHeader>
      <HomeContent user={user} />
      {params.welcome === "1" ? (
        <ConfirmationToast title={`Welcome to UniServe, ${firstName}.`} param="welcome">
          Your account is ready. You&rsquo;re signed in.
        </ConfirmationToast>
      ) : null}
      {params.passwordChanged === "1" ? <PasswordChangedToast /> : null}
    </RoleShell>
  );
}

/** Everything here is read for the signed-in student's own id, taken from the session. */
async function HomeContent({ user }: { user: AuthUser }) {
  const [dashboard, catalogue] = await Promise.all([
    getStudentDashboard(db, user.id),
    getCatalogue(db),
  ]);
  return (
    <>
      {/* Phones read top to bottom: figures, then unread notifications, then the detail.
          On wide screens the notifications column sits beside the rest. */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_auto_auto_1fr]">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <RequestSummary counts={dashboard.counts} total={dashboard.total} open={dashboard.open} />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-2 lg:row-span-4 lg:row-start-1">
          <NotificationsPanel
            notifications={dashboard.notifications}
            unreadCount={dashboard.unreadCount}
            asOf={dashboard.asOf}
          />
          <AccountPanel {...dashboard.student} />
        </div>
        {dashboard.recent.length > 0 ? (
          <div className="min-w-0 lg:col-start-1">
            <RecentRequests requests={dashboard.recent} />
          </div>
        ) : null}
        <div className="min-w-0 lg:col-start-1">
          <CategoryShortcuts categories={catalogue} />
        </div>
      </div>
    </>
  );
}
