# Performance: final optimization (2026-12-15)

## How it was measured

`scripts/measure-performance.ts` (`npx tsx scripts/measure-performance.ts <label>`, after `npm run build`) does the following:

1. Rebuilds and seeds the **test** database with the end-to-end data:
   - a few hundred requests;
   - accounts for every role.
2. Starts the production server (`next start`).
3. In Chromium, as a student, a staff member and an admin, records:
   - **sign-in:** the time from pressing Sign in to the signed-in page being loaded;
   - **each main page:**
     - its first visit;
     - the median of five reloads, until the content (not a loading placeholder) is on screen;
     - the server's time to first byte;
   - **navigation:** moving between pages by the navigation links;
   - **the server process:** its memory and CPU time.

The raw results are in [before.json](before.json) and [after.json](after.json). Times are milliseconds on one Windows PC, with the browser and the server on the same machine. Expect differences of 10 to 30 ms between runs.

## What was found

| Area | Finding | Change |
| --- | --- | --- |
| Page loading | Every signed-in page showed a loading skeleton and streamed its content in afterwards. React delays revealing streamed content by about 300 ms after a placeholder is shown, so that several parts appear together. Here the data was ready in 10 to 40 ms, so pages with a skeleton took about 340 ms whatever their data. | Pages now render their data before they are sent: no skeleton, and no 300 ms wait. The twelve skeleton components are removed. |
| Database queries | Every common filter already has an index (requests by student, status, assignee, service and date; notifications by user and read state; timelines and comments by request). A page runs 10 to 19 statements, and the server answers in 10 to 40 ms. | None needed. |
| Repeated queries | The signed-in user is already read once per request (`React.cache`). The extra queries seen on the Services page come from Next.js prefetching the links on screen, which makes opening a service immediate. | None: the prefetch is what makes the click fast. |
| JavaScript | 225 to 400 KB per page (uncompressed), shared by every page. The higher figures include chunks prefetched for links on screen. No page loads a heavy library on its own. | None. |
| Memory and CPU | The server starts at 144 MB and is about 260 MB after the whole measurement run, with 7.5 to 8 s of CPU time in total. | None needed. |
| Sign-in and registration | About 400 to 750 ms, almost all of it the scrypt password hash, which is deliberately slow (design §7). | None: making it faster would weaken password protection. |

## Before and after

**Page loads.** "Median" is the median of five reloads, until the content is on screen. "TTFB" is the time to first byte.

| Role | Page | First visit | Median | TTFB |
| --- | --- | --- | --- | --- |
| Student | `/home` | 332 → 88 | 355 → **90** | 21 → 39 |
| Student | `/services` | 350 → 67 | 80 → 75 | 22 → 27 |
| Student | `/requests` | 64 → 70 | 62 → 67 | 15 → 22 |
| Student | `/notifications` | 338 → 54 | 53 → 59 | 13 → 18 |
| Student | a request's page | 80 → 81 | 62 → 66 | 18 → 21 |
| Staff | `/queue` | 65 → 62 | 57 → 57 | 14 → 16 |
| Staff | `/queue?tab=mine` | 50 → 50 | 57 → 56 | 16 → 17 |
| Staff | `/notifications` | 49 → 56 | 50 → 56 | 12 → 17 |
| Admin | `/admin` (Overview) | 349 → 115 | 348 → **111** | 12 → 37 |
| Admin | `/admin/requests` | 97 → 102 | 334 → **86** | 9 → 24 |
| Admin | `/admin/requests?status=all&q=printer` | 335 → 63 | 54 → 67 | 7 → 24 |
| Admin | `/admin/requests?status=all&sort=updated&page=2` | 342 → 78 | 347 → **85** | 8 → 25 |
| Admin | `/admin/users` | 332 → 69 | 341 → **75** | 8 → 24 |
| Admin | `/admin/services` | 66 → 78 | 340 → **79** | 8 → 29 |

Some figures before the change are low (for example `/requests` at 62). There, the page had already been streamed into the open tab, so no placeholder was shown again.

**Navigation**, by the navigation links:

| Role | Link | Before | After |
| --- | --- | --- | --- |
| Student | Services | 99 | 105 |
| Student | My requests | 68 | 56 |
| Student | Notifications | 60 | 57 |
| Student | Home | 55 | 52 |
| Staff | Notifications | 95 | 73 |
| Staff | Queue | 58 | 56 |
| Admin | All requests | 109 | 145 |
| Admin | Services | 61 | 67 |
| Admin | Users | 60 | 58 |
| Admin | Overview | 373 | **83** |

**Sign-in**, to the signed-in page loaded:

| Account | Before | After |
| --- | --- | --- |
| Student | 620 | 768 |
| Staff | 425 | 434 |
| Admin | 408 | 560 |

Sign-in is the first request of each account, so it varies most between runs: it includes the password hash and a cold first query.

**Result.**

- Pages that showed a skeleton now appear 230 to 270 ms sooner.
- The first byte arrives 10 to 25 ms later, because the server now sends the page once its data is read.
- Pages that were already fast are unchanged, within the noise.

## What did not change

- **Not changed:**
  - the business rules;
  - authorization;
  - password hashing;
  - database constraints and triggers;
  - the page designs.
- **Nothing is cached** between users or requests: every page still reads its data for the signed-in account.
- **The loading state:** the one visible difference is that a loading skeleton no longer flashes. Moving between pages keeps the current page on screen until the next is ready, which takes about 50 to 150 ms here.
