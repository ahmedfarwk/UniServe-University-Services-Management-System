# Phase 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A runnable, empty UniServe Next.js app on Windows. It is connected to local PostgreSQL, with lint, type checking, unit and integration tests, end-to-end tests and pre-commit hooks all working, and a test proving that no external network request is ever made.

**Architecture:** A single Next.js 16 App Router app at the repo root, with the `src/` layout and `@/*` path alias. Prisma 7 connects through `@prisma/adapter-pg`. Environment variables are validated once in `src/lib/env.ts`. There are no feature code, models or auth yet; those arrive in Phases 2 and 3.

**Tech Stack:**
- **App:** Next.js 16.5.1, React 19.3, TypeScript 6.0.3, Tailwind CSS 4.3, shadcn 4.24, Zod 4.6.
- **Database:** Prisma 7.10.1, `@prisma/adapter-pg` 7.10.1, `pg` 8.23.
- **Tests and tooling:** Vitest 5.1, Playwright 1.66, `@axe-core/playwright` 4.14, ESLint 10 with `eslint-config-next` 16.5.1, Prettier 3.10, husky 9.1, lint-staged 17.7, `tsx` 4.23, `dotenv` 18.
- **UI assets:** `geist` 1.10 (font), `lucide-react` (icons).

**Spec:** `docs/superpowers/specs/2026-12-13-uniserve-v1-design.md` (sections 2, 4.1, 9, 10, 13 and 14 apply to this phase).

## Global Constraints

- **Branch and remote:** work on local branch `feat/phase-1-foundation`, cut from `docs/phase-0-design`. No remote operations of any kind: no push, no remote branches, PRs, issues or releases, and no change to the remote configuration (design §14).
- **Preserve existing files:** don't modify `System Information/`, `Diagrams/`, `CLAUDE.md`, `docs/agents/` or `GLOSSARY.md`.
- **Exact versions:** pin every dependency in `package.json` with no `^` or `~`.
- **Runtime:** Node.js ≥ 24 (`"engines": { "node": ">=24" }`). The machine has v26.15.0.
- **Offline:**
  - no `next/font/google`, no `<link>` to any remote host, and no remote image URLs;
  - `NEXT_TELEMETRY_DISABLED=1` and `CHECKPOINT_DISABLE=1` in `.env.example`.
- **Secrets:**
  - `.env` and every `.env.*` file except `.env.example` are git-ignored;
  - `.env.example` contains placeholders only;
  - never print secret values in logs or test output.
- **Code style:** strict TypeScript (`"strict": true`, `"noUncheckedIndexedAccess": true`), with Prettier defaults plus `printWidth: 100`.
- **Interface language:** English.

## Review Focus

1. **A missing or malformed `.env` value:** the app must fail at startup with a message that names the variable but not its value. → Task 3 tests.
2. **A dependency that quietly fetches from the internet at run time** (a font, analytics, an image): the Playwright guard must fail the test. → Task 5 test `makes no external network requests`.
3. **PostgreSQL not running, or a wrong password:** `npm run db:check` must say so clearly instead of hanging or dumping a stack trace. → Task 4 test.
4. **Running the setup script twice:** `scripts/setup-db.ps1` must be idempotent and must never write the password to disk or into git. → Task 4, manual verification step.
5. **A secret committed by accident:** the pre-commit hook must refuse to commit `.env`. → Task 6 verification.

## Prerequisite (project owner)

PostgreSQL for Windows is installed (EnterpriseDB installer, current major version), its service is running, and its `bin` folder is on `PATH` (`psql --version` works). Its superuser password is set by you and never shared with the agent.

---

### Task 1: Scaffold the Next.js app

**Files:**
- Create: `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `.gitignore`, `.prettierrc.json`, `.prettierignore`
- Keep unchanged: the root `README.md` (create-next-app's README is discarded)

**Interfaces:**
- Produces npm scripts: `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `format` (`prettier --write .`) and `format:check`.

- [ ] **Step 1:** Generate into a scratch folder, because `create-next-app` refuses a non-empty directory. Run `npx create-next-app@16.5.1 .scaffold --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --skip-install`.
- [ ] **Step 2:** Move every generated file except `README.md` into the repo root, then delete `.scaffold`.
- [ ] **Step 3:** Pin the exact versions from the Tech Stack in `package.json`, add `"engines": { "node": ">=24" }` and the scripts above, then run `npm install`.
- [ ] **Step 4:** In `tsconfig.json`, set `"strict": true` and `"noUncheckedIndexedAccess": true`.
- [ ] **Step 5:** Set up `next.config.ts`:
  - `output: "standalone"`;
  - `poweredByHeader: false`;
  - `headers()` returning `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- [ ] **Step 6:** In `.gitignore`, keep the Next.js defaults and add:
  - `.env*` with `!.env.example`;
  - `backups/`, `playwright-report/`, `test-results/`, `coverage/`, `.scaffold/`.
- [ ] **Step 7:** Run `npm run typecheck`, `npm run lint` and `npm run build`. Expected: all three exit 0.
- [ ] **Step 8: Commit.** Run `git add -A` and `git status` (confirm that no `.env` or `node_modules` appears), then `git commit -m "chore: scaffold Next.js app"`.

### Task 2: Base UI shell (Tailwind, shadcn/ui, local font, accessible layout)

**Files:**
- Create: `components.json`, `src/lib/utils.ts` (`cn()`), `src/components/ui/button.tsx`, `src/components/skip-link.tsx`
- Modify: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`

**Interfaces:**
- Produces:
  - `cn(...inputs: ClassValue[]): string` in `src/lib/utils.ts`;
  - `<SkipLink />`, which renders `<a href="#main">Skip to content</a>`;
  - the root layout renders `<html lang="en">`, `<SkipLink />` and `<main id="main">`.

- [ ] **Step 1:** Run `npx shadcn@4.24.1 init` (base color: neutral, CSS variables: yes), then `npx shadcn@4.24.1 add button`.
- [ ] **Step 2:** Load the font from the `geist` package: `import { GeistSans } from "geist/font/sans"` in `layout.tsx`, applied via `className`. This is a local font file, not `next/font/google`.
- [ ] **Step 3:** Set `metadata` to the title template `"%s · UniServe"` with default `"UniServe"`, and the description "University Services Management System".
- [ ] **Step 4:** Replace `page.tsx` with a temporary placeholder: an `<h1>UniServe</h1>`, one sentence, and a `Button` labelled "Get started" that links to `/login`. Phase 3 replaces it.
- [ ] **Step 5:** In `globals.css`, keep shadcn's tokens and add:
  - a visible `:focus-visible` outline (2 px, offset 2 px);
  - the `.skip-link` style (visually hidden until it has focus);
  - `@media (prefers-reduced-motion: reduce)` disabling transitions and animations.
- [ ] **Step 6:** Run `npm run build`. Expected: exit 0. Then run `npm run dev` and open `http://localhost:3000`: the page renders in Geist, and Tab shows "Skip to content" first.
- [ ] **Step 7: Commit:** `git commit -am "feat: base UI shell with local font and skip link"` (add new files first).

### Task 3: Environment validation

**Files:**
- Create: `src/lib/env.ts`, `.env.example`, `vitest.config.ts`, `tests/unit/env.test.ts`

**Interfaces:**
- Produces:
  - `parseEnv(raw: Record<string, string | undefined>): Env`, which throws an `EnvError` whose message lists each invalid variable by name, never by value;
  - `env: Env` (parsed from `process.env` on first import, server-only);
  - type `Env = { DATABASE_URL: string; DATABASE_URL_TEST?: string; APP_URL: string; SEED_DEMO_PASSWORD?: string }`.
- Produces npm scripts: `test` (`vitest run`) and `test:watch`.

- [ ] **Step 1:** Install `vitest@5.1.2`, `vite-tsconfig-paths` and `zod@4.6.7`. In `vitest.config.ts`: `environment: "node"`, include `tests/unit/**/*.test.ts` and `tests/integration/**/*.test.ts`, with `@/` paths resolved.
- [ ] **Step 2: Write the failing tests** in `tests/unit/env.test.ts`:

```ts
const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/uniserve",
  APP_URL: "http://localhost:3000",
};
test("accepts a complete environment", () => {
  expect(parseEnv(valid).APP_URL).toBe("http://localhost:3000");
});
test("rejects a missing DATABASE_URL by name", () => {
  expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
});
test("rejects a non-postgres DATABASE_URL", () => {
  expect(() => parseEnv({ ...valid, DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL/);
});
test("rejects an APP_URL that is not an http(s) URL", () => {
  expect(() => parseEnv({ ...valid, APP_URL: "localhost" })).toThrow(/APP_URL/);
});
test("rejects a SEED_DEMO_PASSWORD shorter than 12 characters", () => {
  expect(() => parseEnv({ ...valid, SEED_DEMO_PASSWORD: "short" })).toThrow(/SEED_DEMO_PASSWORD/);
});
test("never includes secret values in the error message", () => {
  expect.assertions(2);
  try { parseEnv({ ...valid, DATABASE_URL: "mysql://admin:leakme@x/db", SEED_DEMO_PASSWORD: "leak2" }); } catch (e) {
    expect(String(e)).not.toContain("leakme");
    expect(String(e)).not.toContain("leak2");
  }
});
test("treats an empty SEED_DEMO_PASSWORD as unset", () => {
  expect(parseEnv({ ...valid, SEED_DEMO_PASSWORD: "" }).SEED_DEMO_PASSWORD).toBeUndefined();
});
```

- [ ] **Step 3:** Run `npm test -- tests/unit/env.test.ts`. Expected: FAIL (`parseEnv` is not defined).
- [ ] **Step 4:** Implement `parseEnv` with a Zod schema and `env` in `src/lib/env.ts`. Start the file with `import "server-only"` (install `server-only@0.0.1`). Keep `parseEnv` in a separate exported function, so tests never touch `process.env`.
- [ ] **Step 5:** Run `npm test`. Expected: 7 passed.
- [ ] **Step 6:** Write `.env.example` exactly as in design §10, with placeholders only.
- [ ] **Step 7: Commit:** `git commit -m "feat: validated environment configuration"`.

### Task 4: PostgreSQL setup script and Prisma connection

**Files:**
- Create:
  - `scripts/setup-db.ps1`
  - `prisma/schema.prisma` (datasource and generator only; no models until Phase 2)
  - `prisma.config.ts`
  - `src/lib/db.ts`
  - `scripts/db-check.ts`
  - `tests/integration/db.test.ts`

**Interfaces:**
- Produces:
  - `db: PrismaClient`, a single instance in `src/lib/db.ts` that is reused across hot reloads via `globalThis`;
  - `createPrismaClient(url: string): PrismaClient`;
  - npm scripts `db:check` (`tsx scripts/db-check.ts`), `db:generate` (`prisma generate`) and `db:studio`.

- [ ] **Step 1:** Write `scripts/setup-db.ps1`. It:
  - prompts with `Read-Host -AsSecureString` for the `postgres` superuser password, and for a new password for `uniserve_app`;
  - creates role `uniserve_app` (LOGIN, no superuser, no CREATEDB) if it is missing, and databases `uniserve` and `uniserve_test`, owned by `uniserve_app`, if they are missing;
  - passes passwords to `psql` only through the `PGPASSWORD` environment variable for that one process, never on the command line;
  - prints the `DATABASE_URL` lines to paste into `.env`, with the password shown as `<your password>`.
- [ ] **Step 2: Manual verification:** you run the script twice. The second run reports "already exists" for all three objects and exits 0.
- [ ] **Step 3:** Install `prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg@8.23.1`, `@types/pg`, `tsx` and `dotenv`.
  - In `prisma.config.ts`: `import "dotenv/config"`, the schema path, and the migrations path `prisma/migrations`.
  - In `schema.prisma`: generator `prisma-client` with output `../src/generated/prisma`, and datasource `postgresql`. Add `src/generated/` to `.gitignore`.
- [ ] **Step 4: Write the failing test** in `tests/integration/db.test.ts`:

```ts
test("connects to the test database", async () => {
  const client = createPrismaClient(process.env.DATABASE_URL_TEST!);
  const rows = await client.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
  expect(rows[0]?.ok).toBe(1);
  await client.$disconnect();
});
test("fails fast with a clear error for a wrong password", async () => {
  const bad = process.env.DATABASE_URL_TEST!.replace(/:[^:@/]+@/, ":wrong-password@");
  const client = createPrismaClient(bad);
  await expect(client.$queryRaw`SELECT 1`).rejects.toThrow(/authentication failed/i);
  await client.$disconnect();
}, 10_000);
```

- [ ] **Step 5:** Run `npm test -- tests/integration/db.test.ts`. Expected: FAIL (`createPrismaClient` is not defined).
- [ ] **Step 6:** Implement `createPrismaClient` (`new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })`) and the `db` singleton in `src/lib/db.ts`. Run `npm run db:generate`.
- [ ] **Step 7:** Implement `scripts/db-check.ts`:
  - it runs `SELECT version()` with `env.DATABASE_URL` and prints `Database OK: PostgreSQL <major>`;
  - on failure it prints one line, `Database check failed: <message without the URL>`, and exits 1.
- [ ] **Step 8:** Run `npm test` (expected: all pass), then `npm run db:check` (expected: "Database OK"). Stop the PostgreSQL service, re-run `db:check` and confirm the one-line failure, then restart the service.
- [ ] **Step 9: Commit:** `git commit -m "feat: PostgreSQL setup script and Prisma connection"`.

### Task 5: End-to-end testing with the offline and accessibility guards

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/fixtures.ts`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Produces:
  - a Playwright fixture `test`, extended in `tests/e2e/fixtures.ts`, that fails any test whose page requests a host other than `localhost` or `127.0.0.1`;
  - `expectNoA11yViolations(page: Page): Promise<void>`, which fails on axe violations with impact `serious` or `critical`;
  - npm script `test:e2e` (`playwright test`).

- [ ] **Step 1:** Install `@playwright/test@1.66.0` and `@axe-core/playwright@4.14.1`, then run `npx playwright install chromium` (a one-time download; after this, everything runs offline).
- [ ] **Step 2:** Set up `playwright.config.ts`:
  - projects `desktop` (1280×800), `tablet` (768×1024) and `mobile` (390×844, `isMobile: true`), all on Chromium;
  - `webServer`: `npm run build && npm start` on port 3000, with `reuseExistingServer: !process.env.CI`;
  - `use.baseURL` set to `http://localhost:3000`.
- [ ] **Step 3: Write the tests** in `tests/e2e/smoke.spec.ts`:

```ts
test("home page renders with a heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "UniServe" })).toBeVisible();
});
test("makes no external network requests", async ({ page, externalRequests }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(externalRequests).toEqual([]);
});
test("skip link is the first focusable element", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});
test("home page has no serious accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expectNoA11yViolations(page);
});
```

- [ ] **Step 4:** Run `npm run test:e2e`. Expected: FAIL until the fixture exists. Then implement `fixtures.ts`: `page.on("request")` collects the URLs of non-local hosts into `externalRequests`, and `expectNoA11yViolations` wraps `AxeBuilder`.
- [ ] **Step 5:** Run `npm run test:e2e`. Expected: 12 passed (4 tests × 3 projects).
- [ ] **Step 6: Guard check:** temporarily add `<img src="https://example.com/x.png" alt="">` to `page.tsx` and run the test. Expected: `makes no external network requests` FAILS. Then revert the change.
- [ ] **Step 7: Commit:** `git commit -m "test: Playwright smoke tests with offline and accessibility guards"`.

### Task 6: Pre-commit hooks and the Windows setup guide

**Files:**
- Create: `.husky/pre-commit`, `.lintstagedrc.json`, `scripts/check-no-env.mjs`
- Modify: `package.json` (`prepare: husky`), root `README.md` (add a "Run it on Windows" section below the existing links)

**Interfaces:**
- Produces:
  - a pre-commit hook that runs `node scripts/check-no-env.mjs`, then `lint-staged`, then `npm run typecheck`;
  - `scripts/check-no-env.mjs`, which exits 1 with the message "Refusing to commit <file>: environment files must not be committed" if any staged path matches `.env` or `.env.*`, except `.env.example`.

- [ ] **Step 1:** Follow the `setup-pre-commit` skill to install husky 9.1.7 and lint-staged 17.7.0. `.lintstagedrc.json` runs `eslint --fix` on `*.{ts,tsx}` and `prettier --write` on `*.{ts,tsx,js,mjs,json,css,md}`.
  - **Important:** exclude `System Information/**`, `Diagrams/**`, `docs/**`, `GLOSSARY.md` and `CLAUDE.md` in `.prettierignore`, so Prettier never rewrites the preserved documents.
- [ ] **Step 2:** Implement `scripts/check-no-env.mjs` using `git diff --cached --name-only`.
- [ ] **Step 3: Verification:** run `New-Item .env.local -Value "X=1"; git add -f .env.local; git commit -m "test"`. Expected: the commit is refused with the message above. Then run `git restore --staged .env.local; Remove-Item .env.local`.
- [ ] **Step 4:** Add the "Run it on Windows" section to `README.md`. It covers the prerequisites (Node.js 24 or later, PostgreSQL), `scripts/setup-db.ps1`, `copy .env.example .env` (filled in by the user), `npm ci`, `npm run db:check`, `npm run dev`, and the test commands. Every command goes in its own `powershell` block.
- [ ] **Step 5: Phase gate:** run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` and `npm run build`. Expected: all exit 0.
- [ ] **Step 6: Secret scan:** run `git log -p feat/phase-1-foundation --not docs/phase-0-design | Select-String -Pattern 'postgresql://[^<"]*:[^<@"]+@'`, plus a check that `.env` was never committed. Expected: only placeholders and test fixtures with obviously fake credentials.
- [ ] **Step 7: Commit:** `git commit -m "chore: pre-commit hooks and Windows setup guide"`.
- [ ] **Step 8:** Report to the project owner: the gate output, screenshots of the placeholder page at three viewport sizes, the files created, the skills used and known issues. Then stop for approval. Never push.

---

## As built: deviations from this plan

Recorded after implementation; the independent architecture review caught most of these in advance.

- **Scaffold folder:** `create-next-app` rejects names starting with a dot, so it scaffolded into `uniserve-scaffold/`. Only an explicit file list was moved into the root.
- **Scaffold flags:** `--no-agents-md` stops a generated `AGENTS.md` (this repo uses `CLAUDE.md`), `--disable-git` prevents a nested repository, and `--no-react-compiler` and `--no-agent-feedback` are set. Turbopack is the default bundler; Tailwind runs through `@tailwindcss/turbopack`, with no PostCSS file.
- **Cache Components:** the template turned on `cacheComponents` and `partialPrefetching`. Both are off, because every signed-in page reads the session cookie and would otherwise need extra Suspense boundaries.
- **Type checking:** `typecheck` runs `next typegen && tsc --noEmit`, because `LayoutProps` and other route types are generated.
- **shadcn:** `init -t next -b radix -p nova` (Radix primitives, Nova preset: Lucide icons and Geist). It uses shadcn's own `cn` package instead of `clsx` plus `tailwind-merge`. The template's `next/font/google` import was replaced by the local `geist` package.
- **Exact versions:** `.npmrc` sets `save-exact=true`.
- **Security fix:** `npm audit` reported a high-severity ReDoS in `effect`, which `prisma`'s CLI config loader depends on. It is overridden to `effect@3.22.6`; the audit now reports 0 vulnerabilities.
- **Environment:** `parseEnv` lives in `src/lib/env-schema.ts` (importable by tests and scripts). `src/lib/env.ts` adds `server-only` and exports `env`. `APP_URL` replaces the Better Auth variables, and `DATABASE_URL_SHADOW` was added.
- **Database code:**
  - `src/lib/db.ts` exports `createPrismaClient` and `checkDatabase`;
  - `src/lib/prisma.ts` holds the `server-only` singleton `db`;
  - `prisma.config.ts` reads `DATABASE_URL` and `DATABASE_URL_SHADOW`;
  - Prisma 7.10 does generate a client with no models;
  - `postinstall` runs `prisma generate`.
- **Setup script:** `setup-db.ps1` also creates `uniserve_shadow`. It sends SQL through standard input and converts the SecureString with `PtrToStringBSTR`, which works on PowerShell 5.1.
- **Vitest:** `vitest.config.ts` aliases `@` and `server-only`, and loads `.env` quietly through `tests/support/load-env.ts`. Files run one at a time.
- **Playwright:** runs a fresh build on port 3100 (`reuseExistingServer: false`, 180 s timeout). The external-request guard is automatic in every test, and a security-headers test was added.
- **Pre-commit hook:** runs `test:unit`, not the full `test`, so teammates without a local database can still commit. The full suite is part of every gate.
- **`.gitattributes`:** keeps source files LF, so Prettier checks pass on Windows checkouts.
