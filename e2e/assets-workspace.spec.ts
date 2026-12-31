import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("assets workspace lists issued items and registers through the existing API", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["data_scope:company", "employees:read", "employees:update"])
  const requests: unknown[] = []
  const employeePages: number[] = []
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(url.pathname)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (url.pathname === "/api/assets") {
      return route.fulfill({ json: { rows: [{ id: 41, employee_id: 2, employee_no: "EMP-2", first_name: "Maya", last_name: "Test", asset_type: "laptop", asset_label: "Laptop", asset_identifier: "LT-41", issued_at: "2026-12-30", status: "ACTIVE" }], total: 1, page: 1, limit: 20, statuses: { ACTIVE: 1 } } })
    }
    if (url.pathname === "/api/employees" && route.request().method() === "GET") {
      const employeePage = Number(url.searchParams.get("page") || 1)
      employeePages.push(employeePage)
      const rows = employeePage === 1 && !url.searchParams.get("search")
        ? Array.from({ length: 20 }, (_, index) => ({ id: index + 10, employeeNo: `EMP-${index + 10}`, fullName: `Employee ${index + 10}` }))
        : [{ id: 2, employeeNo: "EMP-2", fullName: "Maya Test" }]
      return route.fulfill({ json: { data: rows, meta: { page: employeePage, total: 21, totalPages: 2 } } })
    }
    if (url.pathname === "/api/employees/2/assets" && route.request().method() === "POST") {
      requests.push(route.request().postDataJSON())
      return route.fulfill({ json: { id: 42, employee_id: 2, asset_label: "Headset", asset_type: "other", status: "ACTIVE" } })
    }
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })

  await page.goto("/dashboard/assets")
  await expect(page.getByRole("heading", { name: "Assets", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Issued assets" }).click()
  await expect(page.getByRole("table", { name: "Issued asset register" })).toContainText("LT-41")
  await page.screenshot({ path: "outputs/assets-workspace/list.png" })
  await page.getByRole("button", { name: "Register issued asset" }).click()
  await page.getByRole("combobox", { name: "Employee" }).click()
  await expect(page.getByRole("option", { name: "Maya Test (EMP-2)" })).toBeVisible()
  expect(employeePages).toContain(2)
  await page.getByRole("combobox", { name: "Employee" }).fill("Maya")
  await page.getByRole("option", { name: "Maya Test (EMP-2)" }).click()
  await expect(page.getByRole("combobox", { name: "Employee" })).toHaveValue("Maya Test (EMP-2)")
  await page.getByRole("combobox", { name: "Asset type *" }).click()
  await page.getByRole("option", { name: "Other" }).click()
  await page.getByRole("textbox", { name: "Asset name" }).fill("Headset")
  await page.getByRole("button", { name: "Register asset", exact: true }).click()
  await expect.poll(() => requests.length).toBe(1)
  expect(requests[0]).toMatchObject({ asset_type: "other", asset_label: "Headset" })
})

test("assets workspace presents a recoverable error state", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["data_scope:company", "employees:read"])
  let attempts = 0
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) {
      return route.fulfill({ json: { ...user, data: user } })
    }
    if (path === "/api/assets") {
      attempts += 1
      return attempts === 1
        ? route.fulfill({ status: 503, json: { message: "Asset service unavailable" } })
        : route.fulfill({ json: { rows: [], total: 0, statuses: {} } })
    }
    return route.fulfill({ json: { data: [], items: [], total: 0 } })
  })

  await page.goto("/dashboard/assets")
  await page.getByRole("tab", { name: "Issued assets" }).click()
  await expect(page.getByRole("heading", { name: "Unable to load assets" })).toBeVisible()
  expect(await page.getByRole("heading", { name: "Assets", exact: true }).evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThan(20)
  await page.screenshot({ path: "outputs/assets-workspace/error.png" })
  await page.getByRole("button", { name: "Retry" }).click()
  await expect(page.getByRole("heading", { name: "No assets found" })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: "outputs/assets-workspace/mobile.png" })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
})

test("assets can be created in inventory and issued to an employee", async ({ page }) => {
  const user = await installDashboardFixture(page, "company", ["data_scope:company", "employees:read", "employees:update"])
  const inventory: Array<Record<string, unknown>> = []
  const categories: Array<Record<string, unknown>> = []
  const batches: Array<Record<string, unknown>> = []
  const issues: unknown[] = []
  let createdAssetPayload: Record<string, unknown> | null = null
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    const method = route.request().method()
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) return route.fulfill({ json: { ...user, data: user } })
    if (path === "/api/assets/categories" && method === "GET") return route.fulfill({ json: categories })
    if (path === "/api/assets/batches" && method === "GET") return route.fulfill({ json: batches })
    if (path === "/api/assets/categories" && method === "POST") { const row = { id: 7, ...route.request().postDataJSON() }; categories.push(row); return route.fulfill({ json: row }) }
    if (path === "/api/assets/batches" && method === "POST") { const row = { id: 8, ...route.request().postDataJSON() }; batches.push(row); return route.fulfill({ json: row }) }
    if (path === "/api/assets/inventory" && method === "GET") return route.fulfill({ json: { rows: inventory, total: inventory.length, page: 1, limit: 20 } })
    if (path === "/api/assets/inventory" && method === "POST") {
      const input = route.request().postDataJSON()
      createdAssetPayload = input
      inventory.push({ id: 51, ...input, status: "AVAILABLE" })
      return route.fulfill({ json: inventory[0] })
    }
    if (path === "/api/assets/inventory/51/issue" && method === "POST") {
      issues.push(route.request().postDataJSON())
      inventory[0].status = "ISSUED"
      return route.fulfill({ json: { id: 52, employee_id: 2, inventory_asset_id: 51, status: "ACTIVE" } })
    }
    if (path === "/api/assets") return route.fulfill({ json: { rows: [], total: 0, statuses: {} } })
    if (path === "/api/employees") return route.fulfill({ json: { data: [{ id: 2, employeeNo: "EMP-2", fullName: "Maya Test" }], total: 1 } })
    return route.fulfill({ json: { data: [], total: 0 } })
  })
  await page.goto("/dashboard/assets")
  await expect(page.getByText("No assets have been added to inventory yet.")).toBeVisible()
  await page.screenshot({ path: "outputs/assets-workspace/inventory-empty.png" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: "outputs/assets-workspace/inventory-mobile.png" })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole("button", { name: "Create batch" }).first().click()
  await page.getByRole("textbox", { name: "Batch number" }).fill("B-2026")
  await page.getByRole("button", { name: "Create batch" }).last().click()
  await page.getByRole("button", { name: "Add asset", exact: true }).click()
  await page.getByRole("textbox", { name: "Asset name" }).fill("Claims laptop")
  await page.getByRole("button", { name: "Add category" }).click()
  const categoryDialog = page.getByRole("dialog", { name: "Create asset category" })
  await expect(categoryDialog).toBeVisible()
  await categoryDialog.getByRole("textbox", { name: "Category name" }).fill("IT equipment")
  await categoryDialog.getByRole("button", { name: "Create category" }).click()
  await expect(categoryDialog).not.toBeVisible()
  await expect(page.getByRole("combobox", { name: "Category *" })).toContainText("IT equipment")
  await expect(page.getByRole("textbox", { name: "Asset name" })).toHaveValue("Claims laptop")
  await expect(page.getByRole("combobox", { name: "Purchase date" })).toHaveAttribute("data-slot", "date-input")
  await expect(page.getByRole("combobox", { name: "Warranty expiry" })).toHaveAttribute("data-slot", "date-input")
  await page.getByRole("combobox", { name: "Purchase date" }).click()
  await expect(page.getByRole("grid").first()).toBeVisible()
  await page.keyboard.press("Escape")
  await page.screenshot({ path: "outputs/assets-workspace/add-asset.png" })
  await page.getByRole("combobox", { name: "Batch" }).click()
  await page.getByRole("option", { name: "B-2026" }).click()
  await page.getByRole("textbox", { name: "Asset tag or serial number" }).fill("LT-51")
  await page.getByRole("button", { name: "Create asset" }).click()
  expect(createdAssetPayload).toMatchObject({ category_id: 7, asset_type: "other", name: "Claims laptop", tag: "LT-51" })
  await expect(page.getByRole("table", { name: "Asset inventory" })).toContainText("LT-51")
  await page.getByRole("button", { name: "Issue to employee" }).click()
  await page.getByRole("combobox", { name: "Employee" }).fill("Maya")
  await page.getByRole("combobox", { name: "Employee" }).click()
  await page.getByRole("option", { name: "Maya Test (EMP-2)" }).click()
  await expect(page.getByRole("combobox", { name: "Employee" })).toHaveValue("Maya Test (EMP-2)")
  await page.getByRole("button", { name: "Issue asset", exact: true }).click()
  await expect.poll(() => issues.length).toBe(1)
  expect(issues[0]).toEqual({ employee_id: 2 })
  await page.getByRole("tab", { name: "Inventory" }).click()
  await expect(page.getByRole("table", { name: "Asset inventory" })).toContainText("ISSUED")
})
