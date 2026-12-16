# UniServe v1.0 – System Design

**Date:** 2026-12-13 (revision 3)
**Status:** Approved, including the built-in session module (§3.1) and the four security decisions in §18 (approved 2026-12-13).
**Sources of truth:** `System Information/UniServe_Requirements.md` (v1.2), `System Information/UserStories.md` (v1.2), `Diagrams/*.puml` (v1.2), `GLOSSARY.md`. Where this document and those disagree, those win and this document is wrong.

**Revision 2 changes:**
- **No email anywhere.** Students sign in with their student code; staff members and admins with a username.
- **Better Auth replaced** by a small built-in session module (§3.1).
- **Departments** may handle several service categories.
- **Git** stays strictly local (§14).
- **Development** proceeds in page batches, each with its own approval gate (roadmap).

---

## 1. Intent

Students at the university currently visit different departments in person to ask for services and report problems. UniServe gives them one web application to submit a **Request**, follow its **Request Status**, and talk to the department handling it. Departments get a shared queue, and **Admins** get oversight and reports.

This is a university project. It must look and work like a production-quality university portal, while staying small enough for a three-person team to understand, divide among themselves, and defend line by line.

### Goals

- Every user story US‑01 to US‑20 works end to end, for all three **Roles**.
- Access control is enforced on the server for every read and every change (US‑17).
- The interface is polished, consistent, English-only, responsive on desktop, tablet and mobile, and meets WCAG 2.2 AA (UNFR‑01 to 07).
- The whole system runs on one Windows computer, offline after installation (SNFR‑08).
- Moving to cloud hosting later needs configuration changes only, not code changes.
- At the end, the code divides cleanly into modules that teammates can own (§17).

### Non-goals (v1.0)

- Email of any kind (SFR‑17), file attachments, payments, appointment scheduling, and integration with official university systems.
- Arabic or right-to-left layouts, and dark mode.
- Editing **Departments** or **Service Categories** in the app. They are seed data.
- Self-service password recovery. Only an **Admin** resets passwords (SFR‑14).
- A public REST API.

### Anti-goals: it fails, even if it works, when...

- A **Student** can see or change anything that isn't theirs, or a **Staff Member** can reach another **Department**'s **Requests**.
- A status change, its **Status History** row and its **Notification** can get out of step.
- Sign-in or registration responses reveal whether a **Student Code** or **Username** exists.
- The app loads anything from the internet at run time.
- It looks like a generic template, or the code is too layered for the team to explain.

## 2. Constraints

| Constraint | Value |
|---|---|
| OS | Windows 11, local only |
| Runtime | Node.js 26 (installed: v26.15.0); `engines` allows ≥ 24 |
| Database | PostgreSQL, installed locally (current major version) |
| Framework | Next.js 16.5 (App Router), React 19, TypeScript 6.0 (strict) |
| ORM | Prisma 7.10 with the `@prisma/adapter-pg` driver adapter |
| Auth | UniServe's own session module (§3.1), using only Node.js built-in `crypto` |
| Styling | Tailwind CSS 4, shadcn/ui components (source copied into the repo) |
| Validation | Zod 4 |
| Tests | Vitest 5, Playwright 1.66, `@axe-core/playwright` |
| Network | None at run time: no CDN, no remote fonts, no external APIs, telemetry off |
| Secrets | Only in `.env`, which is git-ignored. `.env.example` is committed with placeholders. |
| Git | Local branches and commits only; no remote operations of any kind (§14) |
| Repo | Keep `System Information/`, `Diagrams/`, `CLAUDE.md` and `docs/agents/` unchanged except for approved updates |

**Why these versions:** they are the current stable releases as of 2026‑12‑13. Prisma's `latest` tag on npm is a Prisma 8 release candidate, so Prisma stays on 7.10.1. `eslint-config-next` 16.5 requires TypeScript below 6.1, so TypeScript stays on 6.0.3.

## 3. Approaches considered

### 3.1 Authentication: **UniServe's own session module** (approved)

**Finding:** in Better Auth 1.7.30, the core `user` table declares `email` as `required: true, unique: true` (`@better-auth/core/dist/db/get-tables.mjs`). Its username plugin still creates accounts through the `/sign-up/email` endpoint. So Better Auth can't run without an email for every user. The only workaround is to store fake emails, which you ruled out. Better Auth is therefore dropped.

| Option | Trade-off |
|---|---|
| **Own session module (recommended)** | About 250 lines in `src/lib/auth/`, using only Node's built-in `crypto`, with no auth dependency. It follows the well-documented session-token pattern from the Lucia project's guide. Sign-in is by **Student Code** or **Username**, exactly as required. Sessions live in PostgreSQL, so logout, password reset and deactivation take effect instantly. Every line is readable by the team. **Cost:** the team owns security-sensitive code, so it gets dedicated tests and a security review in batch B1 and in step 8. |
| Auth.js (Credentials provider) | Doesn't need email, but Credentials sign-in only works with token (JWT) sessions. Ending sessions instantly on reset or deactivation then needs a database check on every request anyway, which means building database sessions by hand. Auth.js v5 is still a beta line, and its maintainers now point new projects to Better Auth. **This option has the costs of a library without its benefits.** |
| Better Auth with placeholder emails | Rejected: you ruled out fake emails. |

**How the session module works:**

- **Passwords:**
  - hashed with the asynchronous `crypto.scrypt` (never `scryptSync`) using OWASP's recommended settings: N = 2¹⁷, r = 8, p = 1, 32-byte random salt, 64-byte key;
  - `maxmem` is set to 256 MiB, because these settings need 128 MiB and Node's default limit is 32 MiB;
  - at most 2 hashes run at once (a small in-process semaphore); extra sign-in attempts wait briefly, then fail with "The service is busy. Try again.";
  - stored as `scrypt$N$r$p$salt$hash`, and verification reads the settings from the stored string. Tests may use a lower N through the `PASSWORD_HASH_COST` variable, which production code ignores;
  - compared with `crypto.timingSafeEqual`.
- **Sessions:**
  - a 32-byte random token (`crypto.randomBytes`) goes into the session cookie; the database stores only its SHA‑256 hash, so a leaked database can't be used to sign in;
  - the cookie is `HttpOnly`, `SameSite=Lax` and `Path=/`. When `APP_URL` starts with `https://`, it is also `Secure` and named `__Host-uniserve_session`; otherwise it is named `uniserve_session`;
  - sessions last a fixed 7 days with no sliding renewal. Server Components can't set cookies, and a fixed lifetime also stops a stolen cookie from living forever;
  - each request runs one indexed lookup: session → user. Role, department and `isActive` are always read fresh from the database, never cached in the cookie. A session for an inactive user counts as signed out;
  - a cookie with the wrong length or characters is rejected before it is hashed;
  - signing in or registering first deletes the session behind any cookie already present, which prevents session fixation.
- **Ending sessions:** logout deletes that session. Password reset, deactivation and role changes delete all of the user's sessions.
- **Client key:** with `TRUSTED_PROXY_HOPS=0` (the default, for local use), forwarding headers are ignored and every request has the client key `local`. With N > 0 (behind a known proxy later), the key is the Nth address from the right of `X-Forwarded-For`. Locally, IP-based limits therefore act as one shared limit, which is acceptable on a single computer.
- **Sign-in throttling:**
  - a `LoginAttempt` row is inserted **before** the password is checked, inside a transaction holding `pg_advisory_xact_lock` on the identifier. Parallel guesses therefore can't slip past the count;
  - **hard block:** 5 failures for the same identifier from the same client key within 15 minutes block that pair for 15 minutes. Because the block is tied to the client key, an attacker elsewhere can't lock a student out indefinitely once a proxy is in place;
  - **identifier-wide slowdown:** from 20 failures for one identifier within 15 minutes, every further attempt waits progressively longer (up to 5 seconds) instead of being blocked;
  - blocked attempts skip scrypt entirely. Their message, "Too many attempts. Try again in a few minutes.", already reveals the block, so skipping it leaks nothing new;
  - a successful sign-in clears that identifier's failure count;
  - the identifier is limited to 64 characters before anything is written, so attempts can't bloat the table.
- **Registration throttling:** at most 10 failed registrations per client key within 15 minutes. Every registration attempt is recorded in the audit log. The password is hashed before the database checks on every path, so success and failure take the same time.
- **No user enumeration:**
  - unknown identifiers, inactive users and wrong-role users all follow the same code path, including a scrypt comparison against a dummy hash that is computed once at startup with the same settings;
  - every sign-in failure shows the same text: "Incorrect student code or password." or "Incorrect username or password."
- **CSRF:** all sign-in, registration and logout actions are Next.js Server Actions, which reject cross-origin posts. Behind a proxy later, `serverActions.allowedOrigins` lists the exact origin, never a wildcard. No GET handler changes data.
- **Audit log:** an `AuditEvent` table records sign-in successes and failures, lockouts, registrations, password resets, role changes, deactivations and assignments, with actor, target, client key and time. It never stores password fields. Failed identifiers are truncated to 64 characters, because people sometimes type a password into the username field.

### 3.2 Server interface: **Server Actions + data-access modules** (approved)

| Option | Trade-off |
|---|---|
| **Server Actions + server-only query modules** (chosen) | Least code, and types are shared end to end. Every change still crosses an explicit server boundary where checks run. No public API surface. |
| REST route handlers | A second layer that duplicates validation and auth. Can be added later over the same feature modules. |
| Separate backend | Two apps to run and secure. Overkill. |

### 3.3 Mapping the `User` hierarchy: **one table with a `role` column** (approved)

A single `User` table with a role enum and role-specific nullable columns, kept consistent by `CHECK` constraints. The class diagram's inheritance stays as the conceptual model.

## 4. Architecture

```
Browser ──HTTP──▶ Next.js (Node.js)
                   ├─ proxy.ts             redirects signed-out users (UX only, never a security boundary)
                   ├─ app/                 routes, layouts, pages (Server Components)
                   ├─ features/*/actions   Server Actions: validate → authorize → transaction
                   ├─ features/*/queries   server-only reads, always scoped to the caller
                   ├─ lib/auth             passwords, sessions, throttling, getCurrentUser()
                   ├─ lib/authz            permission rules (pure functions)
                   ├─ lib/domain           status rules, request numbers (pure functions)
                   └─ lib/db, lib/env
                          │
                          ▼
                   PostgreSQL ◀── Prisma 7 (adapter-pg)
```

### 4.1 Folder layout

```
/
├─ System Information/   Diagrams/   docs/   GLOSSARY.md   CLAUDE.md   README.md
├─ prisma/ (schema.prisma, migrations/, seed/)
├─ prisma.config.ts
├─ scripts/ (setup-db.ps1, db-check.ts, backup-db.ps1, restore-db.ps1, check-no-env.mjs)
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login, (auth)/register; (signed-in)/change-password (built in B2)
│  │  ├─ (app)/layout.tsx              signed-in shell (navigation by role)
│  │  ├─ (app)/home, services, services/[serviceId]/new, requests, requests/[requestNumber]
│  │  ├─ (app)/notifications, (app)/queue
│  │  ├─ (app)/admin, admin/requests, admin/services, admin/users
│  │  └─ layout.tsx, page.tsx, not-found.tsx, error.tsx
│  ├─ features/ (auth, requests, comments, notifications, services, users, dashboard)
│  │    each: actions.ts, queries.ts, schemas.ts, components/
│  ├─ components/ui/  (shadcn/ui primitives)    components/ (shared app components)
│  └─ lib/ (auth/, authz/, domain/, db.ts, env.ts, utils.ts)
└─ tests/ (unit/, integration/, e2e/)
```

## 5. Data model

```prisma
enum Role          { STUDENT STAFF ADMIN }
enum RequestStatus { PENDING IN_PROGRESS COMPLETED REJECTED }

model StudentRecord {                 // seeded university records (SFR-13)
  studentCode  String  @id            // normalized: trimmed, upper-case
  fullName     String
  isActive     Boolean @default(true)
  user         User?
}

model User {
  id            String   @id @default(cuid())
  fullName      String
  role          Role
  passwordHash  String
  mustChangePassword Boolean @default(false)    // true after an admin sets or resets it
  isActive      Boolean  @default(true)
  studentCode   String?  @unique -> StudentRecord   // STUDENT only
  username      String?  @unique                    // STAFF and ADMIN only, stored lower-case
  employeeId    String?  @unique                    // STAFF only
  departmentId  Int?             -> Department      // STAFF only
  createdAt / updatedAt
}

model Session {
  id         String   @id          // SHA-256 hex of the cookie token
  userId     String   -> User (onDelete: Cascade)
  expiresAt  DateTime              // createdAt + 7 days, fixed
  createdAt  DateTime @default(now())
  @@index([userId])
}

model LoginAttempt {
  id         Int      @id @default(autoincrement())
  kind       String   // "SIGN_IN" or "REGISTER"
  identifier String   // normalized student code or username, max 64 chars
  clientKey  String   // "local", or the trusted proxy address (§3.1)
  succeeded  Boolean  @default(false)
  createdAt  DateTime @default(now())
  @@index([identifier, clientKey, createdAt]) @@index([clientKey, createdAt])
}

model AuditEvent {
  id         Int      @id @default(autoincrement())
  action     String   // e.g. SIGN_IN_FAILED, PASSWORD_RESET, ROLE_CHANGED, USER_DEACTIVATED, REQUEST_ASSIGNED
  actorId    String?  // null for anonymous attempts
  targetId   String?  // affected user or request
  clientKey  String
  detail     String?  // short, never contains passwords
  createdAt  DateTime @default(now())
  @@index([createdAt]) @@index([actorId])
}

model Department      { id Int @id, name String @unique, categories ServiceCategory[], staff User[] }
model ServiceCategory { id Int @id @default(autoincrement()), name String @unique, departmentId Int -> Department, services Service[] }
model Service {
  id Int @id @default(autoincrement()), name String, description String,
  requiresLocation Boolean @default(false), isActive Boolean @default(true),
  categoryId Int, createdAt / updatedAt
  @@unique([categoryId, name])
}

model ServiceRequest {
  id               Int      @id @default(autoincrement())
  requestNumber    String   @unique        // REQ-2026-000042
  title            String   (3–120 chars)
  description      String   (10–2000 chars)
  location         String?  (≤ 120 chars; required when service.requiresLocation)
  status           RequestStatus @default(PENDING)
  rejectionReason  String?  (5–500 chars; required when REJECTED)
  studentId        String, serviceId Int, assignedStaffId String?
  createdAt / updatedAt
  @@index([studentId]) @@index([assignedStaffId, status]) @@index([serviceId]) @@index([createdAt])
  // every relation to ServiceRequest uses onDelete: Restrict (requests are never deleted)
}

enum HistoryKind { CREATED STATUS_CHANGED ASSIGNED UNASSIGNED }   // added in step 2 (builder's call)

model RequestStatusHistory {      // the Request's timeline: creation, status changes and assignments
  id Int @id @default(autoincrement()), requestId Int, kind HistoryKind,
  oldStatus RequestStatus?, newStatus RequestStatus?,     // set for status changes and creation
  assignedToId String?,                                   // set for assignment changes
  changedById String, note String?, changedAt DateTime @default(now())
  @@index([requestId, changedAt])
}

model Comment      { id Int @id @default(autoincrement()), requestId Int, authorId String, content String (1–1000), createdAt
                     @@index([requestId, createdAt]) }
model Notification { id Int @id @default(autoincrement()), userId String, requestId Int, message String, isRead Boolean @default(false), createdAt
                     @@index([userId, isRead, createdAt]) }
```

**Database-level rules** (raw SQL in a migration):

- **Role consistency:**
  - `role = 'STUDENT'` ⇔ `studentCode IS NOT NULL AND username IS NULL`;
  - `role IN ('STAFF','ADMIN')` ⇔ `username IS NOT NULL AND studentCode IS NULL`;
  - `role = 'STAFF'` ⇔ `departmentId IS NOT NULL`;
  - `employeeId IS NULL` unless `role = 'STAFF'`;
  - `username = lower(username)`.
- **History rows:** each row has exactly the shape of its `kind` (creation: no old status, new status Pending; status change: an allowed transition; assignment: a staff member; unassignment: nothing else set). `kind` was added in step 2 because an unassignment row otherwise looks like an empty, invalid row.
- **Rejection:** `status = 'REJECTED'` ⇔ `rejectionReason IS NOT NULL`.
- **Request numbers:** PostgreSQL sequence `request_number_seq` (maximum 999999, never cycles), used as the column default.
- **Triggers (as built in step 2):**
  - **Requests:** only an active **Student** can submit, only for an active **Service**; a new **Request** starts as Pending; a **Service** that needs a location gets one; the Request Number, **Student** and **Service** never change; status changes follow §6.1 and Pending → In Progress needs an assignee; a final **Request** can't be edited; assignment only to an active **Staff Member** of the **Request**'s **Department**.
  - **Services:** the category is fixed once the **Service** has a **Request**.
  - **Users:** a **Staff Member**'s **Department** can't change; a **Student**'s role and code can't change; a **Staff Member** holding open **Requests** can't be deactivated or promoted until they are unassigned.
  - **Comments** can't be added to final **Requests**; **Admins** can't receive **Notifications**.
  - **Kept forever:** **Requests**, **Status History**, **Comments**, audit events, **Users** and **Services** can't be deleted; **Status History**, **Comments** and audit events can't be edited. These row triggers don't fire on `TRUNCATE`, which the app never issues (the test suite uses it to reset `uniserve_test`).

**Changes from the v1.0 class diagram** (the diagrams are already updated to v1.2):

- **Added:**
  - `username`, `role`, `StudentRecord` and `Session`;
  - `requestNumber`, `location`, `rejectionReason` and `updatedAt`;
  - the user who made each status change;
  - the link from `Notification` to its **Request**, and `Service.requiresLocation`.
- **Unchanged:** `Department`–`ServiceCategory` stays 1 to many (a **Department** may handle several categories).
- **No email field anywhere.**

**Deletion:** **Requests**, **Comments**, **Status History** and audit events are never deleted (DNFR‑04). **Users** and **Services** are deactivated, never deleted. Expired **Sessions**, and **LoginAttempts** older than 30 days, are purged on sign-in.

**Fixed after use:** a **Service**'s **Service Category** can't be changed once it has any **Request**, because that would silently re-route open **Requests** to another **Department**. A **Staff Member**'s **Department** can't be edited in v1.0.

## 6. Domain rules

### 6.1 Request Status changes (SFR‑11, SFR‑12)

```
PENDING ──▶ IN_PROGRESS ──▶ COMPLETED
   │              │
   └──▶ REJECTED ◀┘      (reason required; COMPLETED and REJECTED are final)
```

- **Allowed changes:** `lib/domain/status.ts` exports `canTransition(from, to)` and `ALLOWED_TRANSITIONS`. The UI offers only allowed next statuses, and the server re-checks them.
- **Assignment required to start work:** Pending → In Progress needs an assigned **Staff Member**, because In Progress means someone is working on it. An **Admin** may reject a Pending **Request** without assigning it.
- **Conflict safety (SNFR‑05):** `UPDATE ... WHERE id = ? AND status = <status the user saw>`, and for a **Staff Member** also `AND "assignedStaffId" = <their id>`, so a reassignment in between is caught too. Reassignment uses the same check on the assignee the **Admin** saw. If no row matches, the user sees "This request was updated by someone else. Reload to see the latest version."
- **One transaction per change (SNFR‑04):** the **Request** update, the timeline row and the **Notification** are written together.
- **Creation:** creating a **Request** writes its first timeline row (no old status, new status **Pending**, changed by the **Student**).
- **Final Requests:** **Comments** stay readable on **Completed** and **Rejected** **Requests**, but no new **Comments** can be added.

### 6.2 Request Number (SFR‑02)

`REQ-<current year>-<nextval('request_number_seq') padded to 6 digits>`, generated inside the create transaction. The year comes from PostgreSQL's `now()` in the database server's local time zone, which on the local machine is the university's time zone. The sequence is global, so numbers never repeat.

### 6.3 Routing and Assignment (SFR‑05, SFR‑15)

- A **Request**'s **Department** is always derived: `service → category → department`. It is never stored separately.
- Only an **Admin** assigns, and only to an active **Staff Member** of that **Department**. Reassignment is allowed while the **Request** is **Pending** or **In Progress**.
- Assigning notifies the new **Staff Member** and the **Student**, and writes a timeline row and an audit event.
- **When a Staff Member leaves the role:** deactivating a **Staff Member**, or promoting one to **Admin**, unassigns their open **Requests** in the same transaction. Those **Requests** return to their **Department Queue** as unassigned.

### 6.4 Registration (SFR‑13, US‑01)

1. The student enters **Student Code**, password and password confirmation. The code is trimmed and upper-cased.
2. Zod checks the input:
   - the student code is 4 to 20 letters or digits;
   - the password is 8 to 128 characters, is not one of the 10,000 most common passwords (a list stored in the repository, checked case-insensitively), is not equal to the student code, and matches the confirmation.
   These field-level messages may be specific, because they reveal nothing about other people.
3. In one transaction, the server checks that a **Student Record** with that code exists and is active, and that no **User** has that `studentCode`. Then it creates the **User** with `role = STUDENT`, `fullName` copied from the record, and the scrypt `passwordHash`.
4. **Concurrent attempts:** the unique constraint on `User.studentCode` makes the second of two registrations for the same code fail. It is treated like any other failed check.
5. **Any failed check** shows one message: "We couldn't register this student code. Check the code and try again. If you already have an account, sign in instead. If the problem continues, contact Student Affairs."
6. **On success:** a session is created, and the student lands on Home with a welcome toast.

**Known risk (accepted for the local demo):** someone who knows an unregistered student's code can register as that student. Before any real deployment, add a second factor that only the student holds, such as a one-time registration PIN issued by Student Affairs. That is recorded in the requirements (Section 6); it is not built in v1.0.

### 6.5 Sign-in (SFR‑16, US‑02, US‑19)

- **One page, two tabs:**
  - **"Student"** (fields: Student code, Password; the default tab);
  - **"Staff and admin"** (fields: Username, Password).
  - The tab sets which column is looked up, and the server additionally requires the matching role.
- **Throttling and messages:** as described in §3.1.
- **Student Record check:** a **Student** whose **Student Record** is inactive can't sign in, and their existing sessions stop working (the session lookup joins the record). The failure message is the same as for a wrong password.
- **Temporary Password:** if `mustChangePassword` is true, the only page the user can open is `/change-password` (enforced by `requireUser()`, not only by redirects).
- **On success:** the user is sent to their role's home (`/home`, `/queue` or `/admin`), or back to the page they first asked for, if it is a safe same-site path.

### 6.6 Notifications (SFR‑09)

| Event | Recipients |
|---|---|
| Status changed | The **Student**, and the assigned **Staff Member** when an **Admin** made the change |
| **Comment** by a **Staff Member** or **Admin** | The **Student**, and the assigned **Staff Member** when an **Admin** wrote it |
| **Comment** by the **Student** | The assigned **Staff Member**; nobody if the **Request** is unassigned (it is visible in the **Department Queue**) |
| **Request** assigned | The **Student** and the newly assigned **Staff Member** |

- Nobody is notified of their own action.
- **Admins** receive no **Notifications** in v1.0; they follow activity on the dashboard and the All Requests page.
- The unread count is shown in the header and read on each page load.

### 6.7 Account rules (SFR‑14, US‑15, US‑16)

- **Creating accounts:** an **Admin** creates **Staff Member** accounts (username, full name, employee ID, department) and **Admin** accounts (username, full name), each with a temporary password that the **Admin** hands over in person.
  - Usernames are 3 to 32 characters (lower-case letters, digits, `.`, `_`, `-`) and unique.
- **Role changes:** only between STAFF and ADMIN, and they delete the user's sessions.
  - STAFF → ADMIN clears `departmentId` and `employeeId` and unassigns their open **Requests** (§6.3).
  - ADMIN → STAFF requires the **Admin** to choose a **Department** and enter an employee ID in the same form.
- **Self-protection:** an **Admin** can't deactivate or demote themselves. The last active **Admin** can never be deactivated or demoted. The check runs inside a transaction that locks the active **Admin** rows (`SELECT … FOR UPDATE`), so two **Admins** demoting each other at the same moment can't leave zero.
- **Deactivation:** sets `isActive = false`, deletes all of the user's sessions, and for a **Staff Member** unassigns their open **Requests**.
- **Password reset:** stores a new scrypt hash as a **Temporary Password** (`mustChangePassword = true`) and deletes all of the user's sessions. New staff and admin accounts also start with a **Temporary Password**.
- **Change password** (`/change-password`, any signed-in user): current password, new password twice, the same rules as registration plus "differs from the current one". As built in B2:
  - **Current password:** checked like a sign-in. It counts as a `SIGN_IN` attempt for the user's identifier and client key, so 5 wrong ones in 15 minutes pause both changing and signing in from that client. Hitting that limit also ends the session in use, because it may be a stolen one.
  - **On success:** one transaction, holding the identifier lock and a row lock on the user, replaces only the hash that was checked. It also clears `mustChangePassword`, deletes **every** session of the user, including the one in use, issues this browser a fresh session, and records `PASSWORD_CHANGED`: who, the client key, whether the password was temporary, and how many other sessions ended. It never records a password.
  - **Races:** a concurrent change, reset, deactivation or sign-out makes the change "stale". The session in use then ends and the browser is sent to sign in again.
  - **Sign-ins in flight:** a sign-in that checked the old password while the change ran gets no session, because sign-in re-reads the hash under a row lock before creating one.
- **Clear lockout:** an **Admin** can clear a user's sign-in lockout from the Users page. This deletes that identifier's failed `LoginAttempt` rows and records an audit event.
- **Student Record deactivation:** an inactive **Student Record** blocks sign-in for its **Student** (§6.5). Records change only through the seed in v1.0, so no admin screen is needed.

## 7. Authorization

| Capability | Student | Staff Member | Admin |
|---|---|---|---|
| Register; sign in with **Student Code** | ✓ | – | – |
| Sign in with **Username** | – | ✓ | ✓ |
| Browse active **Services**, submit a **Request** | ✓ | – | – |
| View a **Request** | Own only | Own **Department**'s only | All |
| Comment on a **Request** (not on Completed or Rejected ones) | Own only | Assigned to them, in their **Department**, while active | All |
| Change status | – | Assigned to them, in their **Department**, while active | All |
| Assign **Requests** | – | – | ✓ |
| View the **Department Queue** | – | Own **Department** (all its categories) | (All Requests page) |
| Manage **Services** and **Users**, reset passwords, view the dashboard | – | – | ✓ |
| View own **Notifications** | ✓ | ✓ | – |
| Log out | ✓ | ✓ | ✓ |

**Rules for using it:**

- Every Server Action calls `requireUser()`, then a capability check from `lib/authz`, then Zod validation. It never trusts IDs, roles or statuses sent by the client.
- Every page calls `requireCapability()` (`lib/authz/require.ts`: `requireUser()`, then the `lib/authz` capability check) itself. A role check in a layout protects nothing, because layouts don't re-run on client-side navigation and Server Actions can be posted to directly. (As built in B6: `requireRole()` was removed; every page and Server Action names the capability it needs, and request-level rules — who may view, comment on or move a request — live in `lib/authz/request-rules.ts`, with the matching query scopes in `lib/authz/scope.ts`. The database repeats the actor rules: only the request's student records its creation, only an active Admin records an assignment, only an active Admin or the assigned active Staff member of the request's Department records a status change, and only the request's student, that staff member or an active Admin may comment. As built in B7, deferred constraint triggers also require that every request's creation, status change and assignee change is recorded in its timeline in the same transaction.)
- Every query is filtered by the current user.
- (As built in B8, accounts.) What an admin may do to one account is decided in `lib/authz/account-rules.ts`, used by the account page and checked again in every account action under lock: only an active admin manages accounts; never their own account (their password is changed on Change password); roles change only between Staff Member and Admin; and the last active admin can't be deactivated or given another role. The database repeats the last rule with a deferred trigger behind an advisory lock, so it holds under concurrent changes, and it deletes a user's sessions whenever their account is deactivated or their role changes. Deactivating a staff member, or making them an admin, unassigns their open requests with an UNASSIGNED timeline row in the same transaction. Every account change is recorded in the audit log (`ACCOUNT_CREATED`, `PASSWORD_RESET`, `USER_ACTIVATED`, `USER_DEACTIVATED`, `ROLE_CHANGED`, `LOCKOUT_CLEARED`), without passwords. The timeline triggers now recognise rows written inside a savepoint, closing the B7 limitation.
- Each page batch includes a test that calls every new action as every wrong role and expects a denial.
- A denied action gets a generic "not found" or "not allowed" result, so it never reveals whether someone else's request exists.
- `proxy.ts` only redirects; the real checks happen in the actions and queries.

## 8. Pages and UI/UX

### 8.1 Pages

| Route | Who | Content |
|---|---|---|
| `/login` | Public | Two tabs, "Student" and "Staff and admin" (§6.5) |
| `/register` | Public | Student code, password, confirm password |
| `/change-password` | Any signed-in user | Current password, new password twice; the only page available while a **Temporary Password** is active |
| `/home` | Student | Greeting, the student's **Requests** by status, five most recent **Requests**, unread **Notifications**, account details, service categories (as built in B3) |
| `/services` | Student | Active **Services** grouped by **Service Category**, with search and a category filter kept in the address (`?q=`, `?category=`) (as built in B3) |
| `/services/[serviceId]/new` | Student | Title, description, and location when required. On success, a confirmation with the **Request Number** (as built in B4: the confirmation is shown on `/requests`) |
| `/requests` | Student | Own **Requests**; filter by status; 20 per page (as built in B4: also search by number, title or service, and sort by newest, oldest or recently updated, all kept in the address) |
| `/requests/[requestNumber]` | Student, Staff, Admin (scoped) | Details, timeline, **Comments**, and the actions the viewer is allowed (as built in B5, for **Students**: another student's request answers 404 like an unknown one; opening the page marks that request's **Notifications** read. As built in B6, for **Staff**: any request of their own Department opens, read-only unless it is assigned to them; the assignee gets "Next step" — Start work, Mark completed after a confirmation, or Reject with a reason of 5 to 500 characters — and the comment box. A request of another Department answers 404. As built in B7, for **Admins**: every request opens; while it is open an Assign or Reassign panel lists only the active Staff of its Department, refuses an assignment made on an out-of-date page, and tells the student and the new assignee; admins also change status and comment, and the student and the assignee are told) |
| `/notifications` | Student, Staff | Newest first, unread highlighted, "mark all as read" (as built in B5, for **Students**: 20 per page, "Mark as read" on each, and "mark all as read" covers only up to the newest one shown. As built in B6, **Staff** get theirs here too, with the unread count on their navigation) |
| `/queue` | Staff | Tabs "Assigned to me" and "My department", with filters (as built in B6: open requests by default, waiting longest first; search by number, title, service, student name or code; status, sort and, in My department, "only requests nobody is assigned to yet"; 20 per page; every view has its own address) |
| `/admin` | Admin | Statistics and charts by status, category and department, each with an accessible table (as built in B7: open now and closed in the last 30 days by status, unassigned open requests, accounts by role, a row per department with its typical time to complete, eight weeks of flow, the requests waiting longest for an assignee, and a table per service category; every figure links to the requests behind it) |
| `/admin/requests` | Admin | Search, filters, assignment (as built in B7: every Department's requests; search by number, title, service, student name or code, or assignee; filters by status, Department, Service Category and assignment; three sorts; 20 per page; assignment happens on the request's own page) |
| `/admin/services`, `/admin/services/[id]` | Admin | Every service (deactivated too) with search, filters, sorting and pages; create (`?create=1`), edit, activate and deactivate with a confirmation; history. Built in B9 (US-12): names unique per category ignoring case; the category is fixed once the service has requests; deactivated services leave the catalogue and take no new requests while their open requests are worked to the end; no deletion |
| `/admin/users` | Admin | Create staff or admin accounts, activate/deactivate, change role, reset password (as built in B8: every account with search by name, username, student code or employee ID, filters by role, status and department, three sorts and 20 per page; "Create account" opens a form on the same page. Each account opens on `/admin/users/[id]`, with its details, last sign-in and account history, and each change confirmed in a dialog: reset password, clear a sign-in lockout, make admin or staff member, deactivate or activate. An admin can't change their own account here, and the last active admin can't be deactivated or demoted) |

### 8.2 Design system

The full visual direction is designed in the Design System step (roadmap step 3) and presented for approval before any page is built. It must cover the identity, palette, type scale, spacing, components, navigation, status badges, loading, empty and error states, motion, accessibility and breakpoints.

These rules are already fixed:

- **Assets:** all fonts, icons and images are local. Icons come from `lucide-react`.
- **Status badges:** color plus icon plus text label, with at least 4.5:1 contrast.
- **Forms:**
  - every field has a visible label, and errors appear inline;
  - an `aria-live` error summary;
  - submit buttons can't be double-submitted;
  - successful changes show a toast.
- **Accessibility:** WCAG 2.2 AA, with a skip link, visible focus, keyboard-operable dialogs, at least 44 px for main touch targets, and respect for reduced-motion settings.
- **Responsive breakpoints:** mobile below 768 px, tablet 768 to 1023 px, desktop from 1024 px. Tables become cards on mobile.
- **Tone:** restrained. No heavy gradients, shadows or decorative motion.

## 9. Security

| Risk | Control |
|---|---|
| Password theft from the database | scrypt (N = 2¹⁷, r = 8, p = 1), per-user salt |
| Brute-force sign-in | `LoginAttempt` throttling per identifier and per IP address (§3.1) |
| Session theft | Random 256-bit tokens; only their hashes are stored; `HttpOnly` and `SameSite=Lax` cookies; expiry; deleted on logout, reset and deactivation |
| Account enumeration | One message for every sign-in failure; dummy hash comparison; one generic registration failure message |
| CSRF | Server Actions' origin check; logout is a POST action |
| Viewing other users' records by changing IDs | Every query scoped to the user (§7) |
| Injection | Prisma parameterized queries only; raw SQL only through tagged templates |
| XSS | React escaping; no `dangerouslySetInnerHTML`; user text rendered as plain text |
| Clickjacking and data sniffing | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` from step 1. A nonce-based Content-Security-Policy (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`) and HSTS for https arrive in step 8; nonces force dynamic rendering, which the signed-in pages already need |
| Open redirects after sign-in | The `next` parameter is resolved with `new URL(next, APP_URL)` and accepted only if its origin equals `APP_URL`'s and its path belongs to the user's role; the redirect then uses only its path and query |
| Secret leaks | `.env` git-ignored; a pre-commit hook refuses `.env*` files; `lib/env.ts` validates at startup and never prints values |
| Leaking internals | Generic `error.tsx`; details only in server logs, never including passwords, tokens or session IDs |

## 10. Offline and local operation

- No remote fonts, CDNs or APIs. `NEXT_TELEMETRY_DISABLED=1` and `CHECKPOINT_DISABLE=1` turn off telemetry.
- Prisma 7's TypeScript query compiler downloads nothing at run time.
- Step 9 runs the full end-to-end suite with networking disabled.

### Environment variables (`.env.example`)

```
DATABASE_URL="postgresql://uniserve_app:<password>@localhost:5432/uniserve"
DATABASE_URL_TEST="postgresql://uniserve_app:<password>@localhost:5432/uniserve_test"
DATABASE_URL_SHADOW="postgresql://uniserve_app:<password>@localhost:5432/uniserve_shadow"
APP_URL="http://localhost:3000"
SEED_DEMO_PASSWORD="<choose a demo password, 12+ characters>"
NEXT_TELEMETRY_DISABLED=1
CHECKPOINT_DISABLE=1
```

There is no auth secret to manage: session tokens are random, and only their hashes are stored. The app connects as `uniserve_app`, never as the `postgres` superuser. `TRUSTED_PROXY_HOPS` (default 0) arrives with B1.

**Known residual risk:** `uniserve_app` owns the databases, so it can run migrations as well as read and write data. A separate migration role would limit what a compromised app could do. That is worth adding before any networked deployment, but would be overengineering for a local demo.

## 11. Seed data (demo)

- **Departments and categories:** 4 **Departments** and 4 **Service Categories**, one category per department in the initial setup.
- **Services:** the 15 listed in Requirements §1.2 (4 + 4 + 4 + 3), plus one inactive extra **Service**. The 4 Maintenance services have `requiresLocation = true`.
- **Student Records:** 12, with realistic names and codes like `20231001`:
  - 2 already registered (the demo students);
  - 9 unregistered, for trying registration;
  - 1 inactive, which registration must refuse.
- **Demo accounts:** all use `SEED_DEMO_PASSWORD` from `.env`, so no password is committed.
  - Students: `20231001`, `20231002`.
  - Staff: `affairs.staff`, `it.staff`, `it.staff2`, `maintenance.staff`, `complaints.staff`.
  - Admin: `admin`.
- **Sample Requests:** about 12, covering every status and department, with history, comments and notifications.
- **Re-running:** the seed is idempotent.
- **Safety:** the seed refuses to create demo accounts when `NODE_ENV=production` or `APP_URL` starts with `https://`.

## 12. Testing strategy

| Level | Tool | What it proves |
|---|---|---|
| Unit | Vitest | Status rules, request number format, every `lib/authz` rule, Zod schemas, password hash and verify, token hashing, throttling decisions |
| Integration | Vitest + PostgreSQL (`uniserve_test`) | Each Server Action: the happy path, each forbidden role, atomicity, the concurrent status update, the concurrent registration, session revocation on reset and deactivation |
| End-to-end | Playwright (`next build && next start`) | Each page batch's journeys at 1280×800, 768×1024 and 390×844, plus a guard that fails on any external network request |
| Accessibility | `@axe-core/playwright`, plus manual keyboard and screen-reader passes | No serious or critical violations |
| Visual | Playwright screenshots at three viewport sizes, reviewed against the design system | Each batch's screenshots shown to you before approval |
| Security | `security-review` skill, authorization-denial tests, `npm audit` | No open high or critical findings |

**Test database:** a Vitest `globalSetup` runs `prisma migrate reset --force` against `DATABASE_URL_TEST` once per run, and each integration test file truncates its tables first. Integration test files run one at a time (`fileParallelism: false`).

**Gate for every step:** `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` all pass.

## 13. Windows setup (summary)

1. Install PostgreSQL with the EnterpriseDB installer. You set the superuser password yourself.
2. Run `scripts/setup-db.ps1`. It prompts for passwords and creates `uniserve_app`, `uniserve` and `uniserve_test`.
3. Run `copy .env.example .env`, fill it in yourself, then run `npm ci`.
4. Run `npm run db:migrate`, `npm run db:seed`, then `npm run dev`.
5. Back up with `scripts/backup-db.ps1`, and restore with `scripts/restore-db.ps1 <file>`.

## 14. Git workflow (local only)

- **Local history only:** branches and commits are made locally, for history and recovery. One branch per step, for example `feat/phase-1-foundation` or `feat/batch-1-login-register`, cut from the previous approved step.
- **No remote operations:** no `git push`, `git fetch` into tracked branches, remote branches, pull requests, issues or releases. The remote configuration is never changed, and GitHub content stays untouched until you authorize otherwise at the very end.
- **Commit style:** conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- **Ignored files:** `.env*` (except `.env.example`), `node_modules/`, `.next/`, `src/generated/`, `backups/`, `playwright-report/`, `test-results/`, `coverage/`.

## 15. Deployment path (later)

- **Build:** `output: "standalone"` produces a self-contained Node server.
- **Moving to the cloud:** point `DATABASE_URL` at managed PostgreSQL, set `APP_URL` to the HTTPS address (secure cookies switch on automatically), and run `prisma migrate deploy`.
- **Why it moves cleanly:** nothing depends on the local machine.

## 16. Decisions left to the builder

- Exact copy for headings, empty states and toasts, following `GLOSSARY.md`.
- Chart styling, following the `dataviz` skill and the approved design system.
- How Content-Security-Policy nonces are wired (step 8).

## 17. Team module breakdown (delivered at the end)

The feature-folder layout maps directly onto team ownership. At handover (roadmap step 9), `docs/team/module-breakdown.md` will list:

- each module: `lib/auth` + `features/auth`; `features/requests` + `comments`; `features/notifications`; `features/services`; `features/users`; `features/dashboard`; and the shared `components/` + `lib/`;
- the files each module owns, and its tests;
- the interfaces it uses from other modules;
- a suggested order for teammates to upload their parts, so shared files land first and merge conflicts are avoided.

## 18. Independent review (revision 3)

Two independent reviewer agents read the revision 2 design, the requirements, the user stories, the diagrams and the Phase 1 plan: one for architecture, data model and plan, and one for authentication and security. Every finding was either applied above or is listed as an open question here.

**Applied:**
- **Password hashing:** fixed a scrypt memory-limit crash, and capped concurrent hashing so bursts of sign-ins can't exhaust memory.
- **Throttling:** blocks are now tied to the identifier plus the client key, attempts are recorded before checking (no parallel-guess race), the forwarded-IP header can't be spoofed, and registration is throttled.
- **Sessions:** fixed 7-day lifetime, `__Host-` cookie under HTTPS, session-fixation guard.
- **Audit log:** added for security-relevant events.
- **Assignments stay valid:** staff permissions also require the same department and an active account; open requests are unassigned when staff are deactivated or promoted; a service's category is fixed once it has requests.
- **Concurrency:** conflict checks now cover reassignment, and the last-admin rule is safe under concurrent changes.
- **Timeline:** assignments are now recorded too; creating a request writes the first row; no new comments on final requests.
- **Smaller fixes:** safer open-redirect check, CSP and HSTS planned for step 8, CHECK constraints for role changes, indexes and defaults, a required request link on notifications, 15 seed services (not 16), and consistent route and step names.
- **Phase 1 plan fixes:** scaffold folder name, AGENTS.md suppression, Prisma 7 configuration, `server-only` in tests, `.env` loading, the shadow database, PowerShell 5.1 compatibility, the Playwright server settings, and `postinstall: prisma generate`.

**Decisions approved by the project owner on 2026-12-13** (all four built as described in §6.5 and §6.7):
1. **Forced password change.** Should users be required to change an admin-set temporary password at their next sign-in, with a "Change password" page that also lets anyone change their own password? The security review recommends it (OWASP ASVS 2.1.5 / 2.3.1). Without it, an admin knows staff passwords indefinitely.
2. **Common-password check.** Should new passwords be rejected when they appear on a bundled offline list of the 10,000 most common passwords (ASVS 2.1.7)?
3. **Student Record deactivation.** When a **Student Record** becomes inactive (for example the student leaves), should the linked **Student** account be deactivated too? The recommendation is yes, at seed or record-update time.
4. **Clear lockout.** Should an **Admin** be able to clear a sign-in lockout for a user from the Users page?
