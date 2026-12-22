# Member 3: Admin portal: how to review and test this package

This package holds **only your assigned files**, at their paths inside the project. It is for reading, review and uploading; it can't build or run on its own, because the three modules import each other. Run and test the project from an **assembled copy** of the repository.

## 1. Where your module lives on GitHub

```
System/
├── assemble.mjs
├── 01-Core-System/            Member 1
├── 02-Student-Staff-Portal/   Member 2
└── 03-Admin-Portal/           Member 3
System Information/
Diagrams/
```

Your module folder is `System/03-Admin-Portal/`. Inside it, each file keeps the path it has in this package: for example, `src/features/admin/all-requests.ts` is stored as `System/03-Admin-Portal/src/features/admin/all-requests.ts`.

## 2. Upload

Upload your files into `System/03-Admin-Portal/` by following **Stage 3** of `GITHUB-INTEGRATION-STAGED.md`, delivered alongside this package. Copy only the 121 files in `Member3-Files.txt`, keeping their paths, and never copy `MANIFEST.md`, `MANIFEST.sha256` or this file. Before committing, `node System/assemble.mjs --verify` must pass.

## 3. Get a runnable copy

Once all three modules are on GitHub, clone the repository and assemble it into a new, empty folder outside the clone:

```powershell
git clone https://github.com/ahmedfarwk/UniServe-University-Services-Management-System.git D:\UniServe-Repo
```

```powershell
cd D:\UniServe-Repo; node System/assemble.mjs C:\UniServe-App
```

The script stops without writing anything if a module is incomplete, holds an unexpected file, two modules share a path, or the target folder isn't empty.

## 4. Set it up (Windows)

In the assembled folder, follow "Run it on Windows" in its `README.md`:

1. Install Node.js and PostgreSQL 18.
2. Run `scripts/setup-db.ps1`, which creates the database role and the `uniserve`, `uniserve_test` and `uniserve_shadow` databases.
3. Copy `.env.example` to `.env` and fill in your own local values. Never commit `.env` and never share it.
4. Run `npm ci`, then `npm run db:migrate` and `npm run db:seed`.

## 5. Review your files

`MANIFEST.md` lists every file you own, what each part does, what it depends on, and the files you must coordinate on. Read every file, follow its imports into the other modules until you can explain the whole flow, and note questions and improvements.

## 6. Run the tests and checks in the assembled copy

The unit and integration tests use only the dedicated test database (`DATABASE_URL_TEST`), never the main one. Don't run `npm test` and the browser tests at the same time.

```powershell
npm run typecheck; npm run lint; npm test; npm run build
```

```powershell
npx playwright test
```

To run only your own test files: `npx vitest run <path>` or `npx playwright test <path>`. Your test files are the `tests/...` paths in `MANIFEST.md`.

## 7. Run the app

```powershell
npm run build; npm run start
```

Then open http://localhost:3000 and sign in with the demo accounts from the README.

## 8. Contribute

- Work on your own branch, and make every change **in your module folder in the repository**, then assemble again to test it. Changes made only in an assembled copy are not part of the repository.
- Commit your own reviewed changes under your own name (Stage 4 of `GITHUB-INTEGRATION-STAGED.md`).
- When you add, remove or rename a file, update your module's `MODULE-FILES.txt` in the same commit.
- Never re-upload these files as new copies after your first upload: that would erase the real history and authorship.
