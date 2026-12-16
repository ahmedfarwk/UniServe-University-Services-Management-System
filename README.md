# UniServe – University Services Management System

UniServe lets students submit university service requests online and follow them until they are done, and lets the responsible departments handle those requests.

## Project documents

- [Project overview](System%20Information/README.md)
- [Requirements specification](System%20Information/UniServe_Requirements.md)
- [User stories](System%20Information/UserStories.md)
- [Team](System%20Information/TEAM.md)
- [Diagrams](Diagrams/)
- [Glossary](GLOSSARY.md)
- [System design](docs/superpowers/specs/2026-12-13-uniserve-v1-design.md)
- [Implementation roadmap](docs/superpowers/plans/2026-12-13-uniserve-roadmap.md)
- [Phase 1 plan](docs/superpowers/plans/2026-12-13-phase-1-foundation.md)

## Run it on Windows

UniServe runs entirely on your own computer and works offline once installed.

### 1. Prerequisites

- **Node.js 24 or later** (`node -v`)
- **PostgreSQL 18** from the EnterpriseDB installer, with its `bin` folder on your PATH (`psql --version`)

### 2. Create the database role and databases

Run this once. It asks for the `postgres` superuser password and lets you choose a password for the app's own database role (`uniserve_app`). Passwords are typed at hidden prompts and never saved by the script.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1
```

### 3. Configure

```powershell
copy .env.example .env
```

Open `.env` and replace each `<password>` with the `uniserve_app` password from step 2. `.env` is ignored by Git, and the pre-commit hook refuses to commit it.

### 4. Install and check

```powershell
npm ci
```

```powershell
npm run db:check
```

You should see `Database OK: PostgreSQL 18`.

### 5. Create the tables and the demo data

In `.env`, set `SEED_DEMO_PASSWORD` to a password of at least 12 characters. Every demo account uses it.

```powershell
npm run db:migrate
```

```powershell
npm run db:seed
```

`db:migrate` creates or updates the tables and never deletes data. Run it again after updating to a new batch: B9 adds `20261215120000_service_guards` (service names trimmed and unique per category, ignoring case), after B6 to B8's own migrations. The Final Security Hardening adds `20261215160000_security_hardening` (protected tables can't be emptied with TRUNCATE, closing a student's university record ends their sessions and allows no new ones, stored password hashes must have the full scrypt format, and existing sign-in attempts are given their kind of account); see `docs/security-audit.md`. `db:seed` adds only what is missing, so it is safe to run again. It refuses to run in production or when `APP_URL` starts with `https://`.

Demo accounts:
- **Students** (sign in with the student code): `20231001`, `20231002`.
  Codes `20231003` to `20231011` are free for trying registration; `20231012` is an inactive record that registration refuses.
- **Staff** (username): `affairs.staff`, `it.staff`, `it.staff2`, `maintenance.staff`, `complaints.staff`.
- **Admin** (username): `admin`.

### 6. Run

```powershell
npm run dev
```

Then open http://localhost:3000. You land on **Sign in** (http://localhost:3000/login). New students create an account at http://localhost:3000/register with a free student code from the list above. Any signed-in user can change their password at http://localhost:3000/change-password, from the account menu or the sidebar; this signs out their other devices. Students land on **Home** (http://localhost:3000/home): their requests by status, the newest requests and notifications, and their account. **Services** (http://localhost:3000/services) lists every active service by category, with search and a category filter. Choosing a service opens **New request** (http://localhost:3000/services/<id>/new, opened from a service card): a title, a description and, for maintenance services, the location. Sending it goes to **My requests** (http://localhost:3000/requests), which confirms the Request Number and lists every request the student has sent, with search, a status filter, sorting and 20 per page. Each request opens its own page, **Request details** (http://localhost:3000/requests/REQ-2026-000001, opened from My requests or Home): where it is, its whole timeline with comments, the rejection reason when there is one, and a comment box while it is still open. **Notifications** (http://localhost:3000/notifications) lists the student's updates newest first, 20 per page; each opens its request, and they can be marked as read one by one or all at once. The unread count shows on the Notifications link in the navigation. Staff land on their **Queue** (http://localhost:3000/queue): "Assigned to me" lists the open requests assigned to them, and "My department" (http://localhost:3000/queue?view=department) every request of their Department, with who has each one or "Not assigned yet"; both have search (number, title, service, student name or code), a status filter, sorting and 20 per page. A request opens on the same **Request details** page: staff of its Department can read it, and the staff member it is assigned to can start work, mark it completed, reject it with a reason, and comment. Staff have **Notifications** too (http://localhost:3000/notifications), for students' replies on their requests. Admins land on the **Overview** (http://localhost:3000/admin): open and recently closed requests by status, the requests nobody is assigned to, accounts by role, a row per department, eight weeks of flow, the requests waiting longest and a table per service category, each figure leading to the requests behind it. **All requests** (http://localhost:3000/admin/requests) lists every department's requests with search (including the assignee's name), filters by status, department, service category and assignment, sorting and 20 per page. On a request's page an admin assigns or reassigns it to an active staff member of its department, changes its status and comments. **Users** (http://localhost:3000/admin/users) lists every account with search (name, username, student code or employee ID), filters by role, status and department, sorting and 20 per page, and shows who is deactivated, on a temporary password or locked out of sign-in. "Create account" (http://localhost:3000/admin/users?create=1) makes a staff member or admin account with a temporary password, which they must change when they first sign in. Each account opens its own page (http://localhost:3000/admin/users/<id>, opened from Users), where an admin resets its password, clears a sign-in lockout, makes a staff member an admin or the reverse, and deactivates or activates it, each after a confirmation that says what will happen. These changes sign the person out everywhere. An admin can't change their own account there, and the last active admin can't be deactivated or demoted. **Services** (http://localhost:3000/admin/services) lists every service, deactivated ones too, with search (name, description, category or department), filters by status, department and category, sorting and 20 per page. "Create service" (http://localhost:3000/admin/services?create=1) adds one: a name (unique in its category, whatever the letter case), a description, a category (its department follows from it) and whether students must give a location. Each service opens its own page (http://localhost:3000/admin/services/<id>, opened from Services), where an admin edits it, deactivates or activates it after a confirmation, sees its open and total requests, and reads its history. A deactivated service leaves the student catalogue and takes no new requests; its open requests stay visible to the student and are worked to the end by staff. Once a service has requests its category can't change, and services are never deleted.

`TRUSTED_PROXY_HOPS` in `.env` stays `0` for local use: the app then ignores `X-Forwarded-For`, and all sign-in limits count every visitor as one client. Set it to the number of reverse proxies only when the app runs behind them.

### Run in production mode (faster, as measured)

`npm run dev` is for development. For a demonstration, run the optimized production build instead:

```powershell
npm run build
```

```powershell
npm run start
```

Then open http://localhost:3000. Run `npm run build` again after every code change. To use another port, run `npm run start -- -p 3100`.

The server reads `.env` as in development. The design previews are not served in production, unless `UNISERVE_DESIGN_PREVIEW=1` is set. The measurements are in [docs/performance/README.md](docs/performance/README.md).

### Tests

```powershell
npm test
```

```powershell
npm run test:e2e
```

`npm test` runs the unit tests and the database integration tests. The integration tests rebuild the `uniserve_test` database on every run and never touch `uniserve`. `npm run test:e2e` builds the app, rebuilds and seeds `uniserve_test` with throwaway accounts, starts the app on that test database, and runs browser tests at desktop, tablet, and mobile sizes; any page that contacts the internet fails the test. Run `npm test` and `npm run test:e2e` one after the other, not at the same time: both rebuild `uniserve_test`.

### Back up and restore

```powershell
npm run db:backup
```

This saves `backups\uniserve-<date>-<time>.dump`, which Git ignores. To restore a backup, replacing all data in the database:

```powershell
npm run db:restore -- -File backups\uniserve-20261213-180000.dump
```

The restore asks you to type the database name, and runs in one transaction: it either fully succeeds or changes nothing.
