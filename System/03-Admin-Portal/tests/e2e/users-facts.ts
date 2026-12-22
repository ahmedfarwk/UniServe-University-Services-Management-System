/**
 * Prints, as JSON, what the test database holds for one project's B8 accounts: each account's
 * role, state, department and open sessions, who has the leaver's request, and the account
 * audit events about them. Read straight from the tables, never through the app's own code.
 * Run through tsx: `npx tsx tests/e2e/users-facts.ts <project>`.
 */
import { config } from "dotenv";

import { createPrismaClient } from "@/lib/db";

import { testDatabaseUrl } from "../support/test-database-url";
import { accountsFor } from "./accounts";

async function main() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  const project = process.argv[2];
  if (!url || !project) throw new Error("Needs DATABASE_URL_TEST and a project name.");
  const u = accountsFor(project).users;
  const usernames = [u.reset, u.leaver, u.back, u.locked, u.promote, u.created].map(
    (a) => a.username,
  );
  const db = createPrismaClient(url);
  try {
    const users = await db.user.findMany({
      where: { username: { in: usernames } },
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        employeeId: true,
        department: { select: { name: true } },
        _count: { select: { sessions: true } },
      },
    });
    const request = await db.serviceRequest.findFirstOrThrow({
      where: { title: u.leaverRequest },
      select: {
        status: true,
        assignedStaff: { select: { username: true } },
        history: {
          orderBy: { id: "asc" },
          select: { kind: true, assignedTo: { select: { username: true } } },
        },
      },
    });
    const events = await db.auditEvent.findMany({
      where: {
        targetId: { in: users.map((x) => x.id) },
        action: {
          in: [
            "ACCOUNT_CREATED",
            "PASSWORD_RESET",
            "USER_ACTIVATED",
            "USER_DEACTIVATED",
            "ROLE_CHANGED",
            "LOCKOUT_CLEARED",
          ],
        },
      },
      orderBy: { id: "asc" },
      select: { action: true, targetId: true, detail: true },
    });
    const nameOf = new Map(users.map((x) => [x.id, x.username]));
    const facts = {
      accounts: Object.fromEntries(
        users.map((x) => [
          x.username,
          {
            role: x.role,
            isActive: x.isActive,
            mustChangePassword: x.mustChangePassword,
            employeeId: x.employeeId,
            department: x.department?.name ?? null,
            sessions: x._count.sessions,
          },
        ]),
      ),
      leaverRequest: {
        status: request.status,
        assignee: request.assignedStaff?.username ?? null,
        history: request.history.map((h) => ({ kind: h.kind, to: h.assignedTo?.username ?? null })),
      },
      audit: events.map((e) => ({
        action: e.action,
        target: nameOf.get(e.targetId ?? "") ?? null,
        detail: e.detail,
      })),
    };
    console.log(JSON.stringify(facts));
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
