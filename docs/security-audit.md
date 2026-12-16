# UniServe v1.0: security audit (Final Security Hardening)

Date: 2026-12-15. Branch `feat/phase-1-foundation`, on top of B9 (`6e8de61`). Everything stays local; nothing was pushed.

## 1. Scope and methodology

**Scope.** The whole codebase as of B9, plus this phase's changes:

- `src/` (pages, Server Actions, `lib/auth`, `lib/authz`, features);
- `prisma/` (schema, every migration, seed);
- `scripts/` (database setup, backup, restore, env guard);
- the test support code, and the configuration (`next.config.ts`, `.env.example`, Playwright, Vitest).

**Areas covered:**

- authentication and the password policy;
- hashing and hash upgrades;
- sessions and revocation;
- cookies;
- RBAC, and horizontal and vertical authorization (student ownership, staff department isolation, admin self-protection and the last-admin rule);
- Server Actions called directly;
- input validation and output encoding, SQL injection, XSS and CSRF;
- exposure of sensitive data;
- rate limiting and lockout;
- races, transactions, database constraints and triggers;
- the integrity and completeness of the audit log;
- error handling;
- dependencies;
- environment and secrets;
- database privileges;
- offline operation;
- dev-only routes in a production build.

**Method.**

1. **Read the documents first:**
   - the requirements and user stories (`System Information/`);
   - the v1 design spec;
   - every migration;
   - `docs/requirements-coverage.md`;
   - the limitations recorded in `docs/design/design-system.md` §10 to §18.
2. **Whole-codebase audit.** An independent, read-only audit of the whole codebase was run by a separate agent. Each finding was then checked against the code by hand before it was accepted.
3. **Test-first fixes.** Every confirmed defect was fixed test-first:
   - a regression test was written;
   - it was seen to fail;
   - then the fix was made and the test seen to pass.

   For database fixes, "fail" means the tests were run with the new migration held back.
4. **Independent review of the changes.** A second independent, read-only review covered this phase's changes (§4.3).
5. **Production build check.** A production build was started without the preview flag, against the test database. Every `/preview` path was requested from it.
6. **Final verification:**
   - the full unit and integration suite;
   - the full B1–B9 browser regression twice in a row on freshly seeded data;
   - build, Prettier, ESLint, typecheck;
   - `npm audit`;
   - the `.env` guard;
   - a secret scan.

All automated security testing ran against the dedicated test database `uniserve_test` and local servers only. The main `uniserve` database was not touched. This phase's migration is **not applied** to it (§8).

## 2. Findings and severity

Severity is for the intended deployment: a university's own network, a few hundred users.

| # | Finding | Severity | Status |
|---|---|---|---|
| F1 | A production build served the design previews' content inside its 404 response: Next renders a page alongside its layout, so the layout's `notFound()` alone didn't stop the page from streaming its (sample) content | Medium | **Fixed** |
| F2 | TRUNCATE skips the row triggers, so one statement could empty the kept tables (requests, timeline, comments, audit log, users, services), directly or through `CASCADE` | Medium | **Fixed** |
| F3 | A closed university record stopped a student's sessions from working but didn't end them, so reopening the record within 7 days brought old cookies back (SFR-20 says they "shall end") | Low | **Fixed** |
| F4 | The password-hash CHECK accepted anything starting with `scrypt$`, e.g. `scrypt$<plain text>`, and had no test (the "B2 hash guard" limitation) | Low | **Fixed** |
| F5 | `needsRehash` treated a *stronger* stored hash as outdated and would replace it with a weaker one at the next sign-in | Low | **Fixed** |
| F6 | Anyone, signed in or not, could add audit rows without limit: one `SIGN_IN_BLOCKED` per refused attempt, one `REGISTER_INVALID` per invalid form, before any throttle and without hashing. Audit rows can never be deleted, so a script could fill the disk | Medium (Low on a single PC) | **Fixed** |
| F7 | A staff username equal to a student code (both may be all digits) shared one lockout: guesses at one locked the other, and Clear lockout cleared both | Low | **Fixed** |
| F8 | "See its requests" (B9) matched by name within the category, so it could list another service's request whose title contained the name | Low | **Fixed** |
| F9 | The service audit log recorded which fields changed but not the old name or category, and cut details to 64 characters | Low | **Fixed** |
| F15 | Found by the independent review of this phase's changes. A sign-in, registration or password change that checked the student's record just before it closed could still add a session: the closing trigger can't see a session that isn't committed yet, so reopening the record would bring that session back | Low | **Fixed** |
| F10 | Without a reverse proxy, every client shares the throttle key `local`. Five wrong passwords lock an account for everyone for 15 minutes, and ten failed registrations block registration for everyone. An attacker can repeat this indefinitely | Medium on a network, none on one PC | Accepted by the owner for this local project; a reverse proxy is required before any network deployment (§7) |
| F11 | The app's database role owns its tables, so a compromised app could drop or disable the protective triggers, including the TRUNCATE guard (`SET LOCAL uniserve.allow_truncate`) | Medium | Accepted by the owner for this local project; separate owner and runtime roles are a production requirement (§7) |
| F12 | Request numbers come from one global sequence capped at 999,999 **in total**, not per year as earlier documents said. At the cap, every new request fails with the generic error page | Low | **Handled**: the owner kept the limit; at the limit a request is refused with a clear message and nothing is written (§7) |
| F13 | A password typed into the identifier field is stored in plain text in the audit log and in `LoginAttempt` (cut to 64 characters), and audit rows can't be deleted | Low | **Fixed** (§7) |
| F14 | No Content-Security-Policy and no HSTS (the other security headers are set) | Low | Open: deployment-dependent (§6) |

Verified as sound, with no change needed:

- **Passwords:**
  - scrypt N=2^17, r=8, p=1, with a 32-byte salt;
  - constant-time comparison;
  - bounded parameters and capped concurrency;
  - a dummy hash for unknown accounts, so timing doesn't reveal which accounts exist;
  - upgrades under a row lock that replace only the hash that was checked;
  - the common-password list;
  - the same policy for temporary passwords.
- **Sessions:**
  - 32 random bytes, stored only as SHA-256;
  - a fixed 7-day lifetime;
  - revoked on reset, deactivation, role change and logout;
  - a new token at every sign-in, so session fixation isn't possible.
- **Cookies:** HttpOnly, SameSite=Lax, Path=/, and `__Host-` with Secure on https.
- **RBAC:**
  - every page and action checks the actor's capability, re-reading the actor under a lock inside the transaction;
  - students are limited to their own requests, and staff to their department;
  - other users' items answer not-found;
  - admins can't act on themselves;
  - the last active admin is protected in the app and by a deferred trigger.
- **Server Actions:** ids are validated, the actor comes from the session, and test hooks can't be reached. There are no route handlers and no middleware.
- **Injection and redirects:**
  - no `dangerouslySetInnerHTML`;
  - no unsafe raw SQL (tagged templates only);
  - LIKE wildcards are escaped;
  - `next` redirect paths are restricted to the site and the role.
- **CSRF:** Next's same-origin check on Server Actions plus SameSite=Lax. The one GET side effect is gated on `Sec-Fetch-Site`.
- **Exposure:**
  - no `passwordHash` leaves the auth code;
  - client components get a reduced user;
  - no `console` output;
  - the error boundary never shows the error, only its digest.
- **Enumeration:** sign-in and registration failures read the same for every account.
- **Concurrency:**
  - advisory locks;
  - a consistent lock order;
  - compare-and-set updates;
  - idempotent repeat windows;
  - deferred triggers that tie every request change to its timeline row.
- **Secrets:**
  - the environment is validated with zod;
  - `.env*` is ignored by Git;
  - the pre-commit check blocks env files;
  - no hard-coded secrets;
  - dependencies are pinned exactly.
- **Offline:** local fonts only, no `fetch` to other hosts, and telemetry disabled.

## 3. Affected components

| Finding | Components |
|---|---|
| F1 | `src/app/preview/_gate.ts` (new), `src/app/preview/layout.tsx`, every `src/app/preview/**/page.tsx`, `src/lib/design-preview.ts` (new) |
| F2, F3, F4 | `prisma/migrations/20261215160000_security_hardening/migration.sql` (new), `tests/support/test-db.ts` |
| F5 | `src/lib/auth/password.ts` |
| F6 | `src/lib/auth/audit.ts` (`recordAuditCapped`), `src/lib/auth/password-gate.ts`, `src/lib/auth/register.ts` |
| F7 | `src/lib/auth/input.ts` (`attemptKey`, `attemptKeyOf`), `src/lib/auth/sign-in.ts`, `src/lib/auth/change-password.ts`, `src/features/users/accounts.ts`, `src/features/users/manage-accounts.ts` |
| F8 | `src/features/admin/requests-params.ts`, `src/features/admin/all-requests.ts`, `src/features/admin/components/request-filters.tsx`, `src/app/(signed-in)/admin/requests/page.tsx`, `src/app/(signed-in)/admin/services/[serviceId]/page.tsx` |
| F9 | `src/lib/auth/audit.ts`, `src/features/services/manage-services.ts` |
| F15 | the migration (trigger `Session_needs_open_record`), `src/lib/auth/sessions.ts` (`studentRecordOpen`), `src/lib/auth/sign-in.ts`, `src/lib/auth/register.ts`, `src/lib/auth/change-password.ts` |

## 4. Remediation and verification evidence

### 4.1 Fixes

**F1. Design previews in a production build.** Every preview page now calls `guardDesignPreview()` before it renders anything, and so does the layout. The previews are served only in development, or when `UNISERVE_DESIGN_PREVIEW` is exactly `1` (the screenshot runs).

- Red: a production server without the flag answered 404, but the body contained the preview's components (`TrendChart`). The new unit test, which requires every preview page to call the gate first, failed.
- Green: all six preview paths answer 404, and none of their content appears in the body. Three unit tests in `tests/unit/design-preview.test.ts` pass.

**F2. TRUNCATE.**

- A `BEFORE TRUNCATE` statement trigger on the six kept tables refuses TRUNCATE.
- The one deliberate exception is the test database reset. It sets `SET LOCAL uniserve.allow_truncate = 'on'` inside its own transaction, so the permission ends with that transaction.
- Tests: `tests/integration/security-guards.test.ts`, eight cases. Each table is refused and left as it was, the `CASCADE` route is refused, and the exception is confined to its transaction. All eight fail without the migration.

**F3. A closed student record.**

- Trigger `StudentRecord_end_sessions` deletes the student's sessions the moment their record closes.
- Test: "a record closed and reopened doesn't bring back the sessions it ended" (`integration/auth`). It also checks that other students' sessions stay. Red without the migration.

**F4. Password-hash format.**

- The CHECK now requires the whole format: `scrypt$N$r$p$salt$key`, with numeric parameters and base64 salt and key.
- The test covers five malformed values on insert, plus one on update. Red without the migration.

**F5. Hash downgrades.** `needsRehash` asks for an upgrade only when the stored cost is lower than today's, or when the format, block size or parallelism differ. Test: "a hash with a higher cost than today's is kept, never weakened" (`unit/password`), red before the fix.

**F6. Audit flooding.** `recordAuditCapped` records a repeatable event only while fewer than a limit exist for that client in the window:

- `SIGN_IN_BLOCKED` and `PASSWORD_CHANGE_BLOCKED`: once per identifier and client per 15 minutes, which is once per block;
- `REGISTER_BLOCKED`: once per client per 15 minutes;
- `REGISTER_INVALID`: 20 per client per 15 minutes.

Successful and failed sign-ins and registrations are still recorded each time: they are already throttled. Tests in `integration/auth`, both red before the fix:

- 30 attempts while blocked produce one row;
- 50 invalid forms produce 20 rows, and another client is still recorded.

**F7. Lockout keys.**

- These now all use the same kind-prefixed key, `student:<code>` or `staff:<username>`:
  - sign-in attempts;
  - the lockout;
  - the advisory lock;
  - the admin lockout display;
  - Clear lockout.
- The key is cut to the 64-character column limit; real usernames (32) and student codes (20) always fit whole.
- Test: "a staff username equal to a student code is a different identifier" (`integration/auth`), red before the fix.

**F8. Exact service filter.**

- All requests accepts `?service=<id>`. It is a hidden filter kept by the filter form, like the existing `?closed=30d`, with a line naming the service and a link to show every service.
- The service page links with it.
- The page is admin-only, as before, and the id is parsed as a positive integer.
- Tests (red before the fix):
  - `unit/admin-requests-params` (parsing, defaults, odd values, round trip);
  - `integration/admin` ("one service exactly, by its id", including another service's request whose title contains the name, and an unknown id);
  - the B9 browser test follows the link.

**F9. Service audit details.** `SERVICE_CREATED` and `SERVICE_UPDATED` keep details up to 400 characters (they are public labels, never secrets). An update records the old name and old category, e.g. `name (was “Room keys”), description, category (was “IT services”), location`. Other events stay cut at 64 characters. Tests: `integration/services` (three, red before the fix) and the B9 browser test.

**F15. A record closing during a sign-in.**

- A `BEFORE INSERT` trigger on Session locks the student's record, whatever its state, and refuses the session if the record is closed.
- Sign-in and registration read the record under the same lock inside their transaction, so they answer plainly (a refused sign-in, a rejected registration) instead of failing.
- A password change locks the record before it touches any session row. That is the order the closing update uses (record, then sessions), so the two can't deadlock.
- Tests:
  - "a record closed while the password is checked gets no session" (`integration/auth`), red before the fix;
  - "the database refuses a session for a student whose record is closed" (`integration/security-guards`), red without the migration;
  - the matching password-change case (`integration/change-password`). It passed before the fix too, because closing the record already deleted that browser's session. It is kept as a regression test, and the trigger covers the concurrent timing a test can't reproduce.

**Also from the review:**

- Three assertions still counted attempts under the old, unprefixed identifier, so they passed whatever the code did. They now use the prefixed key.
- The migration gives old sign-in attempts their kind, so a lockout in progress isn't reset when it is applied. The test runs the migration's own SQL block, and it fails when that block is broken.
- The password-hash regex uses `[$]`, which doesn't depend on the server's `standard_conforming_strings` setting.
- The preview gate fails closed: an unset or unexpected `NODE_ENV` needs the flag too. Unit test, red before the fix.

### 4.2 Final verification (after the last code change)

| Check | Result |
|---|---|
| Unit and integration (`npm test`, test database) | 564 of 564 (50 files) |
| Full B1–B9 browser regression, run 1 (fresh seed) | 340 of 340 |
| Full B1–B9 browser regression, run 2 (fresh seed) | 340 of 340 |
| Production build | Succeeds |
| Prettier, ESLint, typecheck | All clean |
| `npm audit`, `npm audit --omit=dev` | 0 vulnerabilities in both |
| `.env` guard, secret scan of changed and new files | Nothing found (45 changed and new files; the only matches were `process.env` lines, form messages and test literals) |
| `/preview/**` on a production build without the flag | 404, no preview content in the body (six paths) |

A first pair of runs found one test race, which predates this phase (B7). On one run, the overview test that checks figures against the database read them right after the load event, while the streamed figures were still hidden behind the skeleton. Each retry reloaded the page and restarted the same race. The page and its data were correct: the trace's final snapshot shows the expected figures.

The test now waits for all four figures before reading them, as the other overview test already did.

The next pair found the opposite race in a B9 test. It clicked "Services" by a partial name, which matched only the navigation link while the overview was loading. Once the overview's department table had streamed in, it also matched that table's "… services" links, so the click refused. It, and a "Users" click with the same weakness, now target the main navigation's link, as the student tests already did.

A third pair found one more case. In the overview's other test, after sign-in, the streamed figures arrived more than 5 seconds late, and the trace shows the sign-in response still streaming. The page was correct once they arrived.

The dashboard query itself takes about 5 ms warm (219 ms cold) on the seeded test data, it takes no locks, and the test passed 15 of 15 times on its own. So the delay is the load of a full run: three browser sizes at once, each sign-in hashing its password at full cost. That wait is now 15 seconds.

Response time under load is not measured (SNFR-03, whose target is still to be agreed). This observation belongs with that measurement.

Both regression runs above were then repeated from the start, after this last change.

### 4.3 Independent review of the changes

A second independent, read-only review covered every change in this phase. Its two confirmed defects were fixed test-first: F15, and the three hollow assertions (§4.1). It also verified as sound:

- the TRUNCATE guard;
- the hash format against every hash the application, the seed and the fixtures produce;
- every use of the new lockout key;
- the downgrade check;
- the admin service filter (validated, admin-only, nothing visible to other roles);
- the service audit details;
- the preview gate on all six pages.

Its notes that weren't changed, and why:

- **Mixed key forms in the log.** `SIGN_IN_BLOCKED` details now show the prefixed key (`student:…`), while `SIGN_IN_FAILED` shows the identifier as typed. Both name the same account, so this is cosmetic.
- **The `REGISTER_INVALID` cap can be exceeded slightly.** It is counted without a lock, so simultaneous invalid forms can go past 20 by the number running at once. It is still bounded.
- **The shared client key also shares the caps.** Without a proxy every client shares one key, so one client can use up the registration audit caps for everyone. This is the same shared-key weakness as F10, with the same deployment requirement (§6).
- **Unknown accounts.** `SIGN_IN_FAILED` for unknown identifiers is still recorded each time. Its rate is limited by the password hashing queue (2 running, 20 waiting).
- **The TRUNCATE guard is not a privilege boundary.** Any role can set its bypass setting. The guard protects against mistakes; the privilege boundary is the role split (F11).
- **Very long names.** A service name made only of emoji could make an update's detail longer than 400 characters, which is then cut.
- **An unknown `?service=` id** shows "No requests match" without naming a service. Nothing leaks.

## 5. Remaining risks

Each risk below is accepted for the local, single-computer deployment, and needs action before a networked one (see §6 and §7):

- F10 (lockout DoS without a proxy);
- F11 (the database role owns its tables);
- F12 (the request number cap);
- F13 (passwords typed into the identifier field are kept);
- F14 (no CSP or HSTS).

Further hardening, optional:

- an AuditEvent row for authorization refusals, request creation and comments. These are recorded today in the append-only timeline and Comment tables, and the 404 answers are not logged;
- a scheduled clean-up of expired sessions and old `LoginAttempt` rows. Both are small, and expired sessions are deleted when they are next used;
- the demo seed refuses production and `https` but not a plain-http network deployment.

## 6. Accepted design limitations and deployment-dependent requirements

### Accepted design decisions (unchanged; approved in earlier batches)

- **Notification counts:** the navigation count caps at 9+ and Home's at 99+, for space.
- **Sessions:** a fixed 7-day session with a persistent cookie and no idle timeout (design §3.1).
- **Temporary passwords:** they don't expire until first use.
- **Departments and categories** are set up with the university (seed data), not edited in the app.
- **Renamed services:** a request shows its service's current name after a rename. The old name is now kept in the audit log (F9).
- **Registration** checks only that the student code exists in the university's records, is active and is unregistered. It is **not** identity verification: anyone who knows a student's unregistered code can register as them. A real deployment needs a second factor, such as a one-time code the university hands out, or sign-in through the university's identity provider. This is not claimed as production-grade identity verification.
- **Not security limitations, unchanged from earlier batches:**
  - a student's comment doesn't change "Last updated";
  - the previous assignee isn't told about a reassignment (spec §6.6);
  - switching queue tabs resets the status filter;
  - the queue skeleton hides the tabs;
  - no "locked" status filter;
  - generic tab titles on the account and service pages;
  - the GET filter forms put empty fields in the address;
  - browser tests run in Chromium only.
- **Error-state tests:** there is no automated test of the error page. A route that throws on purpose would be a test-only route in the production build, which this phase removes rather than adds. The page was checked by reading it: it shows a fixed message and a retry, and never the error. This is classified as an optional improvement.

### Deployment-dependent requirements

1. **A reverse proxy for any networked deployment.** It must serve HTTPS (SNFR-02) and set the client address. Set `TRUSTED_PROXY_HOPS` to the number of proxies so the throttle keys on real client addresses (F10). Set `APP_URL` to the `https://` address, so cookies get `Secure` and the `__Host-` prefix.
2. **Headers at the proxy:** HSTS on HTTPS, and a Content-Security-Policy with `frame-ancestors 'none'` (F14). A strict script policy needs nonces in Next, which is an application change, so it is listed in §7.
3. **One clock.** Repeat windows, lockouts and sessions use the app's clock, and request-number years use the database's. On one computer these are the same. If the app and the database run on separate hosts, keep both in sync (NTP) and in the same time zone.
4. **Database roles** (F11): see §7.
5. **Never run the demo seed** on a networked deployment.

## 7. The owner's decisions (2026-12-15)

UniServe is an academic university project, for local demonstration and discussion, not a production deployment. On that basis:

1. **Database roles (F11): kept as they are for this local project.**
   - **Production requirement:** a migration role that owns the tables, and a runtime role with DML only:
     - INSERT and SELECT only on AuditEvent;
     - no TRUNCATE, ALTER or ownership.
   - This needs a PostgreSQL superuser to set up, and a second connection string for migrations.
2. **Throttling (F10): kept as it is.**
   - **Network deployment requirement:** a reverse proxy that serves HTTPS and sets the client address, with `TRUSTED_PROXY_HOPS` set to the number of proxies (§6).
   - No custom server is added.
3. **Request numbers (F12): the limit stays at 999,999 requests in total.**
   - At the limit, a new request is refused with a clear message: UniServe has used every request number it can give, the student's text is kept on the page, and they should contact the IT office. Nothing is written.
   - Test: "after request number 999999, a request is refused with a clear reason, and nothing is written" (`integration/requests`). It was red before the fix (the generic error page).
4. **Identifiers in the audit log (F13): fixed.** A typed identifier is never stored unless it names a real account, or a real university record for registration. Then the stored text is that account's own username or student code.
   - **What the audit log records otherwise:**
     - a failed sign-in records "unknown account";
     - a failed or invalid registration records "unknown code";
     - both still record the action, the time and the client, and blocked attempts are still recorded.
   - **Attempts for an identifier that names nothing:** the lockout still counts them, so it never reveals whether an account exists. They are kept under `unknown:` plus a keyed hash (HMAC-SHA256). Its random key exists only in the server's memory and is never stored. A restart picks a new key, which at most ends a lockout on a made-up identifier.
   - **Rows stored before this change:** the migration replaces old attempt identifiers that name no account or record with fixed placeholders, which the app never generates, so they lock nothing.
   - **Old audit rows:** AuditEvent rows written before the migration can't be changed (the log is append-only by design). Any such text in an existing local database stays there. Nothing new is written that way.
   - **Tests** (`integration/auth`, `integration/security-guards`), red before the fix:
     - a password typed as a staff or student identifier, or as a registration code, appears nowhere in stored text;
     - made-up identifiers are still locked out after five failures;
     - real accounts are still named;
     - the migration's data step.
5. **Registration: kept as it is, for demonstration.** It checks only that the student code exists in the university's records, is active and is unregistered. It is **not** identity verification: anyone who knows an unregistered code can register as that student. A real deployment needs a second factor, such as a one-time code from the university, or the university's own sign-in.

Still open, as further hardening: a snapshot of the service name on each request.

## 8. Migration requirements

This phase adds one migration: `20261215160000_security_hardening`. It adds:

- the TRUNCATE guard;
- the two closed-record session triggers;
- the stricter password-hash CHECK;
- a one-time update that gives existing sign-in attempts their kind, and replaces any that name no account or record (F13).

**Main database:** applied on 2026-12-15 with the owner's approval.

1. **Before:** the target was confirmed as `uniserve` on localhost. B6 to B9's migrations were already applied, so this was the only one pending. Every stored hash already had the full format.
2. **Backup:** `backups/uniserve-20261215-183958.dump`. It was verified by restoring it into the test database: all 12 table counts and the request-number sequence matched.
3. **Apply:** `npm run db:migrate` applied it without error.
4. **After:**
   - Prisma reports the schema up to date, and the database check passes;
   - the 8 new triggers and the stricter hash CHECK are present;
   - every table's row count is unchanged;
   - 16 sign-in attempts now carry their kind of account, and 2 that named no account were replaced with placeholders.
5. **Old audit rows:** any `SIGN_IN_FAILED` rows written before this, for identifiers that named no account, still hold the typed text. The audit log is append-only, so they were left as they are.

Notes on this migration:

- Every stored password hash must already have the full format, which the application always writes. If any existing row didn't, the new CHECK would make the migration fail without changing anything (PostgreSQL checks existing rows when a constraint is added). That would be safe to retry once fixed.
- Old `LoginAttempt` rows are given their kind by the migration itself, so lockouts in progress keep counting. Rows whose identifier names no account or record are replaced with placeholders, which lock nothing (F13).

## 9. Final assessment

All confirmed defects that could be fixed without a new business or architectural decision are fixed, with regression tests: F1 to F9, F13 and F15. F12 now ends with a clear message. F10 and F11 are accepted for this local academic project, with their production requirements recorded in §7.

For a **local, single-computer deployment**, the project as built, which is what the requirements describe:

- no known exploitable vulnerability remains;
- the authorization, session, password and data-integrity controls were verified by code review and by automated tests.

A **networked deployment** additionally needs:

- the deployment requirements in §6 (a proxy with HTTPS, trusted client addresses, headers, one clock);
- the production requirements recorded with the owner's decisions in §7, above all the database role split (F11) and a real identity check at registration.
