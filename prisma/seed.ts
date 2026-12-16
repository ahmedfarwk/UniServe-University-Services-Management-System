/**
 * npm run db:seed — adds the demo data to the database in DATABASE_URL.
 * Creates only what is missing; never deletes or overwrites existing data.
 */
import { config } from "dotenv";

import { createPrismaClient } from "@/lib/db";
import { parseEnv } from "@/lib/env-schema";

import { ADMINS, STAFF, STUDENT_RECORDS } from "./seed/data";
import { assertSeedAllowed, runSeed } from "./seed/run";

config({ quiet: true });

async function main() {
  const env = parseEnv(process.env);
  const demoPassword = assertSeedAllowed(process.env);
  const db = createPrismaClient(env.DATABASE_URL);
  try {
    const summary = await runSeed(db, { demoPassword });
    console.log("Seed complete.");
    console.log(
      `  Departments: ${summary.departments}, services: ${summary.services}, student records: ${summary.studentRecords}`,
    );
    console.log(
      `  New accounts: ${summary.usersCreated}, new sample requests: ${summary.sampleRequestsCreated}`,
    );
    console.log("Demo accounts (password: the SEED_DEMO_PASSWORD value in .env):");
    console.log(
      `  Students (student code): ${STUDENT_RECORDS.filter((r) => r.registered)
        .map((r) => r.studentCode)
        .join(", ")}`,
    );
    console.log(`  Staff (username): ${STAFF.map((s) => s.username).join(", ")}`);
    console.log(`  Admin (username): ${ADMINS.map((a) => a.username).join(", ")}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  // Print the message only: errors from the database never include the URL here.
  console.error(
    `Seed failed: ${error instanceof Error ? error.message.trim().split("\n").at(-1) : String(error)}`,
  );
  process.exit(1);
});
