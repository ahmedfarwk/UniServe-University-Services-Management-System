# Module 01: Core System

**Owner:** Member 1 (Ahmed Farouk)
**Status:** Uploaded (265 files, unchanged from reference commit `6d64796`)

## Responsibilities

- Core system and architecture (Next.js App Router, layouts, error page)
- Database and Prisma: schema, all 7 migrations, seed data, database triggers and constraints
- Authentication and registration (sign-in, register, change password)
- Sessions, cookies, sign-in throttling and lockout, audit log and its privacy rule
- Shared authorization (capabilities, request scope rules, requireCapability)
- Shared components (UI kit, page shells, navigation, tables, dialogs, toasts) and design previews
- Project configuration, scripts (database setup, backup, restore, performance), test infrastructure, shared documentation

## Notes

- This folder holds the project's configuration (`package.json`, `tsconfig.json`, `prisma.config.ts`, `.env.example`, ...) and its own setup guide, [`README.md`](README.md). They work once the three modules are assembled; see the repository's root `README.md`.
- Only this module changes `prisma/`, `package.json`, `package-lock.json` and the shared configuration.
- `MODULE-FILES.txt` lists every file this folder holds, with its Git content ID.
