# UniServe v1.0 Roadmap (revision 2)

**Design:** `docs/superpowers/specs/2026-12-13-uniserve-v1-design.md` (revision 2)

**Rules:**
- **Small steps:** work is done in small steps. Each page batch has at most two closely related pages, and each is fully working (frontend, backend, database, authorization, validation, error/loading/empty states, feedback, responsive layout, security, tests).
- **Plans:** each step gets its own detailed plan in `docs/superpowers/plans/`, written just before it starts.
- **Approval:** a step ends only when its gate passes and you give explicit approval. The next step never starts before that.
- **Git:** local only. No push, remote branch, pull request, issue or release until the whole system is finished and you authorize it (design §14).

## Steps

| # | Step | Delivers | Stories / requirements |
|---|---|---|---|
| 0 | Design | Glossary, requirements, stories and UML at v1.3; design (revision 3); this roadmap | All |
| 1 | **Foundation** | Next.js skeleton, env validation, Prisma connected to local PostgreSQL, Vitest and Playwright with offline and accessibility guards, pre-commit hooks, Windows setup guide | SNFR‑07 to 09 |
| 2 ✅ | **Database and seed** | Full schema with CHECK constraints and the request-number sequence, idempotent realistic seed, backup and restore scripts | SFR‑02 to 04, 08; SNFR‑04, 06; DNFR‑04 |
| 3 | **Design system** | Visual direction proposal for approval, then tokens (color, type, spacing, radius, motion), base components (button, input, select, textarea, card, table, badge, dialog, toast, skeleton, empty and error states), the app shell (sidebar, header, mobile drawer), status badges, and a dev-only `/design` reference page | UNFR‑01 to 07 |
| B1 | **Login + Registration** | `lib/auth` (scrypt, sessions, throttling, audit events), `/login` (two tabs), `/register` (with the common-password check), logout, `proxy.ts`, role homes as placeholders | US‑01, 02, 16, 17, 19; SFR‑01, 13, 16, 17, 19, 20 |
| B2 | **Change Password** | `/change-password`, the forced change after a **Temporary Password**, signing out other sessions | US‑20; SFR‑18 |
| B3 | **Student Home + Services** | `/home`, `/services` (grouped, searchable, inactive services hidden) | US‑03; UFR‑01 to 08 (browsing) |
| B4 | **Create Request + My Requests** | `/services/[serviceId]/new` (location when required, confirmation with Request Number), `/requests` (filter, pagination) | US‑04, 05; SFR‑02 to 05; DFR‑06 |
| B5 | **Request Details + Notifications** | `/requests/[requestNumber]` for students (timeline, rejection reason, comments), `/notifications` (unread state, mark all as read) | US‑06, 07, 18; UFR‑09, 10, 12, 13 |
| B6 | **Staff Queue + Staff Request Actions** | `/queue` (assigned and department tabs), status changes with transition rules and conflict safety, staff comments, notifications to students | US‑08 to 10; SFR‑06 to 09, 11, 12 |
| B7 | **Admin Dashboard + All Requests** | `/admin` (statistics and accessible charts), `/admin/requests` (search, filters, assignment, admin status changes) | US‑11, 13, 14; BFR‑06, 07; SFR‑15 |
| B8 | **Admin Services + Admin Users** | `/admin/services`, `/admin/users` (create staff and admin accounts with a Temporary Password, deactivate, change role, reset password, clear lockout, last-admin protection) | US‑12, 15; SFR‑14, 21 |
| 8 | **Hardening** | Security review fixes, Content-Security-Policy nonces, full accessibility and responsive pass, performance check (SNFR‑03), `npm audit` | SNFR‑01 to 03; DNFR‑01 to 06 |
| 9 | **Final testing and handover** | Full end-to-end suite run offline, README and demo script, `docs/team/module-breakdown.md` with module ownership, dependencies and upload order | All |

## Gate for every page batch (B1 to B8)

1. **Design skills first:** follow `frontend-design`, `21st` and `vercel-composition-patterns` before building, and `web-design-guidelines` and the `21st` `check` after.
2. **Tests first:** Vitest unit and integration tests are written before the code, then Playwright journeys at desktop (1280×800), tablet (768×1024) and mobile (390×844).
3. **Gate commands pass:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`.
4. **Hands-on check in the built-in browser:**
   - run the app and exercise every flow by hand, including errors;
   - capture screenshots at all three viewport sizes and review them for alignment, hierarchy, contrast, responsiveness and usability;
   - fix what's found and re-capture.
5. **Security check:** authorization-denial tests for every new action, and a `security-review` pass on the batch's changes.
6. **Report to you:**
   - the screenshots and local URLs, with steps to test the batch yourself and the demo accounts;
   - the features delivered and the test results;
   - the files created or changed;
   - the skills used;
   - known issues.
7. **Stop** and wait for your explicit approval.

## Skills by step

| Step | Skills |
|---|---|
| Every step | `superpowers:test-driven-development`, `superpowers:verification-before-completion`, `superpowers:systematic-debugging` (on failures) |
| 1 Foundation | `setup-pre-commit`, `vercel-react-best-practices` |
| 2 Database | `domain-modeling` (names stay aligned with the glossary) |
| 3 Design system | `frontend-design`, `taste-skill:design-taste-frontend`, `21st` (`find` for references and `check`), `web-design-guidelines`, `vercel-composition-patterns` |
| B1 to B8 | The page-batch gate skills above, plus `vercel-react-best-practices`. B7 also uses `dataviz`. `security-review` for B1, B2 and B8. |
| 8 Hardening | `security-review`, `code-review`, `web-design-guidelines`, `webapp-testing` |
| 9 Handover | `webapp-testing`, `run`, `superpowers:requesting-code-review`, `codebase-design` (module boundaries) |

**Independent review:** a reviewer agent checked the design before step 1. Separate reviewers check the authentication code after B1 and B2, and the whole branch in step 8.

**Downloads still to ask about:** B1 needs a list of the 10,000 most common passwords. I'll ask before downloading it, naming the file, its source and its size.

## Prerequisites you handle yourself

- **PostgreSQL:** install it and set its superuser password (guided in step 1).
- **Credentials:** enter every password in `.env` and in the setup script yourself.
