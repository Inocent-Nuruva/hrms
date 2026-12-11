import { readFileSync, mkdirSync, appendFileSync } from "node:fs"
import path from "node:path"
import { expect, test, type Page } from "@playwright/test"

import { installDashboardFixture } from "./helpers/dashboard-fixture"

// UI-standard sweep: every registered menu route, against a mocked API that
// returns empty collections, at phone / tablet / desktop widths. Checks the
// rules in docs/ui-standard.md that can be measured in the DOM:
//   - no page-level or content-pane horizontal overflow
//   - exactly one h1
//   - every icon tile with a background is round
//   - no crash / error boundary
// Results: outputs/ui-audit/ui-standard-sweep.jsonl (one line per page+width)
// Screenshots: test-results/ui-sweep/<width>/<route>.png
//
// Run: npm run build && PLAYWRIGHT_SERVER_MODE=production npx playwright test e2e/ui-standard-sweep.spec.ts
// Narrow it with SWEEP_FILTER=/dashboard/leave and SWEEP_WIDTHS=390,1440.

test.use({ video: "off", trace: "off" })

const root = path.join(__dirname, "..")
const outFile = path.join(root, "outputs/ui-audit/ui-standard-sweep.jsonl")

function registeredRoutes() {
  const sources = ["src/lib/dashboard-sections.ts", "src/components/app-sidebar.tsx"].map((file) =>
    readFileSync(path.join(root, file), "utf8"),
  )
  const urls = new Set<string>()
  for (const source of sources) for (const match of source.matchAll(/url:\s*"([^"]+)"/g)) urls.add(match[1].split(/[?#]/)[0])
  const filter = process.env.SWEEP_FILTER
  return Array.from(urls)
    .filter((url) => url.startsWith("/dashboard"))
    .filter((url) => !filter || url.startsWith(filter))
    .sort()
}

function allGrants() {
  const source = readFileSync(path.join(root, "src/lib/dashboard-permissions.ts"), "utf8")
  return Array.from(new Set(Array.from(source.matchAll(/"([a-z_]+:[a-z0-9_-]+)"/g), (match) => match[1])))
}

const widths = (process.env.SWEEP_WIDTHS ?? "390,768,1440").split(",").map(Number)
const routes = registeredRoutes()
const emptyArrayEndpoints = new Set([
  "/api/hr/development/scope",
  "/api/hr/engagement/budget-options",
  "/api/hr/engagement/budgets",
  "/api/hr/engagement/campaigns",
  "/api/hr/engagement/categories",
  "/api/hr/kpi/achievements/pending",
  "/api/hr/kpi/assignments",
  "/api/hr/kpi/definitions",
  "/api/hr/kpi/evaluations",
  "/api/hr/kpi/evaluations/cycles",
  "/api/hr/kpi/evaluations/me",
  "/api/hr/kpi/evaluations/templates",
  "/api/hr/kpi/me/achievements",
  "/api/hr/kpi/me/assignments",
  "/api/hr/kpi/periods",
  "/api/hr/kpi/proposals",
  "/api/hr/kpi/scorecard-templates",
  "/api/hr/kpi/scorecards",
  "/api/hr/kpi/scorecards/me",
  "/api/hr/kpi/scoring-policies",
  "/api/hr/kpi/templates",
  "/api/leave/operations/backfill/batches",
  "/api/leave/rollover/runs",
  "/api/leave/statutory/rule-sets",
  "/api/offboarding/retirement/policies",
  "/api/offboarding/retirement/upcoming",
  "/api/payroll/activation/enrollments",
  "/api/payroll/activation/periods",
  "/api/payroll/deduction-categories",
  "/api/payroll/employee-deductions",
  "/api/payroll/enrollments/approvals/mine",
  "/api/payroll/final-settlement-policies",
  "/api/payroll/final-settlements",
  "/api/payroll/final-settlements/cases",
  "/api/payroll/setup/calendars",
])

async function mockApi(page: Page) {
  const user = await installDashboardFixture(page, "company", allGrants(), false)
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    const p = url.pathname
    let json: unknown = { data: [], items: [], total: 0, meta: { total: 0 } }
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(p)) json = { ...user, data: user }
    else if (emptyArrayEndpoints.has(p)) json = []
    else if (["/api/hr/engagement/cases", "/api/hr/engagement/my-cases"].includes(p)) {
      json = { rows: [], total: 0, summary: [], viewer: { employeeId: null, companyMembershipId: null } }
    } else if (p === "/api/hr/development/overview") json = { companies: [] }
    else if (p === "/api/hr/kpi/analytics/historical-definitions") json = { rows: [], limit: 100, refreshedAt: new Date().toISOString() }
    else if (p === "/api/hr/kpi/analytics/subjects") json = { employees: [], managers: [], limit: 100, refreshedAt: new Date().toISOString() }
    else if (["/api/hr/kpi/analytics/scorecards", "/api/hr/kpi/analytics/team"].includes(p)) {
      json = { rows: [], total: 0, page: 1, limit: 10, refreshedAt: new Date().toISOString() }
    } else if (p === "/api/hr/kpi/workflow/guidance") {
      json = { stages: [], actions: [], records: [], updatedAt: new Date().toISOString() }
    }
    else if (p === "/api/hr/kpi/evaluations/dashboard") {
      json = { total: 0, finalized: 0, pendingSelf: 0, pendingManager: 0, pendingHr: 0, activeCycles: 0, overdue: 0, ratingDistribution: {}, completionPercent: 0 }
    } else if (p === "/api/leave/operations/readiness") {
      json = { generated_at: new Date().toISOString(), findings: [], blocked_features: [], summary: { ok: 0, warning: 0, blocker: 0 } }
    } else if (p === "/api/leave/statutory/settings") json = { default_jurisdiction_code: null, branches: [] }
    else if (p === "/api/payroll/final-settlements/filter-options") json = { branches: [], departments: [], periods: [] }
    else if (p === "/api/payroll/setup/status") json = { complete: false, target_date: new Date().toISOString().slice(0, 10), completed_steps: 0, steps: [] }
    else if (/\/(summary|overview|stats|statistics|dashboard|settings|current|config|configuration)$/.test(p)) json = {}
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(json) })
  })
}

type Finding = {
  route: string
  width: number
  finalUrl: string
  h1Count: number
  pageOverflow: number
  paneOverflow: number
  squareIcons: string[]
  crashed: boolean
}

async function audit(page: Page): Promise<Omit<Finding, "route" | "width" | "finalUrl">> {
  return page.evaluate(() => {
    const doc = document.scrollingElement ?? document.documentElement
    const pageOverflow = Math.max(0, doc.scrollWidth - window.innerWidth)
    const pane = document.querySelector("main") as HTMLElement | null
    const paneOverflow = pane ? Math.max(0, pane.scrollWidth - pane.clientWidth) : 0
    const h1Count = Array.from(document.querySelectorAll("h1")).filter((el) => (el as HTMLElement).offsetParent !== null).length
    const squareIcons: string[] = []
    for (const el of Array.from(document.querySelectorAll("main span, main div"))) {
      const node = el as HTMLElement
      if (node.closest("button, a, [role=button], [role=checkbox], label, [data-slot=avatar]")) continue
      const rect = node.getBoundingClientRect()
      if (rect.width < 20 || rect.width > 72 || Math.abs(rect.width - rect.height) > 1) continue
      if (node.children.length !== 1 || node.children[0].tagName.toLowerCase() !== "svg") continue
      if ((node.textContent ?? "").trim()) continue
      const style = getComputedStyle(node)
      const bg = style.backgroundColor
      if (!bg || bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg)) continue
      const radius = parseFloat(style.borderTopLeftRadius)
      if (radius + 0.5 < rect.width / 2) squareIcons.push(`${Math.round(rect.width)}px r${radius} ${node.className.toString().slice(0, 80)}`)
    }
    const text = document.body.innerText
    const crashed = /Something went wrong|Application error|Unhandled Runtime Error|couldn.t display this dashboard view/i.test(text)
    return { h1Count, pageOverflow, paneOverflow, squareIcons, crashed }
  })
}

test.beforeAll(() => mkdirSync(path.dirname(outFile), { recursive: true }))

for (const width of widths) {
  test.describe(`${width}px`, { tag: "@ui-sweep" }, () => {
    test.use({ viewport: { width, height: width < 600 ? 844 : 900 } })
    for (const route of routes) {
      test(route, async ({ page }) => {
        const pageErrors: string[] = []
        page.on("pageerror", (error) => pageErrors.push(error.message))
        page.on("console", (message) => {
          if (message.type() === "error" && /(?:TypeError|ReferenceError|RangeError):/.test(message.text())) pageErrors.push(message.text())
        })
        await mockApi(page)
        await page.goto(route, { waitUntil: "domcontentloaded" })
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined)
        await page.locator("h1:visible").first().waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined)
        const result = await audit(page)
        const finding: Finding = { route, width, finalUrl: new URL(page.url()).pathname, ...result }
        appendFileSync(outFile, `${JSON.stringify(finding)}\n`)
        await page.screenshot({
          path: path.join(root, "test-results/ui-sweep", String(width), `${route.replace(/^\/|\//g, "_") || "root"}.png`),
          fullPage: false,
        })
        expect.soft(result.crashed, `page crashed${pageErrors.length ? ` (${pageErrors.join("; ")})` : ""}`).toBe(false)
        expect.soft(result.pageOverflow, "page scrolls sideways").toBeLessThanOrEqual(1)
        expect.soft(result.paneOverflow, "content pane clips sideways").toBeLessThanOrEqual(1)
        expect.soft(result.squareIcons, "non-round icon tiles").toEqual([])
        expect.soft(result.h1Count, "h1 count").toBe(1)
      })
    }
  })
}
