import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

/** Set to a folder to save a screenshot of every page and size. */
const SHOTS = process.env.ACCESS_CONTROL_SHOTS

const grants = [
  "attendance_devices", "access_groups", "access_organizations", "access_schedule_templates", "access_week_plans",
  "access_doors", "employee_access_credentials", "employee_device_assignments", "access_audit_logs",
  "device_command_logs", "hikvision_sync_logs", "access_control_sync", "attendance_logs", "users", "company_users", "roles", "permissions", "employees", "branches",
].flatMap((name) => ["read", "create", "update", "delete", "execute"].map((action) => `${name}:${action}`))

const many = <T,>(make: (index: number) => T) => Array.from({ length: 30 }, (_, index) => make(index + 1))
const at = "2026-12-03T08:00:00.000Z"
const device = (id: number) => ({
  id, device_name: `Main gate reader ${id}`, device_code: `GATE-${id}`, status: "ACTIVE", connection_health: id % 4 ? "ONLINE" : "OFFLINE",
  vendor_name: "Hikvision", integration_type: "hikvision", ip_address: `192.0.2.${id}`, device_model: "DS-K1T", branch_id: 3, protocol: "http", port: 80, last_sync_at: at,
})

const lists: [RegExp, unknown[]][] = [
  [/\/devices\/1\/employees$|\/attendance-devices\/1\/employees$/, many((id) => ({ id, employee_id: id % 5 ? id : null, employee_name: `Device Employee ${id}`, employee_no: `${100 + id}`, sync_status: "SYNCED", created_at: at }))],
  [/\/(groups|organizations)\/1\/(doors|devices|employees)$/, many((id) => ({ id, door_id: id, device_id: id, employee_id: id, door_no: id, door_name: `Door ${id}`, device_name: `Reader ${id}`, employee_name: `Person ${id}`, employee_no: `${id}`, status: "ACTIVE" }))],
  [/\/attendance-devices$|\/attendance\/devices$/, many(device)],
  [/access-control\/groups$/, many((id) => ({ id, group_name: `Reception staff ${id}`, group_code: `G-${id}`, status: "ACTIVE", device_id: 1, branch_id: 3, created_at: at, updated_at: at }))],
  [/access-control\/organizations$/, many((id) => ({ id, org_name: `Head office ${id}`, org_code: `O-${id}`, status: "ACTIVE", description: "Main site", device_id: 1, created_at: at, updated_at: at }))],
  [/access-control\/doors$/, many((id) => ({ id, device_id: 1, door_no: id, door_name: `Lobby door ${id}`, sync_status: "SYNCED" }))],
  [/template/, many((id) => ({ id, template_name: `Office hours ${id}`, hikvision_template_no: id, status: "ACTIVE", schedule_type: "DOOR", description: "Weekdays", device_id: 1, branch_id: 3, company_id: 17, created_at: at, updated_at: at }))],
  [/week-plan/, many((id) => ({ id, plan_name: `Week plan ${id}`, hikvision_plan_no: id, enable: id % 3 > 0, device_id: 1, company_id: 17, created_at: at, updated_at: at }))],
  [/credentials$/, many((id) => ({ id, device_id: 1, scoped_device_id: 1, employee_no: `${id}`, credential_type: "CARD", credential_status: "ACTIVE", card_no: "****0194", created_at: at, updated_at: at }))],
  [/log/, many((id) => ({ id, action: "Door opened", commandType: "SYNC_USER", syncType: "USERS", direction: "PULL", status: id % 4 ? "SUCCESS" : "FAILED", device_name: "Main gate reader", employee_name: `Person ${id}`, employee_no: `${id}`, branch_name: "Head office", created_by: "UAT tester", created_at: at, updated_at: at }))],
  [/\/users$/, many((id) => ({ id, first_name: "Example", last_name: `Account ${id}`, email: `example.${id}@example.test`, status: "ACTIVE", phone: "0700000000", created_at: at }))],
  [/\/roles$/, many((id) => ({ id, name: `Role ${id}`, code: `ROLE_${id}`, description: "Example role", scope: "company", status: "ACTIVE" }))],
  [/\/permissions$/, many((id) => ({ id, name: `permission_${id}:read`, description: "Example permission", module: "Access" }))],
  [/\/branches$/, [{ id: 3, name: "Head office" }]],
]

async function install(page: Page) {
  const user = await installDashboardFixture(page, "company", grants)
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    let json: unknown = { data: [] }
    const list = lists.find(([pattern]) => pattern.test(path))
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) json = { ...user, data: user }
    else if (/devices\/1$/.test(path)) json = device(1)
    else if (/access-control\/groups\/1$/.test(path)) json = { id: 1, group_name: "Reception staff", group_code: "G-1", status: "ACTIVE" }
    else if (/groups\/1\/.*preview/.test(path)) json = { ready: true, issues: [], access: [] }
    else if (/access-control\/organizations\/1$/.test(path)) json = { id: 1, org_name: "Head office", org_code: "O-1", status: "ACTIVE" }
    else if (list) json = { data: list[1], total: list[1].length, meta: { total: list[1].length, total_pages: 1 } }
    await route.fulfill({ json })
  })
}

const pages: { name: string; url: string; tab?: string }[] = [
  ...["devices", "groups", "organizations", "templates", "week-plans", "access-credentials", "audit-logs", "device-command-logs", "hikvision-sync-logs"]
    .map((name) => ({ name, url: `/dashboard/access-control/${name}` })),
  { name: "users", url: "/dashboard/users" },
  { name: "roles", url: "/dashboard/roles" },
  { name: "permissions", url: "/dashboard/permissions" },
  ...["Employees & credentials", "Access control", "Attendance", "Logs & history"]
    .map((tab) => ({ name: `device-${tab.split(" ")[0].toLowerCase()}`, url: "/dashboard/access-control/devices/1", tab })),
  { name: "group-employees", url: "/dashboard/access-control/groups/1", tab: "Employees" },
  { name: "organization-employees", url: "/dashboard/access-control/organizations/1", tab: "Employees" },
]

for (const [size, width, height, limit] of [["mobile", 390, 844, 0.3], ["tablet", 768, 1024, 0.3], ["laptop", 1366, 768, 0.3]] as const) {
  test(`Access Control headers and filters stay compact on ${size}`, async ({ page }) => {
    test.setTimeout(900_000)
    await page.setViewportSize({ width, height })
    await install(page)
    for (const { name, url, tab } of pages) {
      await test.step(name, async () => {
        await page.goto(url)
        if (tab) await page.getByRole("tab", { name: tab }).first().click()
        // Tables on tablet and up, cards on phones: either way the rows mark where content starts.
        const rows = size === "mobile"
          ? page.locator("[data-dashboard-scroll] ul[aria-label$=' list']").first()
          : page.locator("[data-dashboard-scroll] table[aria-label$=' table']").first()
        await expect(rows).toBeVisible({ timeout: 60_000 })
        await expect(rows.locator(size === "mobile" ? "li" : "tbody tr").nth(1)).toBeVisible()
        await page.waitForTimeout(400)
        const layout = await rows.evaluate((element) => {
          const pane = element.closest("[data-dashboard-scroll]")!
          const card = element.closest("section.bg-card, section")!
          const top = (pane.querySelector("h1")!.closest("section") ?? card).getBoundingClientRect().top
          return {
            used: element.getBoundingClientRect().top - top,
            sideways: pane.scrollWidth - pane.clientWidth,
            pageScroll: pane.scrollHeight - pane.clientHeight,
          }
        })
        console.log(`${size} ${name}: header+filters ${Math.round(layout.used)}px = ${Math.round((layout.used / height) * 100)}%, page scroll ${layout.pageScroll}px`)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-${name}.png`, animations: "disabled" })
        expect.soft(layout.used / height, `${name} header and filters`).toBeLessThanOrEqual(limit)
        expect.soft(layout.sideways, `${name} page does not scroll sideways`).toBeLessThanOrEqual(0)
        if (size !== "mobile") expect.soft(layout.pageScroll, `${name} table fits the page`).toBeLessThanOrEqual(1)
      })
    }
  })
}

test("filters, chips and secondary actions work from the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await install(page)
  await page.goto("/dashboard/access-control/templates")
  await page.getByRole("button", { name: "Filters" }).click({ timeout: 60_000 })
  await page.getByRole("combobox", { name: "Filter by status" }).click()
  await page.getByRole("option", { name: "Inactive", exact: true }).click()
  // Choosing an option keeps the popover open, so several filters can be set in one go.
  await page.getByRole("combobox", { name: "Filter by schedule type" }).click()
  await page.getByRole("option", { name: "Door", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: /^Filters 2/ })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mobile-filters-active.png`, animations: "disabled" })
  await page.getByRole("button", { name: "Remove filter Status: Inactive" }).click()
  await expect(page.getByRole("button", { name: /^Filters 1/ })).toBeVisible()
  await page.getByRole("button", { name: "Clear all" }).click()
  await expect(page.getByRole("button", { name: /^Remove filter/ })).toHaveCount(0)

  await page.getByRole("button", { name: "More actions" }).click()
  await page.getByRole("menuitem", { name: "Pull from device" }).click()
  const drawer = page.getByRole("dialog", { name: "Pull templates from device" })
  await expect(drawer.getByRole("button", { name: "Pull from device" })).toBeDisabled()
  await drawer.getByRole("combobox").click()
  await page.getByRole("option", { name: "Main gate reader 2", exact: true }).click()
  const pull = page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/2"))
  await drawer.getByRole("button", { name: "Pull from device" }).click()
  await pull
  await expect(drawer).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/dashboard/access-control/devices/1")
  await page.getByRole("tab", { name: "Employees & credentials" }).click()
  await page.getByRole("button", { name: "More actions" }).click()
  await page.getByRole("menuitem", { name: "Manage access" }).click()
  await expect(page.getByRole("dialog", { name: "Manage access", exact: true })).toBeVisible()
})

test("the header row and first column stay in place while a table scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await install(page)
  await page.goto("/dashboard/access-control/week-plans")
  const table = page.getByRole("table", { name: /table$/ })
  await expect(table.locator("tbody tr").nth(5)).toBeVisible({ timeout: 60_000 })
  const header = table.locator("thead th").first()
  const before = await header.boundingBox()
  await table.evaluate((element) => element.parentElement!.scrollTo(200, 300))
  await page.waitForTimeout(200)
  expect(await table.evaluate((element) => element.parentElement!.scrollTop)).toBeGreaterThan(50)
  expect(await table.evaluate((element) => element.parentElement!.scrollLeft)).toBeGreaterThan(50)
  const after = await header.boundingBox()
  expect(Math.abs(after!.x - before!.x)).toBeLessThan(2)
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(2)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tablet-scrolled.png`, animations: "disabled" })
})
