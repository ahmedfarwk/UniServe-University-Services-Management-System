# MANIFEST: Member 3: Admin portal

Package `UniServe-Member3-Admin.zip`, built 2026-12-16 from the local UniServe repository at commit `6d64796` (6d64796abe39bed72ddf0a4490793076c4e0da90).
Every file keeps its original path relative to the repository root. The SHA-256 of each file is in `MANIFEST.sha256`.

## File counts

- total: 121
- source (src/): 38
- tests (tests/): 23
- screenshots (docs/screenshots/): 60
- configuration, database, scripts and other docs: 0

## Responsibilities

- Admin dashboard (Overview figures, department board, eight-week trend, category tables)
- Admin request management (All requests: search, filters, sorting, paging)
- Request assignment and reassignment (assign panel and its rules)
- User management (create accounts, temporary passwords, reset, unlock, role change, deactivate)
- Service management (create, edit, activate, deactivate, history)
- Admin statistics and audit history for services and accounts

## Dependencies on other members' modules

- Member 1: database schema, audit log (src/lib/auth/audit.ts), sessions, permissions (capabilities.ts, request-rules.ts, require.ts, scope.ts), shared components, search helper, test setup.
- Member 2: request details, status changes, request locks and notifications (src/features/requests/request-details.ts, change-status.ts, locks.ts, src/features/notifications/notify.ts) and status display (src/components/app/status.ts, status-badge.tsx, timeline.tsx, request-number.tsx).

## Shared and coordinated files

| Files | Owner | Rule |
| --- | --- | --- |
| prisma/schema.prisma, prisma/migrations/** | Member 1 | Only Member 1 changes them; any change is a new migration, never an edit to an applied one. |
| package.json, package-lock.json, all root configuration files | Member 1 | Only Member 1 changes dependencies, to avoid lock-file conflicts. |
| src/lib/authz/capabilities.ts, request-rules.ts, require.ts, scope.ts | Member 1 | Every page uses them; changes need all three members' agreement. |
| src/components/app/role-shell.tsx and the other shell and navigation components | Member 1 | Every signed-in page renders inside them. |
| src/lib/domain/status.ts (status transition rules) | Member 1 | Used by 18 source files and mirrored by database triggers; Member 2's status display and status changes depend on it. |
| src/components/app/status.ts, status-badge.tsx, timeline.tsx, request-number.tsx | Member 2 | Also used by Member 3's admin pages and Member 1's design previews. |
| src/app/(signed-in)/requests/[requestNumber]/page.tsx | Member 2 | Shows Member 3's assign-panel.tsx for admins; coordinate any change to the panel's props. |
| src/features/requests/locks.ts, request-details.ts, change-status.ts; src/features/notifications/notify.ts | Member 2 | Member 3's assignment and admin code calls them. |
| src/lib/auth/audit.ts | Member 1 | Member 3's account and service management write audit events through it. |
| tests/support/**, tests/e2e/accounts.ts, fixtures.ts, global-setup.ts, helpers.ts, seed-e2e.ts | Member 1 | Every member's tests use them; Members 2 and 3 send changes to Member 1. |
| README.md, docs/design/design-system.md, docs/requirements-coverage.md, docs/security-audit.md, GLOSSARY.md | Member 1 | Shared documents; Members 2 and 3 send their sections to Member 1. |

## Status-related files and their owners

- `src/app/(signed-in)/requests/[requestNumber]/status-actions.tsx`: Member 2
- `src/app/actions/request-status.ts`: Member 2
- `src/components/app/status-badge.tsx`: Member 2
- `src/components/app/status.ts`: Member 2
- `src/features/requests/change-status.ts`: Member 2
- `src/lib/domain/status.ts`: Member 1
- `tests/unit/status.test.ts`: Member 1

## Topics for the university discussion

- How the Overview figures are calculated
- Assignment rules: an active staff member of the request's department
- Why the last active admin can't be deactivated or demoted
- Temporary passwords and forced password change
- Clearing a sign-in lockout
- Why services are deactivated, never deleted; what happens to open requests
- Service and account change history (audit events)

## Files in this package (121)

- `docs/screenshots/b7-admin/all-requests-desktop.png`
- `docs/screenshots/b7-admin/all-requests-mobile.png`
- `docs/screenshots/b7-admin/all-requests-tablet.png`
- `docs/screenshots/b7-admin/assign-desktop.png`
- `docs/screenshots/b7-admin/assign-mobile.png`
- `docs/screenshots/b7-admin/assign-tablet.png`
- `docs/screenshots/b7-admin/overview-desktop.png`
- `docs/screenshots/b7-admin/overview-mobile.png`
- `docs/screenshots/b7-admin/overview-tablet.png`
- `docs/screenshots/b7-admin/reassigned-desktop.png`
- `docs/screenshots/b7-admin/reassigned-mobile.png`
- `docs/screenshots/b7-admin/reassigned-tablet.png`
- `docs/screenshots/b8-users/account-created-desktop.png`
- `docs/screenshots/b8-users/account-created-mobile.png`
- `docs/screenshots/b8-users/account-created-tablet.png`
- `docs/screenshots/b8-users/account-desktop.png`
- `docs/screenshots/b8-users/account-mobile.png`
- `docs/screenshots/b8-users/account-tablet.png`
- `docs/screenshots/b8-users/create-account-errors-desktop.png`
- `docs/screenshots/b8-users/create-account-errors-mobile.png`
- `docs/screenshots/b8-users/create-account-errors-tablet.png`
- `docs/screenshots/b8-users/deactivate-dialog-desktop.png`
- `docs/screenshots/b8-users/deactivate-dialog-mobile.png`
- `docs/screenshots/b8-users/deactivate-dialog-tablet.png`
- `docs/screenshots/b8-users/reset-password-dialog-desktop.png`
- `docs/screenshots/b8-users/reset-password-dialog-mobile.png`
- `docs/screenshots/b8-users/reset-password-dialog-tablet.png`
- `docs/screenshots/b8-users/role-dialog-errors-desktop.png`
- `docs/screenshots/b8-users/role-dialog-errors-mobile.png`
- `docs/screenshots/b8-users/role-dialog-errors-tablet.png`
- `docs/screenshots/b8-users/users-list-desktop.png`
- `docs/screenshots/b8-users/users-list-mobile.png`
- `docs/screenshots/b8-users/users-list-tablet.png`
- `docs/screenshots/b9-services/create-service-errors-desktop.png`
- `docs/screenshots/b9-services/create-service-errors-mobile.png`
- `docs/screenshots/b9-services/create-service-errors-tablet.png`
- `docs/screenshots/b9-services/deactivate-service-dialog-desktop.png`
- `docs/screenshots/b9-services/deactivate-service-dialog-mobile.png`
- `docs/screenshots/b9-services/deactivate-service-dialog-tablet.png`
- `docs/screenshots/b9-services/service-created-desktop.png`
- `docs/screenshots/b9-services/service-created-mobile.png`
- `docs/screenshots/b9-services/service-created-tablet.png`
- `docs/screenshots/b9-services/service-deactivated-desktop.png`
- `docs/screenshots/b9-services/service-deactivated-mobile.png`
- `docs/screenshots/b9-services/service-deactivated-tablet.png`
- `docs/screenshots/b9-services/service-edit-desktop.png`
- `docs/screenshots/b9-services/service-edit-mobile.png`
- `docs/screenshots/b9-services/service-edit-tablet.png`
- `docs/screenshots/b9-services/service-stale-desktop.png`
- `docs/screenshots/b9-services/service-stale-mobile.png`
- `docs/screenshots/b9-services/service-stale-tablet.png`
- `docs/screenshots/b9-services/services-filtered-desktop.png`
- `docs/screenshots/b9-services/services-filtered-mobile.png`
- `docs/screenshots/b9-services/services-filtered-tablet.png`
- `docs/screenshots/b9-services/services-list-desktop.png`
- `docs/screenshots/b9-services/services-list-mobile.png`
- `docs/screenshots/b9-services/services-list-tablet.png`
- `docs/screenshots/b9-services/services-no-match-desktop.png`
- `docs/screenshots/b9-services/services-no-match-mobile.png`
- `docs/screenshots/b9-services/services-no-match-tablet.png`
- `src/app/(signed-in)/admin/page.tsx`
- `src/app/(signed-in)/admin/requests/page.tsx`
- `src/app/(signed-in)/admin/services/[serviceId]/page.tsx`
- `src/app/(signed-in)/admin/services/page.tsx`
- `src/app/(signed-in)/admin/users/[userId]/page.tsx`
- `src/app/(signed-in)/admin/users/page.tsx`
- `src/app/(signed-in)/requests/[requestNumber]/assign-panel.tsx`
- `src/app/actions/accounts.ts`
- `src/app/actions/request-assign.ts`
- `src/app/actions/services.ts`
- `src/components/app/department-board.tsx`
- `src/components/app/trend-chart.tsx`
- `src/features/admin/all-requests.ts`
- `src/features/admin/components/category-table.tsx`
- `src/features/admin/components/request-filters.tsx`
- `src/features/admin/dashboard.ts`
- `src/features/admin/requests-params.ts`
- `src/features/requests/assign-request.ts`
- `src/features/services/admin-services.ts`
- `src/features/services/components/service-activation.tsx`
- `src/features/services/components/service-badges.tsx`
- `src/features/services/components/service-form.tsx`
- `src/features/services/components/services-filters.tsx`
- `src/features/services/components/services-table.tsx`
- `src/features/services/manage-services.ts`
- `src/features/services/service-input.ts`
- `src/features/services/services-params.ts`
- `src/features/users/account-input.ts`
- `src/features/users/accounts.ts`
- `src/features/users/components/account-actions.tsx`
- `src/features/users/components/account-badges.tsx`
- `src/features/users/components/accounts-table.tsx`
- `src/features/users/components/create-account-form.tsx`
- `src/features/users/components/users-filters.tsx`
- `src/features/users/manage-accounts.ts`
- `src/features/users/users-params.ts`
- `src/lib/authz/account-rules.ts`
- `src/lib/authz/service-rules.ts`
- `tests/e2e/admin-facts.ts`
- `tests/e2e/admin.spec.ts`
- `tests/e2e/services-facts.ts`
- `tests/e2e/services.spec.ts`
- `tests/e2e/users-facts.ts`
- `tests/e2e/users.spec.ts`
- `tests/integration/account-guards.test.ts`
- `tests/integration/accounts.test.ts`
- `tests/integration/admin.test.ts`
- `tests/integration/assignment.test.ts`
- `tests/integration/b7-actions-auth.test.ts`
- `tests/integration/b8-actions-auth.test.ts`
- `tests/integration/b9-actions-auth.test.ts`
- `tests/integration/history-guard.test.ts`
- `tests/integration/service-guards.test.ts`
- `tests/integration/services.test.ts`
- `tests/integration/users-list.test.ts`
- `tests/unit/account-rules.test.ts`
- `tests/unit/admin-requests-params.test.ts`
- `tests/unit/service-input.test.ts`
- `tests/unit/service-rules.test.ts`
- `tests/unit/services-params.test.ts`
- `tests/unit/users-params.test.ts`

The other members' files are listed in their own packages (Members 1 and 2).
