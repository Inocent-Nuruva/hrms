import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test("company administrator previews and saves an employee number prefix", async ({ page }) => {
  const grants = ["employee_numbering:read", "employee_numbering:update"]
  const user = await installDashboardFixture(page, "company", grants)
  await page.route("**/socket.io/**", (route) => route.abort())
  let savedPrefix = "OLDCO"
  await page.route("**/api/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path === "/api/auth/session") return route.fulfill({ json: { ...user, companyWidePermissions: grants } })
    if (["/api/users/me", "/api/auth/me"].includes(path)) return route.fulfill({ json: { ...user, data: user } })
    if (path === "/api/employee-numbering") {
      if (request.method() === "PUT") {
        expect(request.postDataJSON()).toEqual({ prefix: "NEWCO" })
        savedPrefix = "NEWCO"
      }
      const draft = url.searchParams.get("prefix")
      expect([null, "NEWCO"]).toContain(draft)
      return route.fulfill({ json: { prefix: savedPrefix, next_number: "10000", preview: draft === "NEWCO" || savedPrefix === "NEWCO" ? "NEWCO-10000" : "OLDCO-10000" } })
    }
    return route.fulfill({ json: [] })
  })

  await page.goto("/dashboard/structure/numbering")
  const prefix = page.getByLabel("Employee Number Prefix")
  await expect(prefix).toHaveValue("OLDCO")
  await expect(page.getByText("OLDCO-10000")).toBeVisible()
  await prefix.fill("bad value")
  await expect(page.getByRole("button", { name: "Save prefix" })).toBeDisabled()
  const readPreview = page.waitForRequest((request) => request.method() === "GET" && request.url().includes("/api/employee-numbering?prefix=NEWCO"))
  await prefix.fill("newco")
  await readPreview
  await expect(page.getByText("NEWCO-10000")).toBeVisible()
  await page.getByRole("button", { name: "Save prefix" }).click()
  await expect(page.getByText("Employee number prefix saved.")).toBeVisible()
})
