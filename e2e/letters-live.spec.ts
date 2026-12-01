import { expect, test } from "@playwright/test"

const backend = process.env.LETTERS_TEST_BACKEND
const token = process.env.LETTERS_TEST_TOKEN
const actor = process.env.LETTERS_TEST_ACTOR
const reference = process.env.LETTERS_TEST_REFERENCE

test("authenticated letter draft can be edited against the test backend", async ({ page, baseURL }) => {
  test.skip(!backend || !token || !actor || !reference, "Requires the isolated letters PostgreSQL fixture")
  const user = JSON.parse(actor!) as Record<string, unknown>
  await page.context().addCookies([{ name: "hrms_dashboard_auth", value: "1", url: baseURL! }])
  await page.addInitScript(({ user, token }) => {
    localStorage.setItem("hrms.auth.session.v1", JSON.stringify({ tokens: { accessToken: token, refreshToken: "fixture" }, user, credentialVersion: "letters-test" }))
    localStorage.setItem("hrms.admin.accessToken", token)
    localStorage.setItem("ess.auth.user", JSON.stringify(user))
    sessionStorage.setItem("hrms.dashboard.actorPermissions", JSON.stringify(user.permissions))
  }, { user, token: token! })
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith("/api/letters")) {
      const response = await route.fetch({ url: `${backend}${url.pathname}${url.search}` })
      await route.fulfill({ response })
      return
    }
    const auth = ["/api/auth/session", "/api/users/me", "/api/auth/me"].includes(url.pathname)
    await route.fulfill({ json: auth ? { ...user, data: user } : { data: [] } })
  })
  await page.goto("/dashboard/employees/letters")
  await expect(page.getByText(reference!, { exact: true }).first()).toBeVisible()
  await page.getByRole("button", { name: "View", exact: true }).first().click()
  await page.getByRole("button", { name: "Edit", exact: true }).click()
  const subject = page.getByRole("textbox", { name: "Subject" })
  await subject.fill("Updated via browser")
  const patch = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes("/api/letters/"))
  await page.getByRole("button", { name: "Save draft", exact: true }).click()
  expect((await patch).status()).toBe(200)
  await expect(page.getByText("Updated via browser").first()).toBeVisible()
})
