import "server-only";

import { parseEnv } from "./env-schema";

/** Validated environment for server code. Fails at startup if anything is invalid. */
export const env = parseEnv(process.env);
