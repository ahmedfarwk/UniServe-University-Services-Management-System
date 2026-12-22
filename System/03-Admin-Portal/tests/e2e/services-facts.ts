/**
 * Prints, as JSON, what the test database holds for one project's B9 services: every service
 * of its two desks with its category, department, state and requests, and the service audit
 * events about them. Read straight from the tables, never through the app's own code.
 * Run through tsx: `npx tsx tests/e2e/services-facts.ts <project>`.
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
  const v = accountsFor(project).services;
  const db = createPrismaClient(url);
  try {
    const services = await db.service.findMany({
      where: { category: { department: { name: { in: [v.desk, v.listing.desk] } } } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        isActive: true,
        requiresLocation: true,
        category: { select: { name: true, department: { select: { name: true } } } },
        requests: {
          orderBy: { id: "asc" },
          select: { requestNumber: true, title: true, status: true },
        },
      },
    });
    const events = await db.auditEvent.findMany({
      where: {
        targetId: { in: services.map((s) => String(s.id)) },
        action: { startsWith: "SERVICE_" },
      },
      orderBy: { id: "asc" },
      select: { action: true, targetId: true, detail: true },
    });
    const byId = new Map(services.map((s) => [String(s.id), s.name]));
    console.log(
      JSON.stringify({
        services: Object.fromEntries(
          services.map((s) => [
            s.name,
            {
              id: s.id,
              description: s.description,
              isActive: s.isActive,
              requiresLocation: s.requiresLocation,
              category: s.category.name,
              department: s.category.department.name,
              requests: s.requests,
            },
          ]),
        ),
        audit: events.map((e) => ({
          action: e.action,
          service: byId.get(e.targetId ?? "") ?? null,
          detail: e.detail,
        })),
      }),
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
