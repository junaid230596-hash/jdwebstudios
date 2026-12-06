# JD Central enterprise UI/UX redesign: implementation report

Scope: frontend only (`apps/central-admin`, `apps/client-portal`). No changes to `apps/api`, `database/`, API routes, auth, permissions, env vars, `vercel.json` or `_headers`. The public company website is untouched. File list: `docs/REDESIGN_FILES_CHANGED.txt` (M = modified, A = added).

## What was built
- **Design system** (`src/index.css`): light and dark tokens as CSS variables (plum #251044, amber #F2B84B, light #F7F8FC, dark #171421), Inter, 12px cards, 4px spacing scale, 44px minimum tap targets, focus rings, reduced-motion support, print rules kept.
- **Components** (`src/ui.tsx`, `src/components/`): Card, Stat (KPI), Badge, Alert, Field, PageHeader, Breadcrumbs, Tabs, Skeleton, EmptyState, ErrorState, Menu, Modal (focus trap, bottom sheet on phones), ConfirmDialog, Toasts, AuthShell, inline icon set (no new dependency), ThemeProvider/ThemeMenu, `useMediaQuery`.
- **Shell** (`src/Shell.tsx`, `src/nav.ts`): collapsible sidebar (250px / 72px, tooltips when collapsed, expandable groups, state persisted), mobile slide-out drawer, bottom tab bar, header with breadcrumbs, theme switcher (Light / Dark / Match system) and account menu, skip link. Every nav entry keeps its original permission check; groups with nothing visible are hidden.
- **Themes**: persisted in `localStorage` (`jd.theme`); applied before first paint by `public/theme-init.js` (an external file, because the production CSP forbids inline scripts), so there is no flash.
- **Pages**: Login and Reset (new layout), Dashboard (real data only, with loading, empty and error states), Leads (table on tablet and desktop, cards on phones), More (grouped from the same nav definition). All other admin pages and the client portal moved to the semantic tokens, so both themes apply everywhere.
- **Client portal**: theme provider, new header with theme switcher, icon bottom nav. Page layouts otherwise unchanged.

## Also done in the final pass
- **Confirmations:** all 20 native `confirm()` calls now use an in-app dialog (`ask()` + `ConfirmDialog`: focus trap, Escape, danger styling for delete/revoke/block, bottom sheet on phones). `tests/e2e` steps that accepted a native dialog now click the dialog's Confirm button.
- **Module polish:** page titles and headers use the shared `PageHeader`; Clients, Projects and Departments use hover list rows and empty states; project rows show a progress bar computed from the real task counts.
- **Sidebar tooltips** are fixed-position so the scrolling nav cannot clip them.

## Not done / limits
- Notifications and global search are not in the existing API, so they were not added.
- Individual module screens (Finance tables, Departments detail, Recruitment and others) got the new look through the design tokens and shared headers, not bespoke layouts.
- Toasts exist (`useToast`) but no existing flow uses them yet; existing pages show their own inline success and error messages.
- Client portal: shell, theme and tokens only; page layouts unchanged.

## Intentional behaviour changes (tests updated)
- On phones, "Sign out" is in the account menu and the drawer rather than a header button (`journey.py`).
- Confirmations are in-app dialogs instead of browser dialogs (`journey.py`, `hq-modules.py`, `lm_browser.py`).

## Test results (final code)
- API: 27 files / 233 tests passed, 5 skipped (same as the original; no backend files changed).
- E2E journey 16/16, HQ modules 9/9, Lead Manager browser test 135/135, no CSP violations or browser errors. Lint and frontend unit tests: none exist in the repo.
- One earlier Lead Manager run had a single failure in a timing-sensitive portal export check that passed on re-run; the original passed in its single run.

## Running locally
```
npm ci
npm run dev:api       # needs DATABASE_URL, see docs/OPERATIONS.md
npm run dev:admin     # http://localhost:5174 (proxies /api to :4000)
npm run dev:portal    # http://localhost:5175
npm run build         # builds everything
```
