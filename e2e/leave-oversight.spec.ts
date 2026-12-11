import { expect, test } from "@playwright/test";
import { installDashboardFixture } from "./helpers/dashboard-fixture";

test("HR confirms return to work from the existing leave request drawer", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await installDashboardFixture(page, "company", ["leave_requests:read", "leave_requests:record-return"]);
  const row = {
    id: 42, employee_id: 7, employee: { id: 7, employee_no: "TZ-007", first_name: "Asha", last_name: "Mushi" },
    leave_no: "LR-TZ-42", leave_type: { name: "Annual Leave" }, status: "approved", total_days: "3.00",
    duration_type: "FULL_DAY", start_date: "2026-12-01", end_date: "2026-12-03", expected_return_date: "2026-12-04",
    actual_return_date: null as string | null, execution_status: "overdue_return", approvals: [],
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = { data: [] };
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) json = { ...user, data: user };
    if (path === "/api/leave/requests") json = { data: [row], meta: { page: 1, total: 1, totalPages: 1 } };
    if (path === "/api/leave/requests/42") json = row;
    if (path === "/api/leave/requests/42/return-to-work" && route.request().method() === "POST") {
      row.actual_return_date = route.request().postDataJSON().actual_return_date;
      row.execution_status = "completed";
      json = row;
    }
    await route.fulfill({ json });
  });
  await page.goto("/dashboard/leave-management/requests?highlight=42", { waitUntil: "domcontentloaded", timeout: 120_000 });
  const returnButton = page.getByRole("button", { name: "Record return" });
  await expect(returnButton).toBeVisible({ timeout: 90_000 });
  await returnButton.click();
  await page.getByLabel("Actual return").fill("2026-12-04");
  await page.getByLabel("Evidence reference").fill("ATT-42");
  const recorded = page.waitForRequest((req) => req.url().endsWith("/api/leave/requests/42/return-to-work"));
  await page.getByRole("region", { name: "Return to work" }).getByRole("button", { name: "Save", exact: true }).click();
  expect((await recorded).postDataJSON()).toMatchObject({ actual_return_date: "2026-12-04", evidence_reference: "ATT-42" });
  await expect(page.getByRole("region", { name: "Return to work" })).not.toContainText("Unconfirmed");
});

test("leave reports download an employee's scoped history", async ({ page }) => {
  test.setTimeout(120_000);
  const user = await installDashboardFixture(page, "company", ["leave_requests:read", "leave_reports:export"]);
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/leave/reports/request-register/csv") {
      await route.fulfill({ contentType: "text/csv", body: "Request,Employee\nL-7,Asha Mushi\n" });
      return;
    }
    const json = ["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)
      ? { ...user, data: user }
      : { data: [] };
    await route.fulfill({ json });
  });
  await page.goto("/dashboard/leave-management/reports", { waitUntil: "domcontentloaded" });
  await page.getByRole("combobox", { name: "Report", exact: true }).click();
  await page.getByRole("option", { name: "Individual employee leave history" }).click();
  await expect(page.getByRole("button", { name: "CSV", exact: true })).toBeDisabled();
  await page.getByLabel("Employee number").fill("TZ-007");
  const request = page.waitForRequest((req) => req.url().includes("/leave/reports/request-register/csv"));
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV", exact: true }).click();
  expect(new URL((await request).url()).searchParams.get("employee_number")).toBe("TZ-007");
  expect((await saved).suggestedFilename()).toBe("leave-employee.csv");
});
