# ESS Onboarding Portal

Production starter for the Employee Self-Service onboarding portal.

## Stack

- Next.js 16 (Pages Router for portal screens)
- React 19 + TypeScript
- CSS in `src/styles/globals.css`

## Onboarding regression checks

Run `npx playwright install chromium` once, then
`npx playwright test e2e/onboarding-workspace.spec.ts`. The suite uses isolated
API fixtures, not real employee records or credentials. It verifies joining-tab
navigation, desktop/mobile readiness, search and ownership filters, recovery from
API errors, activation permissions, activation rejection/retry, retained list
filters, focused tabs, and handoff-note retry without losing drafts. It does not
replace authenticated UAT acceptance testing against the deployed backend.

`PLAYWRIGHT_BASE_URL` selects the frontend under test. When using an installed
local Chromium instead of the Playwright download, set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` (or its actual path).
Do not run a production build while the test server is serving the same `.next`
directory. Frontend CI builds the standalone production server before running this
suite, avoiding cold development-compilation timeouts. To use the same mode locally,
run `npm run build`, copy `public` and `.next/static` into `.next/standalone/` and
`.next/standalone/.next/` respectively, then set `PLAYWRIGHT_SERVER_MODE=production`
when running Playwright. CI requires this suite to pass before deployment; failures
retain browser traces and screenshots for seven days.

`node scripts/browser-shards.cjs verify` checks that the two regression shards,
the responsive sweep, and the database-fixture suite account for every discovered
browser test. Run the fixture suite with `node scripts/browser-shards.cjs run fixtures`
against a disposable frontend and PostgreSQL-backed API with the synthetic accounts
and records required by the selected specs. The regular CI shards use mocked APIs.
Run the independent responsive audit with `node scripts/browser-shards.cjs run sweep`.

## Employee onboarding workspace

Requests open in a full-screen Fluent UI sheet with Overview, Employee details, Payroll &
contract, Tasks & documents, and Activity tabs. Mandatory blockers are grouped by
responsible team, with completed work collapsed and optional work separate. The
readiness panel refreshes on focus and every 30 seconds; activation requires a
confirmation and the existing server-side checks. Returning to the overview keeps
its mounted search and filters. Request and tab context are reflected in the URL.
The overview uses compact employee rows with progress and the next responsible
action. Filters search all loaded requests; grouped results render 25 employees
per page, and changing filters returns to the first page.

Focused payroll, salary and handoff drawers retain failed-save drafts while open
and warn before discarding. Drafts are not persisted in browser storage. Review
decisions and payroll edits use version checks; reload and review the latest
record after a conflict. Blank private payroll identifiers preserve stored values,
never the masked values returned by the API.

Handoff notes default to internal. Employee-visible messages are an explicit
choice, and the employee endpoint never returns internal notes. Backend migration
`1795100000000-AddOnboardingWorkspaceCollaboration` must run before deploying the
workspace collaboration endpoints. See the backend onboarding contract document
for access rules and notification behavior.

## Project structure

```text
src/
  components/
    common/
    auth/
    layout/
  pages/
    _app.tsx
    login.tsx
    change-password.tsx
    dashboard.tsx
    onboarding/
      index.tsx
      [step].tsx
  hooks/
  services/
  types/
  utils/
  styles/
  App.tsx
```

## Environment

Copy `.env.example` to `.env.local` and set:

```env
# Point directly at the backend API.
NEXT_PUBLIC_API_BASE_URL=http://192.168.1.30:9999

# Local backend example:
# NEXT_PUBLIC_API_BASE_URL=http://localhost:8888
```

## API integration points

Auth API methods are centralized in:

- `src/services/api.ts`
- `src/services/authService.ts`

Replace endpoint contracts there as soon as backend APIs are provided.

## Scripts

```bash
npm run dev
npm run lint
npm run build
```

## Deployment architecture

The existing release model is retained for both environments:

```text
GitHub Actions artifact
  -> /opt/apps/hrms-v2/{prod|uat}/frontend/releases/<commit-sha>
  -> atomic current symlink
  -> PM2 startOrReload using shared/ecosystem.config.js
  -> local readiness and asset checks
```

Runtime configuration is held outside releases in `shared/.env`. Logs are in `shared/logs`, and only the configured number of immutable releases is retained. A failed application deployment invokes the existing rollback logic.

Every release artifact contains the complete `deploy/hrms-frontend` bundle. After deployment, the setup script, production edge helper, and Nginx template are available under `$BASE_DIR/current/deploy/hrms-frontend`; staging fails if any required deployment file is missing.

Environment behavior:

| Environment | Trigger | GitHub environment | Directory | Local port | Edge automation |
| --- | --- | --- | --- | --- | --- |
| UAT | Push to `uat`, or manual UAT dispatch | `hrms-frontend-uat` | `/opt/apps/hrms-v2/uat/frontend` | `9990` | None |
| Production | Manual production dispatch from `master` | `hrms-frontend-production` | `/opt/apps/hrms-v2/prod/frontend` | `8880` | Nginx and Certbot |

Production is selected by the workflow input and cross-checked against `APP_ENV=production`; the Nginx/SSL step requires both values. UAT never invokes the edge helper and continues to use port `9990` unchanged.

Production traffic is:

```text
https://hrms.alliance.co.tz
  -> Ubuntu Nginx on ports 80/443
  -> http://127.0.0.1:8880
  -> PM2-managed Next.js production process
```

The repository template is `deploy/hrms-frontend/nginx/hrms.alliance.co.tz.conf`. Certbot adds the HTTPS server configuration and HTTP-to-HTTPS redirect to the installed copy.

## GitHub environment configuration

Keep the existing environment-scoped variables. The following values are significant:

| Setting | UAT | Production |
| --- | --- | --- |
| `APP_ENV` | `uat` | `production` |
| `APP_PORT` | `9990` | `8880` |
| `BASE_DIR` | `/opt/apps/hrms-v2/uat/frontend` | `/opt/apps/hrms-v2/prod/frontend` |
| `PM2_APP_NAME` | Existing UAT name | Existing production name |
| `APP_HOST` | Existing value | Existing value |
| `HEALTH_PATH` | `/api/health/ready` | `/api/health/ready` |

Add these only to the `hrms-frontend-production` GitHub environment:

- Secret `SSL_EMAIL`: Let's Encrypt registration and expiry-notification email. It is passed to the root helper over standard input and is not committed or placed in a command argument.
- Variable `FRONTEND_PUBLIC_IP`: public IPv4 or IPv6 address to which `hrms.alliance.co.tz` must resolve before initial certificate issuance.
- Variable `REQUIRE_SSL`: `false` by default. Set to `true` only when DNS, NAT, and firewall readiness must be a hard deployment requirement.

`DEPLOY_PUBLIC_URL` may remain the existing environment-scoped value. A temporary production public-route failure no longer rolls back an otherwise healthy PM2 release before the edge step can repair Nginx. UAT public validation remains strict.

## One-time Ubuntu setup

Run the setup script from the deployed production release once as root, and rerun it after changing the committed edge helper or Nginx template. No server-side Git checkout or pull is required:

```bash
DEPLOY_USER=hrms-deploy \
  APP_ROOT=/opt/apps/hrms-v2 \
  bash /opt/apps/hrms-v2/prod/frontend/current/deploy/hrms-frontend/server-setup.sh
```

The setup is idempotent and:

- installs `nginx`, `certbot`, `python3-certbot-nginx`, `openssl`, `sudo`, and the existing deployment prerequisites through `apt`;
- installs the helper as root-owned `/usr/local/sbin/hrms-frontend-edge`;
- installs the root-owned template under `/usr/local/share/hrms-frontend/nginx/`;
- validates and installs `/etc/sudoers.d/hrms-frontend-edge`;
- preserves the existing `releases/current/shared` application layout.

The deployment user is deliberately not added to `sudo` or `wheel`. Its passwordless sudo permission is restricted to these exact root-owned helper actions:

```text
/usr/local/sbin/hrms-frontend-edge configure false
/usr/local/sbin/hrms-frontend-edge configure true
/usr/local/sbin/hrms-frontend-edge preflight false
/usr/local/sbin/hrms-frontend-edge status false
```

The helper has fixed domain, port, template, and target paths, so workflow input cannot be used to run arbitrary root commands.
The production workflow compares the installed root-owned files with the checked-out versions and stops with a bootstrap instruction if they are stale.

## DNS and network prerequisites

Before initial certificate issuance:

1. Create/update the public A or AAAA record for `hrms.alliance.co.tz` so it matches `FRONTEND_PUBLIC_IP`.
2. Route inbound TCP ports `80` and `443` through any cloud firewall, host firewall, router, or NAT device to this Ubuntu server.
3. Confirm the production app is healthy at `http://127.0.0.1:8880/api/health/ready`.
4. Run the Production deployment preflight workflow, then manually dispatch the Production deployment from `master`.

The first eligible production deployment creates `/etc/nginx/sites-available/hrms.alliance.co.tz`, enables only that site, validates Nginx, and attempts certificate issuance. Existing unrelated Nginx sites are not changed or removed.

## Safety, retries, and rollback

- The production frontend must pass its local readiness check before Nginx changes.
- The helper backs up an existing HRMS site, runs `nginx -t`, and reloads only after validation succeeds.
- A failed Nginx or local reverse-proxy validation restores the previous HRMS site configuration.
- A valid existing certificate is reused. Certbot is invoked only when a certificate/configuration install is needed.
- Before a first certificate request, DNS must resolve to `FRONTEND_PUBLIC_IP`. A failed server-to-public-IP probe is treated as a possible NAT-loopback limitation; Certbot performs the authoritative external HTTP validation, and failed Certbot attempts are rate-limited locally for six hours.
- If Certbot fails, the last working SSL site is restored when available; on a first install the working HTTP proxy remains available.
- DNS/network/SSL failures are warnings when `REQUIRE_SSL=false` and fail the edge step when `REQUIRE_SSL=true`. They do not roll back the already healthy PM2 release.
- `certbot.timer` is enabled and checked after successful SSL configuration. Each production deployment reports PM2, port `8880`, Nginx validation/service, certificate, and local HTTPS health status; a separate GitHub-hosted job then verifies the domain externally.

To inspect production state on the server:

```bash
sudo /usr/local/sbin/hrms-frontend-edge status false
sudo nginx -t
systemctl status nginx certbot.timer
sudo certbot certificates
```
