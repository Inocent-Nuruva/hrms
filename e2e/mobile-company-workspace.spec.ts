import { expect, test } from "@playwright/test"
import { existsSync, statSync } from "node:fs"
import { resolve, sep } from "node:path"

test("mobile workspace loads authorized companies and replaces the active grants on switch", async ({ page }) => {
  const staticExport = process.env.PLAYWRIGHT_EXPO_EXPORT
  const origin = process.env.PLAYWRIGHT_EXPO_URL ?? "http://localhost:3233"
  test.skip(!process.env.PLAYWRIGHT_EXPO_URL && !staticExport, "Provide an Expo web server or a local Expo web export.")
  test.setTimeout(240_000)

  if (staticExport) {
    const exportRoot = resolve(staticExport)
    await page.route(`${origin}/**`, (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^\/+/, "")
      if (path.startsWith("api/")) return route.fallback()
      const file = [path, `${path}.html`, "index.html"].map((entry) => resolve(exportRoot, entry))
        .find((entry) => entry.startsWith(`${exportRoot}${sep}`) && existsSync(entry) && statSync(entry).isFile())
      return file ? route.fulfill({ path: file }) : route.fulfill({ status: 404 })
    })
  }

  const west = { id: 7, fullName: "Mobile fixture", email: "mobile@example.test", companyId: 21, companyName: "West office", employeeId: "71", permissions: ["kpi_analytics:company-read"] }
  const east = { ...west, companyId: 22, companyName: "East office", employeeId: "72", permissions: ["data_scope:self"] }
  const companies = [{ id: 21, name: "West office", is_default: true }, { id: 22, name: "East office", is_default: false }]
  let switched = false
  let fetchedNewOrganizationAccess = false
  await page.addInitScript((user) => {
    if (!localStorage.getItem("hrms.accessToken")) {
      localStorage.setItem("hrms.accessToken", "mobile-west-token")
      localStorage.setItem("hrms.refreshToken", "mobile-west-refresh")
      localStorage.setItem("hrms.user", JSON.stringify(user))
    }
  }, west)

  await page.route("**/api/**", async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const isEast = req.headers().authorization === "Bearer mobile-east-token"
    if (path === "/api/auth/companies") return route.fulfill({ json: companies })
    if (path === "/api/auth/switch-company") {
      expect(req.headers().authorization).toBe("Bearer mobile-west-token")
      expect(req.postDataJSON()).toEqual({ company_id: 22 })
      switched = true
      return route.fulfill({ json: { user: east, company: companies[1], access_token: "mobile-east-token", refresh_token: "mobile-east-refresh" } })
    }
    if (path === "/api/users/me") return route.fulfill({ json: isEast ? east : west })
    if (path === "/api/employees/me") return route.fulfill({ json: { id: isEast ? 72 : 71, first_name: "Mobile", last_name: "Fixture" } })
    if (path === "/api/organizations") {
      if (isEast) fetchedNewOrganizationAccess = true
      return route.fulfill({ json: isEast ? [] : [{ id: 8, name: "Regional HR", canUseCentralHr: true, canViewWorkforceReport: true }] })
    }
    if (path === "/api/organizations/8/companies") return route.fulfill({ json: [
      { ...companies[0], slug: "west", canEnter: true }, { id: 29, name: "Regional office", slug: "region", canEnter: false },
    ] })
    if (path === "/api/organizations/8/workforce-report") return route.fulfill({ json: {
      period: { from: "2026-12-01", to: "2026-12-31" },
      totals: { closingHeadcount: 6, joiners: 1, completedExits: 0 }, rows: [{ id: 21, name: "West office", closingHeadcount: 6 }],
    } })
    if (path === "/api/auth/session-policy") return route.fulfill({ json: {
      server_time: Date.now(), idle_expires_at: Date.now() + 300000,
      absolute_expires_at: Date.now() + 600000, refresh_expires_at: Date.now() + 600000,
    } })
    return route.fulfill({ json: [] })
  })

  const workspace = new URL("/company-workspace", origin).href
  await page.goto(workspace, { timeout: 120_000, waitUntil: "domcontentloaded" })
  await expect(page.getByText("Active company", { exact: true })).toBeVisible({ timeout: 120_000 })
  await page.getByText("Regional HR", { exact: true }).click()
  await expect(page.getByText("Directory access", { exact: true })).toBeVisible()
  await expect(page.getByText("6 employees · 1 joined · 0 exited")).toBeVisible()
  await page.getByRole("button", { name: "Switch company", exact: true }).click()
  await expect.poll(() => switched).toBe(true)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("hrms.user") ?? "{}").companyId)).toBe(22)
  await expect.poll(() => page.evaluate(() => localStorage.getItem("hrms.refreshToken"))).toBe("mobile-east-refresh")
  await page.goto(workspace, { waitUntil: "domcontentloaded" })
  await expect(page.getByText("No organization appointments are available.")).toBeVisible()
  expect(fetchedNewOrganizationAccess).toBe(true)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("hrms.user") ?? "{}").permissions)).toEqual(["data_scope:self"])
})
