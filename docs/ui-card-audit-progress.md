# Frontend card hierarchy audit

The source pass inventoried **124 web route files** across 42 route groups, including 111 App Router entries and 13 Pages Router entries. It traced route imports and scanned JSX for potential nested surfaces. Findings were reviewed in context before editing. Dynamic IDs, query tabs, role-specific branches, loading states and drawers expand the inventory beyond the route-file count.

**75 redundant surfaces** were removed or flattened in the routed components below, counted once per source location. The standalone rendering branch in `reports-analytics-view.tsx` also now uses the plain shell, but is excluded from the routed count because the current Reports page embeds it.

## Route-file progress

Candidate counts are a static signal from each route and its imported components. Shared candidates can appear in more than one row. A zero candidate count does not establish that every runtime state is free of nesting.

| Module | Page/Route | Nested Cards Identified | Redundant Cards Removed | Existing Style Preserved | Responsive Verified | Functionality Verified | Status |
|---|---|---|---|---|---|---|---|
| Home | `/` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| auth | `/auth/reset-password` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| auth | `/auth/sso/callback` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| change-password | `/change-password` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| dashboard | `/dashboard` | Certificate-proof panel inside the employee profile completion drawer; also uses shared Insights tables and Settings shell | 1 | Existing card styles retained in source | Layout checks passed at all three widths with fixtures | See regression results | Changes reviewed in source |
| [resource] | `/dashboard/[resource]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| access-control | `/dashboard/access-control` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| access-control | `/dashboard/access-control/[view]` | Credential device-action group (3 static candidates) | 1 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| access-control | `/dashboard/access-control/devices/[id]` | 10 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| access-control | `/dashboard/access-control/groups/[id]` | 6 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| access-control | `/dashboard/access-control/organizations/[id]` | 4 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| activities | `/dashboard/activities/team` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| attendance | `/dashboard/attendance` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| attendance | `/dashboard/attendance/[view]` | Shares the credential drawer; removal counted under Access Control (14 static candidates) | 0 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| attendance | `/dashboard/attendance/devices/[id]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| attendance | `/dashboard/attendance/groups/[id]` | 6 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| branches | `/dashboard/branches` | 1 static candidates | 0 | Existing source | Passed at 1440 px. Other widths inconclusive | See regression results | Source scan; runtime states pending |
| companies | `/dashboard/companies` | Company-scope page shell, two fact boxes, members table surround (8 static candidates) | 4 | Existing card styles retained in source | Passed at 1440 px. Other widths inconclusive | See regression results | Changes reviewed in source |
| departments | `/dashboard/departments` | 3 static candidates | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| employees | `/dashboard/employees` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| employees | `/dashboard/employees/[view]` | Registration sections (5), offboarding forms (3), onboarding verification (1), letters (1) (85 static candidates) | 10 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| employees | `/dashboard/employees/contracts` | Shell outside the contracts list and settings sections; also linked from dynamic Employees route | 1 | Existing card styles retained in source | Layout checks passed at all three widths with fixtures | See regression results | Changes reviewed in source |
| employees | `/dashboard/employees/contracts/[id]` | Two draft field wrappers and the wrapper around the repeated contract fields | 3 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| employees | `/dashboard/employees/contracts/[id]/edit` | Uses the same contract workspace as the detail route | 0 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| employees | `/dashboard/employees/contracts/new` | Uses a separate draft creation form. No detail form change | 0 | Existing card styles retained in source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Changes reviewed in source |
| employees | `/dashboard/employees/profile/[employeeNo]` | Profile record fields and movement details, changes, and operations (12 static candidates) | 4 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| field | `/dashboard/field` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| field | `/dashboard/field/[view]` | Page shell, calendar surround, and five table frames (14 static candidates) | 7 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| finance | `/dashboard/finance` | No match in static scan | 0 | Existing source | Redirected or blocked by fixture | See regression results | Source scan; runtime states pending |
| finance | `/dashboard/finance/[view]` | Three page shells, three connection form groups, and two table surrounds (29 static candidates) | 8 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| forms-feedback | `/dashboard/forms-feedback` | 2 static candidates | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| help | `/dashboard/help` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| insights | `/dashboard/insights` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| insights | `/dashboard/insights/[view]` | Page shell and two table surrounds; tables also used on Dashboard (4 static candidates) | 3 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| insights | `/dashboard/insights/identity-audit` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi` | Shares the KPI library shell counted under KPI views (10 static candidates) | 0 | Existing card styles retained in source | Loaded, but a heading, overflow, or fixture check did not pass | See KPI Library end-to-end results | Changes reviewed in source |
| kpi | `/dashboard/kpi/[view]` | Page shell shared by the library and KPI setup views (10 static candidates) | 1 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| kpi | `/dashboard/kpi/analytics` | 1 static candidates | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/definitions/[id]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/evaluation-cycles` | 1 static candidates | 0 | Existing source | Passed at 1440 px. Other widths inconclusive | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/evaluation-templates` | 1 static candidates | 0 | Existing source | Passed at 1440 px. Other widths inconclusive | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/evaluations` | 1 static candidates | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/evaluations/[id]` | 4 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/reports` | No match in static scan | 0 | Existing source | Redirected or blocked by fixture | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/reviews` | 1 static candidates | 0 | Existing source | Passed at 1440 px. Other widths inconclusive | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/reviews/[id]` | 1 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/scorecard-templates` | No match in static scan | 0 | Existing source | Passed at 768 px. Other widths inconclusive | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/scorecards` | 4 static candidates | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/scorecards/[id]` | 4 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/scorecards/[id]/edit` | 4 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/scorecards/new` | 4 static candidates | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| kpi | `/dashboard/kpi/scoring-policies` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| leave-management | `/dashboard/leave-management` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| leave-management | `/dashboard/leave-management/[view]` | Import outer shell, reports outer shell, and accrual choices surround in the policy drawer (57 static candidates) | 3 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| me | `/dashboard/me/activities/today` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/contracts` | 1 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/contracts/[id]` | 1 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/evaluations` | 1 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/evaluations/[id]` | 4 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/field` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/field/[view]` | Page surround and weekly calendar group | 2 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| me | `/dashboard/me/finance` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/finance/[view]` | Page surround outside framed applications, loans, and guarantee lists | 1 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| me | `/dashboard/me/insights` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/kpi` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/kpi/[assignmentId]` | 8 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/kpi/overview` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/kpi/reports` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/leave` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/leave/[view]` | 11 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/location-privacy` | Page surround outside independent notice and consent sections | 1 | Existing card styles retained in source | Navigation timed out | See regression results | Changes reviewed in source |
| me | `/dashboard/me/movements` | Page surround outside the movements list | 1 | Existing card styles retained in source | Navigation timed out | See movement end-to-end results | Changes reviewed in source |
| me | `/dashboard/me/offboarding` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/onboarding` | 2 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/organization` | 11 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/payroll` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/probation` | 1 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/profile` | 11 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/promotion` | Page surround outside the status filters and promotion list | 1 | Existing card styles retained in source | Navigation timed out | See regression results | Changes reviewed in source |
| me | `/dashboard/me/requests` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/requests/[view]` | 3 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/scorecards` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/scorecards/[id]` | 4 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/team` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| me | `/dashboard/me/team/[view]` | Page surround and duplicate table frame | 2 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| me | `/dashboard/me/team/recommendations` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| movements | `/dashboard/movements` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| movements | `/dashboard/movements/[view]` | Page shell and two table surrounds; also used by Operations promotion (5 static candidates) | 3 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| operations | `/dashboard/operations/[view]` | Payroll shell and five sections, reporting shell, scheduled-reporting drawer groups (4), notification metadata, recruitment shell (86 static candidates) | 13 | Existing card styles retained in source | See browser results | See regression results | Changes reviewed in source |
| positions | `/dashboard/positions` | 2 static candidates | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| probation | `/dashboard/probation` | No match in static scan | 0 | Existing source | Navigation timed out | See regression results | Source scan; runtime states pending |
| probation | `/dashboard/probation/[view]` | 8 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| probation | `/dashboard/probation/letter-templates` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| settings | `/dashboard/settings` | Two shell states and a security form surround | 3 | Existing card styles retained in source | Layout checks passed at all three widths with fixtures | See regression results | Changes reviewed in source |
| settings | `/dashboard/settings/banks` | Page shell around independent bank cards (1 static candidates) | 1 | Existing card styles retained in source | Layout checks passed at all three widths with fixtures | See bank directory end-to-end results | Changes reviewed in source |
| settings | `/dashboard/settings/default-avatars` | 1 static candidates | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| sms | `/dashboard/sms` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| sms | `/dashboard/sms/[view]` | 2 static candidates | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| smtp | `/dashboard/smtp` | Shares the scheduled-reporting component; drawer fixes counted under Operations (24 static candidates) | 0 | Existing card styles retained in source | Passed at 390 px. Other widths inconclusive | See regression results | Changes reviewed in source |
| structure | `/dashboard/structure` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| structure | `/dashboard/structure/[view]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| team | `/dashboard/team/movements` | 5 static candidates | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| to-do | `/dashboard/to-do` | Page shell around destination cards | 1 | Existing card styles retained in source | Layout checks passed at all three widths with fixtures | See regression results | Changes reviewed in source |
| to-do | `/dashboard/to-do/recommendations` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| forgot-password | `/forgot-password` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| login | `/login` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| me | `/me/attendance` | No match in static scan | 0 | Existing source | Redirected or blocked by fixture | See regression results | Source scan; runtime states pending |
| me | `/me/attendance/[view]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| me | `/me/attendance/correction-requests/[id]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| offline | `/offline` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| onboarding | `/onboarding` | No match in static scan | 0 | Existing source | Redirected or blocked by fixture | See regression results | Source scan; runtime states pending |
| onboarding | `/onboarding/[step]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| onboarding | `/onboarding/[step]/review` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| onboarding | `/onboarding/[step]/tasks` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| onboarding | `/onboarding/dashboard` | No match in static scan | 0 | Existing source | Redirected or blocked by fixture | See regression results | Source scan; runtime states pending |
| privacy | `/privacy` | No match in static scan | 0 | Existing source | Error or unavailable in fixture | See regression results | Source scan; runtime states pending |
| recruitment | `/recruitment/offer` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| register | `/register` | No match in static scan | 0 | Existing source | Loaded, but a heading, overflow, or fixture check did not pass | See regression results | Source scan; runtime states pending |
| reset-password | `/reset-password` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| status | `/status/[code]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| terms | `/terms` | No match in static scan | 0 | Existing source | Error or unavailable in fixture | See regression results | Source scan; runtime states pending |
| verify-email | `/verify-email` | No match in static scan | 0 | Existing source | Layout checks passed at all three widths with fixtures | See regression results | Source scan; runtime states pending |
| verify | `/verify/leave/[token]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |
| verify | `/verify/letter/[token]` | No match in static scan | 0 | Existing source | See browser results | See regression results | Source scan; runtime states pending |

## Layout decisions

- `PageShell` now accepts a plain surface for pages that already have a table frame or independent cards. Its original card surface and standard spacing are still the default. Selected self-service routes use the same plain surface through `SelfServicePage`.
- Keep individual record cards, mobile list rows, step indicators, status badges, validation and warning callouts, collapsible controls, and intentionally bounded scroll regions. For example, department groups pair a distinct heading with a borderless table, and the employee directory table already shares its page frame.
- The separate Expo Android client was included in the JSX nesting scan. Its shared native `Card` uses in Home and location screens are sibling cards or standalone surfaces. Custom native styles and simulator verification require a separate runtime pass.

## Browser and regression results

- Browser navigation attempted **213 of 213 concrete paths**. **97 of 213 (46%)** passed the measured layout checks at all three widths against fixtures. Another 35 passed at one or two widths. The measured checks cover the expected route, visible main heading, horizontal overflow, and crash signals. The existing Playwright sweep also checked round icon tiles when a page rendered.
- The full application acceptance criteria remain partially verified. Dynamic details, role-specific states, dark mode, and flows that require a populated tenant need their own functional checks.
- Browser evidence comes from isolated fixture sessions. Missing headings and navigation timeouts are marked inconclusive for the task where the expected page never rendered. These runs cannot establish whether those observations are pre-existing.
- The broad responsive pass counts are from the build before the last Self-Service and contract detail changes. A targeted run on the final build passed all nine checks for Companies, KPI Library, and Operational Reports at 390, 768, and 1440 px.

- The final production build passed, including TypeScript, static page generation and standalone packaging.
- The focused Vitest run passed all 83 tests in 11 files, including Employees routing and permission checks. The broader suite was interrupted after worker timeouts; it did not establish a full pass.
- The final lint run covered all 38 changed source files and reported no errors. It reported 14 warnings on unchanged lines. Git's whitespace check passed.
- The initial 555-case Playwright suite and 40-case regression suite were shortened after timeouts. Observations from completed checks are included. The payroll tabs and a read-only notification case did not complete successfully in the initial run.
- A wider retry on the final build was inconclusive after the local server stopped responding. The targeted rerun above completed on a fresh server.

## Before and after screenshots

Local before-and-after screenshots for Companies, KPI Library, and Operational Reports are saved under `outputs/ui-audit/card-hierarchy/` in the `before` and `after` folders for 390, 768, and 1440 px. They use isolated fixture data. The evidence directory is ignored by Git.

## Files changed

38 frontend source files were changed, plus this report.

- [page.tsx](../src/app/dashboard/me/location-privacy/page.tsx)
- [page.tsx](../src/app/dashboard/to-do/page.tsx)
- [access-control-activity-view.tsx](../src/components/dashboard/access-control-activity-view.tsx)
- [account-settings-panel.tsx](../src/components/dashboard/account-settings-panel.tsx)
- [bank-directory-management-view.tsx](../src/components/dashboard/bank-directory-management-view.tsx)
- [companies-view.tsx](../src/components/dashboard/companies-view.tsx)
- [contract-workspace-shell.tsx](../src/components/dashboard/contracts/contract-workspace-shell.tsx)
- [employee-contracts-workspace.tsx](../src/components/dashboard/employee-contracts-workspace.tsx)
- [employee-home-dashboard.tsx](../src/components/dashboard/employee-home-dashboard.tsx)
- [employee-profile-page.tsx](../src/components/dashboard/employee-profile-page.tsx)
- [profile-record-section.tsx](../src/components/dashboard/employee-profile/profile-record-section.tsx)
- [employee-register-form.tsx](../src/components/dashboard/employee-register-form.tsx)
- [employee-self-service-view.tsx](../src/components/dashboard/employee-self-service-view.tsx)
- [employment-letters-view.tsx](../src/components/dashboard/employment-letters-view.tsx)
- [field-operations-view.tsx](../src/components/dashboard/field-operations-view.tsx)
- [field-self-view.tsx](../src/components/dashboard/field-self-view.tsx)
- [finance-integrations-view.tsx](../src/components/dashboard/finance-integrations-view.tsx)
- [finance-operations-view.tsx](../src/components/dashboard/finance-operations-view.tsx)
- [finance-self-view.tsx](../src/components/dashboard/finance-self-view.tsx)
- [finance-servicing-view.tsx](../src/components/dashboard/finance-servicing-view.tsx)
- [insights-operations-view.tsx](../src/components/dashboard/insights-operations-view.tsx)
- [kpi-workspace.tsx](../src/components/dashboard/kpi/kpi-workspace.tsx)
- [leave-balance-import-view.tsx](../src/components/dashboard/leave-balance-import-view.tsx)
- [leave-management-view.tsx](../src/components/dashboard/leave-management-view.tsx)
- [leave-policy-editor-sheet.tsx](../src/components/dashboard/leave-policy-editor-sheet.tsx)
- [manager-self-view.tsx](../src/components/dashboard/manager-self-view.tsx)
- [movement-operations-view.tsx](../src/components/dashboard/movement-operations-view.tsx)
- [movement-self-view.tsx](../src/components/dashboard/movement-self-view.tsx)
- [notifications-view.tsx](../src/components/dashboard/notifications-view.tsx)
- [offboarding-view.tsx](../src/components/dashboard/offboarding-view.tsx)
- [onboarding-view.tsx](../src/components/dashboard/onboarding-view.tsx)
- [page-shell.tsx](../src/components/dashboard/page-shell.tsx)
- [payroll-operations-view.tsx](../src/components/dashboard/payroll-operations-view.tsx)
- [recruitment-view.tsx](../src/components/dashboard/recruitment-view.tsx)
- [reports-analytics-view.tsx](../src/components/dashboard/reports-analytics-view.tsx)
- [scheduled-reporting-view.tsx](../src/components/dashboard/scheduled-reporting-view.tsx)
- [self-service-page.tsx](../src/components/dashboard/self-service/self-service-page.tsx)
- [unified-reports-view.tsx](../src/components/dashboard/unified-reports-view.tsx)

## Concrete web route inventory

This union contains 213 stable route paths from the registered navigation, existing end-to-end inventory, and static route files. Parameterized detail pages are listed in the route-file table.

| Route | Browser sweep |
|---|---|
| `/` | Navigation timed out |
| `/auth/reset-password` | Layout checks passed at all three widths with fixtures |
| `/auth/sso/callback` | Layout checks passed at all three widths with fixtures |
| `/change-password` | Layout checks passed at all three widths with fixtures |
| `/dashboard` | Layout checks passed at all three widths with fixtures |
| `/dashboard/access-control` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/access-control/access-credentials` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/access-control/audit-logs` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/access-control/device-command-logs` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/access-control/devices` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/access-control/doors` | Layout checks passed at all three widths with fixtures |
| `/dashboard/access-control/groups` | Layout checks passed at all three widths with fixtures |
| `/dashboard/access-control/hikvision-sync-logs` | Layout checks passed at all three widths with fixtures |
| `/dashboard/access-control/organizations` | Layout checks passed at all three widths with fixtures |
| `/dashboard/access-control/templates` | Layout checks passed at all three widths with fixtures |
| `/dashboard/access-control/week-plans` | Layout checks passed at all three widths with fixtures |
| `/dashboard/activities/team` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/attendance/attendance-history` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/attendance/biometric-access` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/attendance/checkpoints` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/attendance/correction-requests` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/corrections` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/daily-summaries` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/device-sync-logs` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/employee-timetables` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/exemptions` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/geofences` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/holiday-groups` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/holidays` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/mobile-punches` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/policies` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/processing-exceptions` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/recalculation-jobs` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/schedule-preview` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/shift-assignments` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/shift-breaks` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/shift-rotation-groups` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/shift-rotation-rules` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/shift-schedules` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/shifts` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetable-days` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetable-generated-schedules` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetable-holiday-rules` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetable-rotation-rules` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetable-rotations` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetable-shift-rules` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/timetables` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/today` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/attendance/unmatched-logs` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/wifi-networks` | Layout checks passed at all three widths with fixtures |
| `/dashboard/attendance/work-from-home-requests` | Layout checks passed at all three widths with fixtures |
| `/dashboard/branches` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/companies` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/departments` | Layout checks passed at all three widths with fixtures |
| `/dashboard/employees` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/employees/all` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/employees/contracts` | Layout checks passed at all three widths with fixtures |
| `/dashboard/employees/contracts/new` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/employees/inactive` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/employees/invite` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/employees/letters` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/employees/offboarding` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/employees/onboarding` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/employees/profile-change-requests` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/employees/profile-update-approvals` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/employees/registration` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/employees/salary-approvals` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/field` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/field/map` | Layout checks passed at all three widths with fixtures |
| `/dashboard/field/overview` | Layout checks passed at all three widths with fixtures |
| `/dashboard/field/parties` | Layout checks passed at all three widths with fixtures |
| `/dashboard/field/setup` | Layout checks passed at all three widths with fixtures |
| `/dashboard/field/visits` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/finance` | Redirected or blocked by fixture |
| `/dashboard/finance/accounts` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/applications` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/integrations` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/overview` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/payroll` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/products` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/reports` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/servicing` | Layout checks passed at all three widths with fixtures |
| `/dashboard/finance/settings` | Layout checks passed at all three widths with fixtures |
| `/dashboard/forms-feedback` | Layout checks passed at all three widths with fixtures |
| `/dashboard/help` | Layout checks passed at all three widths with fixtures |
| `/dashboard/insights` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/insights/hr` | Layout checks passed at all three widths with fixtures |
| `/dashboard/insights/identity-audit` | Layout checks passed at all three widths with fixtures |
| `/dashboard/insights/management` | Layout checks passed at all three widths with fixtures |
| `/dashboard/insights/manager` | Layout checks passed at all three widths with fixtures |
| `/dashboard/insights/readiness` | Layout checks passed at all three widths with fixtures |
| `/dashboard/insights/sales-field` | Layout checks passed at all three widths with fixtures |
| `/dashboard/kpi` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/kpi/analytics` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/kpi/assignments` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/kpi/evaluation-cycles` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/kpi/evaluation-templates` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/kpi/evaluations` | Layout checks passed at all three widths with fixtures |
| `/dashboard/kpi/periods` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/kpi/reports` | Redirected or blocked by fixture |
| `/dashboard/kpi/reviews` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/kpi/scorecard-templates` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/kpi/scorecards` | Layout checks passed at all three widths with fixtures |
| `/dashboard/kpi/scorecards/new` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/kpi/scoring-policies` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/kpi/templates` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/leave-management` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/leave-management/balance-import` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/leave-management/balances` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/leave-management/business-trips` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/leave-management/holidays` | Passed at 768 px. Other widths inconclusive |
| `/dashboard/leave-management/operations` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/leave-management/payroll-integration` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/leave-management/policies` | Layout checks passed at all three widths with fixtures |
| `/dashboard/leave-management/reports` | Layout checks passed at all three widths with fixtures |
| `/dashboard/leave-management/requests` | Passed at 1440 px. Other widths inconclusive |
| `/dashboard/leave-management/rollover` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/leave-management/statutory` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/leave-management/team-calendar` | Layout checks passed at all three widths with fixtures |
| `/dashboard/leave-management/transactions` | Layout checks passed at all three widths with fixtures |
| `/dashboard/leave-management/types` | Layout checks passed at all three widths with fixtures |
| `/dashboard/leave-management/workflows` | Layout checks passed at all three widths with fixtures |
| `/dashboard/me/activities/today` | Layout checks passed at all three widths with fixtures |
| `/dashboard/me/contracts` | Navigation timed out |
| `/dashboard/me/evaluations` | Navigation timed out |
| `/dashboard/me/field` | Navigation timed out |
| `/dashboard/me/field/follow-ups` | Navigation timed out |
| `/dashboard/me/field/plans` | Navigation timed out |
| `/dashboard/me/field/visits` | Navigation timed out |
| `/dashboard/me/finance` | Navigation timed out |
| `/dashboard/me/finance/applications` | Navigation timed out |
| `/dashboard/me/finance/payroll` | Navigation timed out |
| `/dashboard/me/insights` | Navigation timed out |
| `/dashboard/me/kpi` | Navigation timed out |
| `/dashboard/me/kpi/overview` | Navigation timed out |
| `/dashboard/me/kpi/reports` | Navigation timed out |
| `/dashboard/me/leave` | Navigation timed out |
| `/dashboard/me/leave/balances` | Navigation timed out |
| `/dashboard/me/leave/holidays` | Navigation timed out |
| `/dashboard/me/leave/policies` | Navigation timed out |
| `/dashboard/me/leave/requests` | Navigation timed out |
| `/dashboard/me/location-privacy` | Navigation timed out |
| `/dashboard/me/movements` | Navigation timed out |
| `/dashboard/me/offboarding` | Navigation timed out |
| `/dashboard/me/onboarding` | Navigation timed out |
| `/dashboard/me/organization` | Navigation timed out |
| `/dashboard/me/payroll` | Navigation timed out |
| `/dashboard/me/probation` | Navigation timed out |
| `/dashboard/me/profile` | Navigation timed out |
| `/dashboard/me/promotion` | Navigation timed out |
| `/dashboard/me/requests` | Navigation timed out |
| `/dashboard/me/requests/actions` | Navigation timed out |
| `/dashboard/me/requests/documents` | Navigation timed out |
| `/dashboard/me/requests/profile-changes` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/requests/resignation` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/requests/timeline` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/scorecards` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/me/team` | Navigation timed out |
| `/dashboard/me/team/actions` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/team/activity-summary` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/team/attendance` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/team/members` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/team/overview` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/me/team/recommendations` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/movements` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/movements/cases` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/movements/operations` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/movements/overview` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/movements/settings` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/operations/notifications` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/operations/payroll` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/operations/recruitment` | Navigation timed out |
| `/dashboard/operations/reports` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/operations/scheduled-reporting` | Navigation timed out |
| `/dashboard/permissions` | Navigation timed out |
| `/dashboard/positions` | Navigation timed out |
| `/dashboard/probation` | Navigation timed out |
| `/dashboard/probation/cases` | Navigation timed out |
| `/dashboard/probation/letter-templates` | Layout checks passed at all three widths with fixtures |
| `/dashboard/probation/overview` | Layout checks passed at all three widths with fixtures |
| `/dashboard/probation/policies` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/probation/team` | Layout checks passed at all three widths with fixtures |
| `/dashboard/roles` | Layout checks passed at all three widths with fixtures |
| `/dashboard/settings` | Layout checks passed at all three widths with fixtures |
| `/dashboard/settings/banks` | Layout checks passed at all three widths with fixtures |
| `/dashboard/settings/default-avatars` | Layout checks passed at all three widths with fixtures |
| `/dashboard/sms` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/sms/logs` | Layout checks passed at all three widths with fixtures |
| `/dashboard/sms/overview` | Layout checks passed at all three widths with fixtures |
| `/dashboard/sms/platform` | Layout checks passed at all three widths with fixtures |
| `/dashboard/sms/registry` | Layout checks passed at all three widths with fixtures |
| `/dashboard/smtp` | Passed at 390 px. Other widths inconclusive |
| `/dashboard/structure` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/dashboard/structure/cost-centers` | Layout checks passed at all three widths with fixtures |
| `/dashboard/structure/grades` | Layout checks passed at all three widths with fixtures |
| `/dashboard/structure/numbering` | Layout checks passed at all three widths with fixtures |
| `/dashboard/team/movements` | Layout checks passed at all three widths with fixtures |
| `/dashboard/to-do` | Layout checks passed at all three widths with fixtures |
| `/dashboard/to-do/recommendations` | Layout checks passed at all three widths with fixtures |
| `/dashboard/users` | Layout checks passed at all three widths with fixtures |
| `/forgot-password` | Layout checks passed at all three widths with fixtures |
| `/login` | Layout checks passed at all three widths with fixtures |
| `/me/attendance` | Redirected or blocked by fixture |
| `/offline` | Layout checks passed at all three widths with fixtures |
| `/onboarding` | Redirected or blocked by fixture |
| `/onboarding/dashboard` | Redirected or blocked by fixture |
| `/privacy` | Error or unavailable in fixture |
| `/recruitment/offer` | Layout checks passed at all three widths with fixtures |
| `/register` | Loaded, but a heading, overflow, or fixture check did not pass |
| `/reset-password` | Layout checks passed at all three widths with fixtures |
| `/terms` | Error or unavailable in fixture |
| `/verify-email` | Layout checks passed at all three widths with fixtures |
