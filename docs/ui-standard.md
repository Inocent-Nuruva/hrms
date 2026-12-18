# HRMS UI standard

The Employees module (`/dashboard/employees/*`), `/dashboard/me/profile` and the
self-service pages are the reference for every page in the app. This file lists
the shared parts that implement that standard. Use them; do not restyle a page
by hand.

## Page frame

| Need | Use | File |
|---|---|---|
| Page card, full content width | `PageShell` | `components/dashboard/page-shell.tsx` |
| Title, description, icon, count tiles, actions | `PageShellHeader` (inside the shell) or `PageHeader` (inside a section) | `page-shell.tsx`, `components/ui/page-header.tsx` |
| In-page tabs | `PageShellTabs` (underline tabs, arrow keys) | `page-shell.tsx` |
| Padded body | `PageShellBody` (`flush` for edge-to-edge tables) | `page-shell.tsx` |
| Self-service page (`/dashboard/me/*`) | `SelfServicePage`, `SelfServiceStack` | `components/dashboard/self-service/self-service-page.tsx` |
| Module menu under the site header | `DashboardSectionTabs` in the route `layout.tsx`, groups from `lib/dashboard-sections.ts` | `components/dashboard/dashboard-section-tabs.tsx` |

Rules:

- Content fills 100% of the content area. No `max-w-*` / `mx-auto` page wrappers.
  Narrow widths are allowed only for a form column or a reading column inside the
  page (`max-w-2xl` etc. on that element, not on the page).
- Spacing: 16px top / side padding on phones, 24px from `sm` up (this is what
  `PageShell*` already does). Sections inside a body are separated by `gap-6`
  (or `gap-8` for long profile-style stacks).
- One `h1` per page (from the header). Section titles are `h2`/`h3`.
- No full-bleed hero banners on workspace pages.

## Icons

`IconBadge` (`components/ui/icon-badge.tsx`) is the only icon container with a
background. It is always round (`rounded-full`).

| size | box | icon | typical use |
|---|---|---|---|
| xs | 24 | 12 | timeline dots, inline list markers |
| sm | 32 | 16 | drawer headers, list rows |
| md | 40 | 20 | stat / summary cards, section headers, page header |
| lg | 48 | 24 | self-service / profile page headers |
| xl | 56 | 28 | landing tiles |
| empty | 64 | 32 | empty, error and access-denied states |

Tones: `primary` (default), `muted`, `neutral`, `success`, `warning`, `danger`,
`info`, `violet`. For a class-name map use `iconBadgeClassName(size, tone)`.

Not round on purpose: icon-only **buttons** (refresh, edit, delete, filter,
pagination), checkboxes, badges, photo/avatar upload frames, brand logo tiles
(bank logos, the company monogram on public verification pages).

## Drawers and dialogs

`AppDrawer` (`components/ui/app-drawer.tsx`) for every add / edit / view /
approve / reject / configure surface. Sizes: `sm` 30rem, `md` 38rem (default),
`lg` 68rem, `full`. Full width on phones. Fixed header (with `icon`), scrolling
body, fixed `footer` for actions. Pass `busy` while submitting and `dirty` when
the form has unsaved changes.

`fluentForm` / `fluentPrompt` (`components/ui/fluent-dialog-service.tsx`) render
inside the drawer automatically.

Stay centred (exceptions): yes/no and destructive confirmations
(`fluentConfirm`, `AlertDialog`), the contract-dialogs confirm, the full-screen
onboarding employee workspace.

## Tables and lists

- `ResizableTable` (`components/ui/resizable-table.tsx`) — the Employees table:
  resizable columns, phone card layout, standard row height and cell padding.
- `DataTable` (`components/data-table.tsx`) — the generic resource tables.
- Wrap wide tables in `TableScrollContainer` (`components/common/table-scroll-container.tsx`)
  so they scroll inside the card, never the page.

### Full-height list pages (Access Control, Attendance)

Header, one toolbar row, then a table that fills the rest of the screen:

- `PageShell spacing="tight"` (`"tight-top"` where the layout leaves no gap above) and
  `PageShellHeader dense`. Show stats only when they break the total down.
- `PageShellToolbar` (`components/dashboard/page-shell-toolbar.tsx`): search,
  `filters` (`PageShellField`s in a popover), `activeFilters` (removable chips),
  `summary` (count), `actions` and `onRefresh`. Actions are data, not JSX, so
  they can move into the ⋯ menu; `showFrom` sets the smallest toolbar width
  that still shows the button and `menuOnly` keeps it in the menu. Filters that
  load only on request add `onApplyFilters` and `onResetFilters`.
  - `items` turns an action into a dropdown (in ⋯ its items show under its
    label); `busy` swaps the icon for a spinner and disables it.
  - `hideFrom` drops an action from a width up and `collapse: "hide"` keeps it
    out of ⋯ below `showFrom`, so a set of buttons can turn into one dropdown
    (Daily Attendance: Rebuild/Process today → "Today ▾" → ⋯ on phones).
  - `appearance="field"` gives every control the input look (32px, 1px light
    grey border, 2px radius, white, brand border on hover/focus/open), shows the
    filter count as "Filters · 1" and wraps whole groups instead of cutting the
    count short. `inlineFilterChips` puts the chips beside Filters (below it on
    phones). Only Daily Attendance uses both so far.
- `ResizableTable fillHeight pinFirstColumn showToolbar={false}`. Phones keep
  cards and page scroll.
- Widths follow the content area, so an open sidebar counts as a smaller screen.
- Attendance pages take their table settings from `ATTENDANCE_TABLE_PROPS` and
  show clickable status counts with `AttendanceStatusCounters`, between the
  header and the toolbar (`attendance-ops-ui.tsx`).
- The main action is in the header. Forms open in an `AppDrawer` instead of
  pushing the list down.
- `e2e/access-control-responsive.spec.ts` and `e2e/attendance-responsive.spec.ts`
  keep header + toolbar under 30% of the screen height.

## States and records (profile kit)

`components/dashboard/employee-profile/profile-kit.tsx`:
`RecordStatusTag` / `recordStatusTone` (status badges), `ProfileStatGrid`
(stat cards), `RecordFilterChips`, `ProfileInfoCard`, `ProfileNotice`,
`ProfileLoadingState`, `ProfileErrorState`, `StepTimeline`.

## Navigation and permissions

- Sidebar: `components/app-sidebar.tsx`. Module menus: `lib/dashboard-sections.ts`.
- Visibility is filtered by `canSeeDashboardPage` (`lib/forbidden-routes.ts`) and
  `canShowKpiNavigationRoute` (`lib/dashboard-nav.ts`) using the actor's effective
  permissions. Do not hard-code role names in components.
- Hiding a menu item is not security: route layouts check access again, and the
  backend enforces permissions and company scope on every endpoint.
