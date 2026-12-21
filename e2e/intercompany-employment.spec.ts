import { expect, test } from "@playwright/test";
import { installDashboardFixture } from "./helpers/dashboard-fixture";

test("HR can draft and submit a secondment handoff on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await installDashboardFixture(page, "company", [
    "employee_movements:read", "employee_movements:intercompany-review",
  ]);
  const rows: Record<string, unknown>[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) {
      await route.fulfill({ json: { ...user, data: user } });
    } else if (path === "/api/intercompany-employment-handoffs" && route.request().method() === "POST") {
      const row = { ...route.request().postDataJSON(), id: 41, side: "SOURCE", status: "SUBMITTED" };
      rows.push(row);
      await route.fulfill({ status: 201, json: row });
    } else {
      await route.fulfill({ json: path === "/api/intercompany-employment-handoffs" ? rows : { data: [] } });
    }
  });

  await page.goto("/dashboard/movements/intercompany");
  await expect(page.getByRole("heading", { name: "Intercompany transfers" })).toBeVisible();
  await page.getByRole("button", { name: "New handoff" }).click();
  await page.getByLabel("Transfer mode").selectOption("SECONDMENT");
  await page.getByLabel("Source employee ID").fill("7");
  await page.getByLabel("Receiving company ID").fill("2");
  await page.getByLabel("Effective date").fill("2027-01-11");
  await page.getByLabel("End date").fill("2027-01-24");
  await page.getByLabel("Verified legal employer reference").fill("TZ-EMPLOYER-1");
  await page.getByLabel("Supporting evidence reference").fill("AGR-2027-41");
  const request = page.waitForRequest((req) => req.url().endsWith("/api/intercompany-employment-handoffs") && req.method() === "POST");
  await page.getByRole("button", { name: "Save handoff" }).click();
  expect((await request).postDataJSON()).toMatchObject({ source_employee_id: 7, receiving_company_id: 2, mode: "SECONDMENT", end_date: "2027-01-24" });
  await expect(page.getByRole("row").filter({ hasText: "#41" })).toContainText("submitted");
});
