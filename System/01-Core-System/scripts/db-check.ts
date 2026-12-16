import { config } from "dotenv";

import { checkDatabase } from "../src/lib/db";
import { parseEnv } from "../src/lib/env-schema";

config({ quiet: true });

async function main() {
  let databaseUrl: string;
  try {
    databaseUrl = parseEnv(process.env).DATABASE_URL;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const result = await checkDatabase(databaseUrl);
  if (result.ok) {
    console.log(`Database OK: PostgreSQL ${result.majorVersion}`);
  } else {
    console.error(`Database check failed: ${result.message}`);
    process.exit(1);
  }
}

void main();
