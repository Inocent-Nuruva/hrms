import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

/**
 * Browser check that each role's sidebar module names stay consistent across
 * screen sizes. The backend is mocked so this exercises the frontend layout.
 * Screenshots land in outputs/sidebar-module-names/.
 */

type Persona = {
  key: string
  permissions: string[]
  scope: "company" | "employee"
}

const personas: Persona[] = [
  { key: "employee", permissions: [], scope: "employee" },
  {
    key: "hr-manager",
    permissions: [
      "data_scope:company",
      "employees:read",
      "employees:create",
      "employees:update",
      "attendance_summaries:read",
      "attendance_policies:read",
      "shifts:read",
      "leave_requests:read",
      "leave_types:read",
      "self_service_requests:final_approve",
    ],
    scope: "company",
  },
]

const viewports = [
  { key: "desktop", width: 1440, height: 900 },
  { key: "tablet", width: 820, height: 1180 },
  { key: "phone", width: 390, height: 844 },
]

async function signInAs(page: Page, persona: Persona) {
  const user = await installDashboardFixture(page, persona.scope, persona.permissions)
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(url.pathname)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })
}

for (const persona of personas) {
  for (const viewport of viewports) {
    test(`sidebar module names – ${persona.key} – ${viewport.key}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await signInAs(page, persona)
      test.setTimeout(240_000)
      // The sidebar is part of the dashboard layout, so any page shows it. Settings
      // is used because it renders without business data from the mocked API.
      await page.goto("/dashboard/settings", { waitUntil: "domcontentloaded", timeout: 180_000 })

      // The first-login "Complete your profile" panel can cover the page; dismiss it if it appears.
      const finishLater = page.getByRole("button", { name: "Finish later" })
      await finishLater.waitFor({ state: "visible", timeout: 2_000 }).then(() => finishLater.click()).catch(() => undefined)

      // Below the md breakpoint (768px) the sidebar is a slide-over opened from the header.
      if (viewport.width < 768) {
        await page.getByRole("button", { name: "Open navigation" }).click()
        // The slide-over focuses its search box; blur it so the suggestion list doesn't cover the menu.
        await page.waitForTimeout(500)
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      }
      const nav = page.locator('[data-sidebar="sidebar"]:visible').first()
      await expect(nav).toBeVisible({ timeout: 60_000 })
      const sidebar = nav

      await expect(sidebar.getByRole("button", { name: "Attendance", exact: true })).toBeVisible({ timeout: 60_000 })
      const employees = sidebar.getByRole("button", { name: "Employees", exact: true })
      const assets = sidebar.getByRole("button", { name: "Assets", exact: true })
      if (persona.scope === "employee") {
        await expect(sidebar.getByRole("button", { name: "My space", exact: true })).toBeVisible()
        await expect(employees).toHaveCount(0)
        await expect(assets).toHaveCount(0)
      } else {
        await expect(employees).toBeVisible()
        await expect(assets).toBeVisible()
      }
      await expect(sidebar.getByRole("button", { name: "My profile", exact: true }).filter({ visible: true })).toHaveCount(0)
      await expect(sidebar.getByRole("button", { name: "My attendance", exact: true }).filter({ visible: true })).toHaveCount(0)

      const box = await sidebar.boundingBox()
      expect(box?.width ?? 0).toBeLessThanOrEqual(viewport.width)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(1)

      await page.screenshot({ path: `outputs/sidebar-module-names/${persona.key}-${viewport.key}.png` })
    })
  }
}

test("sidebar collapse keeps navigation available from the header", async ({ page }) => {
  await signInAs(page, personas[1]!)
  await page.goto("/dashboard/settings", { waitUntil: "domcontentloaded" })
  const sidebar = page.locator('[data-sidebar="sidebar"]:visible').first()
  await expect(sidebar.getByRole("button", { name: "Attendance", exact: true })).toBeVisible()
  await expect(sidebar.getByRole("button", { name: "Collapse navigation" })).toBeVisible()
  const sidebarShell = page.locator('[data-slot="sidebar"][data-state]')
  await expect(sidebarShell).toHaveAttribute("data-state", "expanded")
  await sidebar.getByRole("button", { name: "Collapse navigation" }).click()
  await expect(sidebarShell).toHaveAttribute("data-state", "collapsed")
  await page.getByRole("button", { name: "Toggle navigation" }).click()
  await expect(sidebarShell).toHaveAttribute("data-state", "expanded")
  await expect(page.locator('[data-sidebar="sidebar"]:visible').first().getByText("Attendance", { exact: true })).toBeVisible()
})
