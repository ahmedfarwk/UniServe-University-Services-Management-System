# Module 03: Admin Portal

**Owner:** Member 3
**Status:** Reserved. Member 3 uploads the 121 files of this module.

## Responsibilities

- Admin dashboard (Overview figures, department board, eight-week trend, category tables)
- Admin request management (All requests: search, filters, sorting, paging)
- Request assignment and reassignment (assign panel and its rules)
- User management (create accounts, temporary passwords, reset, unlock, role change, deactivate)
- Service management (create, edit, activate, deactivate, history)
- Admin statistics and audit history for services and accounts

## Depends on

- Module 01: database schema, audit log, sessions, permissions, shared components, test setup.
- Module 02: request details, status changes, request locks, notifications and status display.

## Uploading

Copy the module's files here at their project paths (for example `src/features/admin/...` goes to `System/03-Admin-Portal/src/features/admin/...`). Do not copy the package's `MANIFEST.md`, `MANIFEST.sha256` or `PACKAGE-README.md`. Then run `git add System/03-Admin-Portal` and `node System/assemble.mjs --verify --module 03`, and change the status line above to "Uploaded". With all three modules present, assemble the project and run its checks before committing (see the root `README.md`).

`MODULE-FILES.txt` lists the 121 expected paths and their Git content IDs. It holds names only, no code.
