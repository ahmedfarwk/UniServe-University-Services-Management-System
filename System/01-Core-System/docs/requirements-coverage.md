# UniServe v1.0: requirements coverage after Final Security Hardening

Checked on 2026-12-15 against `System Information/UniServe_Requirements.md` (v1.3) and `System Information/UserStories.md` (v1.3), at the end of batch B9 (US-12, approved as a separate batch after B8 found it missing), and updated after the Final Security Hardening (`docs/security-audit.md`). It records where the system stands.

**Status:** **Done** (built, and every acceptance criterion holds), **Partial** (built in part, or the requirement depends on something outside the system), **Missing** (not built).

**Tests:** `unit/…`, `integration/…` and `e2e/…` are files under `tests/`. The e2e specs run at desktop, tablet and phone sizes against a production build on the test database. **None** means no automated test checks the requirement.

## 1. Summary

| | Count | Which |
| --- | --- | --- |
| Missing | none | every user story is built; US-12 was completed in B9 |
| Partial | 11 requirements | UNFR-05 and UNFR-07 (only automated checks in Chromium); SNFR-02 (HTTPS is left to a networked deployment); DFR-01 to 04, 07 and 08, DNFR-01 and 05 (university procedures and policies are still to be confirmed; the system only records requests) |
| Not measured | 1 | BNFR-04 |
| Missing automated tests | 6 | SNFR-03 (response time), SNFR-06 and BNFR-05 (backup and restore scripts), BNFR-04 (scalability), UNFR-05 in browsers other than Chromium, SNFR-02 (HTTPS) |
| Done | every other user story and requirement | see sections 2 and 3 |

## 2. User stories

| Story | Status | What exists | Automated tests |
| --- | --- | --- | --- |
| US-01 Student Registration | Done | `/register`: student code and password twice; checked against student records; one account per code even when two arrive at once; the same refusal for every failure | `integration/auth`, `unit/auth-input`, `unit/password-policy`, `e2e/auth` (including two browsers registering one code) |
| US-02 Student Login | Done | student code tab on `/login`, generic error, lockout after 5 failures, session cookie | `integration/auth`, `unit/throttle-rules`, `unit/limiter`, `e2e/auth` |
| US-03 View Available Services | Done | `/services` catalogue with search; inactive services can't be requested | `integration/student-pages`, `unit/catalogue-search`, `e2e/student-pages`, `e2e/requests` |
| US-04 Submit a Service Request | Done | `/services/[id]/request` (location for Maintenance), confirmation with `REQ-<year>-<6 digits>`, Pending | `integration/requests`, `unit/request-input`, `e2e/requests` |
| US-05 View My Requests | Done | `/requests`, own requests only | `integration/requests`, `integration/request-details`, `e2e/requests` |
| US-06 Track Request Status | Done | request details with status, timeline, comments, rejection reason | `integration/request-details`, `e2e/request-details` |
| US-07 Receive Notifications | Done | in-app notifications for status, comment and assignment; read and unread; no email | `integration/notifications`, `unit/view-marks-read`, `e2e/notifications` |
| US-08 View Assigned Requests | Done | `/staff` queue: mine and the department's, no other department | `integration/queue`, `unit/queue-params`, `e2e/staff` |
| US-09 Update Request Status | Done | the four allowed changes, reason required for Rejected, history kept (also enforced by the database) | `integration/staff-processing`, `integration/history-guard`, `unit/status`, `e2e/staff` |
| US-10 Add Request Comments | Done | staff comments with author and date | `integration/staff-processing`, `unit/comment-input`, `e2e/staff` |
| US-11 View Admin Dashboard | Done | `/admin` Overview: totals, status figures, by category and department | `integration/admin`, `e2e/admin` (exact figures in the `quiet` project) |
| US-12 Manage University Services | Done (B9) | `/admin/services` and `/admin/services/[id]`: every service, deactivated ones too, with search, status, department and category filters, sorting and pages; create and edit (name, description, category, whether students give a location), activate and deactivate behind a confirmation; admin only; duplicates refused per category, ignoring case; a service's category is fixed once it has requests; deactivated services leave the student catalogue and take no new requests, while their open requests stay visible and are worked to the end; every change audited and shown in the service's history; no deletion | `unit/service-input`, `unit/services-params`, `unit/service-rules`, `integration/services`, `integration/service-guards`, `integration/b9-actions-auth`, `e2e/services` |
| US-13 Manage Service Requests | Done | `/admin/requests`: search, filters, details, status | `integration/admin`, `unit/admin-requests-params`, `e2e/admin` |
| US-14 Assign Requests to Staff | Done | only active staff of the responsible department; both notified | `integration/assignment`, `integration/b7-actions-auth`, `e2e/admin` |
| US-15 Manage Users | Done (B8) | `/admin/users` and `/admin/users/[id]`: list, roles, create staff and admin accounts, activate and deactivate, reset password, clear lockout, role changes, no email | `integration/accounts`, `integration/account-guards`, `integration/users-list`, `integration/b8-actions-auth`, `unit/account-rules`, `unit/users-params`, `e2e/users` |
| US-16 Secure Logout | Done | sign out ends the session on the server | `integration/auth`, `e2e/auth` |
| US-17 Role-Based Access Control | Done | shared capability module; every page and action checks on the server; other roles get 404 | `unit/authz`, `integration/b5`/`b6`/`b7`/`b8-actions-auth`, `integration/request-action-auth`, `e2e/auth` and each role's spec |
| US-18 Comment on My Request | Done | own requests only; assignee notified | `integration/request-details`, `integration/notifications`, `e2e/request-details` |
| US-19 Staff and Admin Login | Done | username tab, generic error, lockout, deactivated can't sign in | `integration/auth`, `e2e/auth`, `e2e/users` |
| US-20 Change My Password | Done | `/change-password`; forced after a temporary password; other sessions end | `integration/change-password`, `unit/change-password-rules`, `e2e/change-password`, `e2e/users` |

## 3. Requirements

### User requirements

| ID | Status | Automated tests |
| --- | --- | --- |
| UFR-01 to UFR-08 (the service kinds) | Done: seeded as services in the four categories | `integration/seed`, `e2e/requests` |
| UFR-09, UFR-10 (track, view updates) | Done | `integration/request-details`, `e2e/request-details` |
| UFR-11 (register with student code) | Done | as US-01 |
| UFR-12 (student comments) | Done | as US-18 |
| UFR-13 (notifications, unread) | Done | as US-07 |
| UNFR-01 to UNFR-04, UNFR-06 (simple, instructions, statuses, confirmation, English) | Done | the e2e specs |
| UNFR-05 (desktop, tablet, mobile browsers) | Partial: three sizes checked, in Chromium only | `e2e/*` at three sizes. **No test in Firefox or Safari** |
| UNFR-07 (WCAG 2.2 AA) | Partial: axe on every page, keyboard flows and focus tested; no manual screen-reader audit | `e2e/*` (`expectAccessibleAndFitting`) |

### System requirements

| ID | Status | Automated tests |
| --- | --- | --- |
| SFR-01 (authenticate first) | Done | `e2e/auth`, `integration/*-actions-auth` |
| SFR-02 (request number format) | Done; numbers stop at 999,999 in total, and what happens then needs a decision (security audit F12) | `integration/requests`, `e2e/requests` |
| SFR-03, SFR-05 (categories, routing to departments) | Done | `integration/seed`, `integration/queue` |
| SFR-04 (stored in a database) | Done | `integration/schema`, `integration/db` |
| SFR-06, SFR-07 (staff view and process; admins update) | Done | `integration/queue`, `integration/staff-processing`, `integration/admin` |
| SFR-08 (status history) | Done, enforced by database triggers | `integration/history-guard` |
| SFR-09 (in-app notifications) | Done | `integration/notifications` |
| SFR-10 (role restrictions) | Done | as US-17 |
| SFR-11, SFR-12 (four statuses, rejection reason) | Done | `unit/status`, `integration/staff-processing` |
| SFR-13 (student code checks) | Done | `integration/auth` |
| SFR-14 (admin-only account management; sessions end) | Done (B8) | `integration/accounts`, `integration/account-guards`, `integration/b8-actions-auth`, `e2e/users` |
| SFR-15 (assign within the department) | Done | `integration/assignment` |
| SFR-16 (sign-in by code or username, generic errors) | Done | `integration/auth`, `e2e/auth` |
| SFR-17 (no email) | Done | `integration/schema` |
| SFR-18 (temporary password, change password) | Done | `integration/change-password`, `integration/accounts`, `e2e/change-password`, `e2e/users` |
| SFR-19 (common passwords, own identifier) | Done | `unit/password-policy`, `unit/account-rules` |
| SFR-20 (inactive student record) | Done: sign-in refused, and closing the record ends the student's sessions (database trigger, security hardening) | `integration/auth` |
| SFR-21 (clear lockout, recorded) | Done (B8) | `integration/accounts`, `e2e/users` |
| SNFR-01 (protect stored data) | Done: role checks, hashed passwords (full format enforced by the database), hashed session tokens, protected tables can't be emptied with TRUNCATE. Open, needing the owner's decision: the app's database role owns its tables (security audit F11) | `integration/*-actions-auth`, `unit/session-token`, `integration/security-guards` |
| SNFR-02 (encryption in transit) | Partial: localhost only, as the requirement allows; HTTPS is left to a networked deployment | **None** |
| SNFR-03 (two-second response) | **Measured, not automated** (2026-12-15, production build, one PC, one user at a time). Every main student, staff and admin page loads in 50 to 115 ms. Sign-in takes 0.4 to 0.8 s, mostly the deliberate password hash. The load target is still to be agreed (requirements §6.5) | `scripts/measure-performance.ts`, `docs/performance/` (a manual script, not a test) |
| SNFR-04, SNFR-05 (consistency, simultaneous users) | Done: transactions, locks and database triggers | `integration/assignment`, `integration/accounts`, `integration/account-guards`, `integration/history-guard`, `e2e/auth` (simultaneous registration), `e2e/change-password` |
| SNFR-06 (backup and recovery) | Done: `npm run db:backup`, `npm run db:restore` | **None** (the scripts are not run by any test) |
| SNFR-07 (maintainable structure) | Done | not testable |
| SNFR-08 (offline) | Done: no external requests, local fonts | `e2e/fixtures` fails any test that requests a non-local host |
| SNFR-09 (salted hashes, secrets in env) | Done | `unit/password`, `unit/env`, pre-commit `check-no-env` |

### Business and domain requirements

| ID | Status | Automated tests |
| --- | --- | --- |
| BFR-01 (one platform for the four categories) | Done (B9): requests are managed centrally (B6, B7), and the services in the four categories are managed in the same system (US-12). Departments and categories are set up with the university (seed data) and aren't edited in the app, which BFR-01 doesn't ask for | as US-03, US-13, US-12 |
| BFR-02 to BFR-05 (Student Affairs, IT and maintenance assignment, complaints) | Done | `integration/assignment`, `integration/queue` |
| BFR-06, BFR-07 (reports, monitoring) | Done | `integration/admin`, `e2e/admin` |
| BNFR-01 to BNFR-03 (less effort, consistency, accurate reports) | Done | `integration/admin` (figures equal the tables) |
| BNFR-04 (scalable) | Not verified | **None** |
| BNFR-05 (backup continuity) | Done, as SNFR-06 | **None** |
| DFR-01 to DFR-04, DFR-07, DFR-08 (university procedures) | Partial: the requests are recorded and routed; the procedures themselves happen outside the system and are still to be confirmed (requirements §6.6) | routing: `integration/queue` |
| DFR-05 (technical issue types) | Done: separate IT services by issue type | `integration/seed` |
| DFR-06 (maintenance location) | Done | `e2e/requests`, `e2e/request-details` |
| DNFR-01, DNFR-05 (university and data-protection policies) | Partial: depends on policies still to be confirmed | **None** |
| DNFR-02, DNFR-03 (integrity, restricted access) | Done | `integration/history-guard`, `integration/*-actions-auth` |
| DNFR-04 (retention) | Done for now: requests and accounts can't be deleted or emptied (database triggers, including TRUNCATE) | `integration/schema`, `integration/security-guards` |
| DNFR-06 (traceability) | Done: request timeline, and the audit log of account and service changes (with the old service name and category) | `integration/history-guard`, `integration/accounts`, `integration/services` |

## 4. Proposed for a separate batch (not started)

- The missing automated tests above that can be automated: a backup and restore round trip on the test database (SNFR-06, BNFR-05), and a timing check against an agreed SNFR-03 target.

## 5. After the Final Security Hardening

- **Fixed with regression tests:** F1 to F9 and F15 in `docs/security-audit.md` §2.
- **Needing the owner's decision** (security audit §7):
  - database roles (F11);
  - throttling without a proxy (F10);
  - request numbers at the cap (F12);
  - identifiers typed as passwords in the audit log (F13);
  - a snapshot of the service name on each request.
- **Registration** checks the university's records only; it is not identity verification (security audit §6).
