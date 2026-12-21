import { expect, test } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"
import { activitySectionTabGroups } from "../src/lib/dashboard-sections"
import { DASHBOARD_AUTH_COOKIE } from "../src/lib/dashboard-permissions"

test("activity navigation resolves and historical review links preserve their query", async ({ request }) => {
  const pages = activitySectionTabGroups.flatMap(group => group.items.map(item => item.url))
  for (const url of pages) {
    const response = await request.get(url, {
      headers: { Cookie: DASHBOARD_AUTH_COOKIE + "=1" },
      maxRedirects: 0,
    })
    expect(response.status(), url).toBe(200)
    expect(response.headers()["x-robots-tag"]).toContain("noindex")
  }
  const legacy = await request.get("/dashboard/activities/reviews?report=41", {
    maxRedirects: 0,
  })
  expect(legacy.status()).toBe(307)
  expect(legacy.headers().location).toMatch(/\/dashboard\/official-duty\/team-activities\?report=41$/)
})

test("credentials stay out of page metadata and the private portal stays out of search", async ({
  page,
  request,
}) => {
  const robots = await request.get("/robots.txt")
  expect(await robots.text()).toContain("Disallow: /")
  const redirect = await request.get("/dashboard/operations/payroll", {
    maxRedirects: 0,
  })
  expect(redirect.headers().location).toContain("/login")
  expect(redirect.headers()["x-robots-tag"]).toContain("noindex")
  for (const [path, title] of [
    ["/login", "Sign in"],
    ["/forgot-password", "Forgot password"],
    ["/recruitment/offer", "Review offer"],
  ]) {
    const response = await page.goto(
      path + "?email=private-marker%40example.test",
    )
    await expect(page).toHaveTitle(new RegExp(title))
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    )
    expect(await page.title()).not.toContain("private-marker")
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer")
    const cachePolicy = response?.headers()["cache-control"]
    if (process.env.PLAYWRIGHT_SERVER_MODE === "production") {
      expect(cachePolicy).toContain("no-store")
    } else {
      expect(cachePolicy).toMatch(/no-store|no-cache/)
    }
  }
})

test("all error documents return the requested HTTP status and usable recovery actions", async ({
  page,
}) => {
  for (const code of [400, 401, 403, 404, 429, 500, 503]) {
    const response = await page.goto("/status/" + code)
    expect(response?.status()).toBe(code)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(
      page.getByRole("link", { name: "Go to sign in" }),
    ).toHaveAttribute("href", "/login")
  }
  expect((await page.goto("/missing-predeployment-page"))?.status()).toBe(404)
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible()
})

test("password recovery retains invalid input and confirms a successful request", async ({
  page,
}) => {
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json: { success: true, message: "Check your email for next steps." },
    }),
  )
  await page.goto("/forgot-password")
  const email = page.locator("#forgot-email")
  await email.fill("incorrect")
  await page.getByRole("button", { name: /reset/i }).click()
  await expect(email).toHaveAttribute("aria-invalid", "true")
  await expect(
    page.getByRole("alert").filter({ hasText: "valid work email" }),
  ).toBeVisible()
  await expect(email).toHaveValue("incorrect")
  await email.fill("tester@example.test")
  await page.getByRole("button", { name: /reset/i }).click()
  await expect(
    page.getByRole("status").filter({ hasText: /email|reset/i }),
  ).toBeVisible()
})

test("entry forms, recovery and the payroll table fit all eight target viewports", async ({
  page,
}) => {
  test.setTimeout(240_000)
  const user = await installDashboardFixture(page, "company", [
    "payroll:periods-read",
    "payroll:runs-read",
  ])
  const period = {
    id: 41, calendarId: 10, sequence: 1, name: "January 2027", status: "OPEN", version: 1,
    startDate: "2027-01-01", endDate: "2027-01-31", cutoffDate: "2027-01-21", paymentDate: "2027-01-25",
    openedAt: "2027-01-01T00:00:00Z", ready: true,
    totals: { activeEnrollments: 1, ready: 1, withErrors: 0, withWarnings: 0 },
    blockingIssues: [], employees: [], notEnrolled: [], setup: { complete: true, incompleteSteps: [] },
  }
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/payroll/setup/status")
      return route.fulfill({ json: { complete: true, target_date: period.startDate, steps: [] } })
    if (path.startsWith("/api/payroll/setup/") || path === "/api/payroll/activation/enrollments")
      return route.fulfill({ json: [] })
    const json = [
      "/api/users/me",
      "/api/auth/session",
      "/api/auth/me",
    ].includes(path)
      ? { ...user, data: user }
      : path === "/api/payroll/activation/periods"
        ? [period]
        : { data: [] }
    return route.fulfill({ json })
  })
  for (const path of [
    "/login",
    "/forgot-password",
    "/offline",
    "/dashboard/payroll/activation?tab=periods",
  ]) {
    await page.goto(path, { waitUntil: "domcontentloaded", timeout: 90_000 })
    if (path.includes("/payroll/activation")) {
      await expect(page.getByRole("row", { name: /January 2027/ })).toBeVisible()
      await expect(page).toHaveTitle(/payroll/i)
    }
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height })
      await expect
        .poll(
          () =>
            page.evaluate(
              () => document.documentElement.scrollWidth - window.innerWidth,
            ),
          { message: path + " at " + width },
        )
        .toBeLessThanOrEqual(1)
      if (path === "/login" || path === "/forgot-password") {
        await expect(
          page.getByRole("button", {
            name: path === "/login" ? "Sign in" : "Send reset link",
            exact: true,
          }),
        ).toBeInViewport({ ratio: 1 })
      }
    }
  }
})
