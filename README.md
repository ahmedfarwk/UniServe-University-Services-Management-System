# UniServe – University Services Management System

UniServe lets students submit university service requests online and follow them until they are done, and lets the responsible departments handle those requests. It is a Next.js and PostgreSQL web application that runs entirely on your own computer.

## Repository layout

| Folder | What it holds |
| --- | --- |
| [`System/`](System/) | The application's source, divided into three modules, plus the script that joins them |
| [`System Information/`](System%20Information/) | Project overview, requirements specification, user stories and team |
| [`Diagrams/`](Diagrams/) | Use case, class and entity-relationship diagrams |

```
System/
├── assemble.mjs               joins the three modules into one runnable project
├── 01-Core-System/            Member 1
├── 02-Student-Staff-Portal/   Member 2
└── 03-Admin-Portal/           Member 3
System Information/
Diagrams/
README.md
```

Each module folder keeps its files at the same paths they have in the running project (for example `src/features/requests/...`), so the three folders fit together without any file being edited. Each one also has a `MODULE.md` describing the module and a `MODULE-FILES.txt` listing every file it should hold.

## Modules and responsibilities

| Module | Owner | Responsibilities | Files |
| --- | --- | --- | --- |
| [01 Core System](System/01-Core-System/MODULE.md) | Member 1 (Ahmed Farouk) | Architecture and configuration; database, Prisma schema, migrations and seed data; sign-in, registration, sessions and security; shared permissions; shared components and page shells; scripts, test setup and shared documentation | 265 |
| [02 Student & Staff Portal](System/02-Student-Staff-Portal/MODULE.md) | Member 2 | Student dashboard, services catalogue, request creation and tracking, request details, timeline and comments, notifications, staff queue and request processing, status display | 172 |
| [03 Admin Portal](System/03-Admin-Portal/MODULE.md) | Member 3 | Admin overview and statistics, all-requests management, request assignment, user management, service management, audit history | 121 |

The modules depend on each other: the Student & Staff and Admin modules use the Core System's database, sign-in, permissions and shared components, and the Core System's page shell and design previews use parts of the other two. The application therefore runs only after all three modules are present and assembled.

## Run the application

You need Node.js 22 or later and PostgreSQL 18.

1. Join the three modules into a new, empty folder outside this repository:

   ```powershell
   node System/assemble.mjs C:\UniServe-App
   ```

   The script stops without writing anything if a module is incomplete, holds a file it should not, two modules contain the same path, a path is unsafe, or the target folder is not empty.

2. Follow the setup steps in [`System/01-Core-System/README.md`](System/01-Core-System/README.md) inside the new folder: create the database, copy `.env.example` to `.env` and fill in your own passwords, then run `npm ci`, the migrations and `npm run dev`.

Make code changes in the module folders of this repository, then assemble again. Changes made only in an assembled copy are not part of the repository.

## Team workflow

- Each member uploads and maintains only their own module folder.
- Before committing an upload, run `node System/assemble.mjs --verify` after `git add`. It compares the staged files with `MODULE-FILES.txt` and reports anything missing, extra or changed.
- Changes to `prisma/`, `package.json`, `package-lock.json` and the shared configuration belong to the Core System module.
- Never commit `.env`, `node_modules/` or `.next/`; the root `.gitignore` blocks them in every module folder.

## How it was built

The application was developed by Ahmed Farouk with AI assistance (Claude), as recorded in the commit messages, and was then divided into these three modules so that each team member presents and maintains one part. The documents in `System Information/` and `Diagrams/` are the team's shared project documents.
