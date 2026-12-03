import { expect, test } from "@playwright/test";
import { installDashboardFixture } from "./helpers/dashboard-fixture";

test("an employee can file a data request and view its saved details", async ({ page }) => {
  const user = await installDashboardFixture(page, "employee", []);
  const description = "Please provide a copy of my profile records.";
  let submitted = false;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) {
      await route.fulfill({ json: { ...user, data: user } });
    } else if (path === "/api/data-protection/requests/mine") {
      const record = {
        id: 17,
        request_type: "ACCESS",
        description,
        status: "OPEN",
        due_on: null,
        created_at: "2026-12-03T00:00:00.000Z",
      };
      if (route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toEqual({ request_type: "ACCESS", description });
        submitted = true;
        await route.fulfill({ json: record });
      } else await route.fulfill({ json: submitted ? [record] : [] });
    } else await route.fulfill({ json: [] });
  });

  await page.goto("/dashboard/me/data-requests", {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await expect(page.getByRole("button", { name: "New request" })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("textbox", { name: "What should we review?" }).fill(description);
  await page.getByRole("button", { name: "Record request" }).click();
  await page.getByRole("button", { name: /#17.*Access to personal data/ }).click();
  await expect(page.getByText(description)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Request #17" })).toBeVisible();
});

test("a rejected KPI proposal can be revised and resubmitted with its revision", async ({
  page,
}) => {
  const user = await installDashboardFixture(page, "employee", [
    "kpi_assignments:read",
    "kpi:self-service",
  ]);
  const period = {
    id: 9,
    label: "December 2026",
    frequency: "monthly",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  };
  const proposal = {
    id: 22,
    status: "rejected",
    period,
    periodId: period.id,
    proposalRevision: 3,
    subjectId: 4,
    subjectType: "employee",
    definitionCode: "12345",
    definitionVersion: {
      name: "Review new cases",
      category: "Operations",
      measurementType: "numeric",
      direction: "higher",
      frequency: "monthly",
    },
    currentTarget: { target: { value: 8 } },
    rejectionReason: "Please confirm a realistic target.",
  };
  let resubmitted = false;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)) {
      await route.fulfill({ json: { ...user, data: user } });
    } else if (path === "/api/hr/kpi/me/assignments") {
      await route.fulfill({
        json: [
          resubmitted ? { ...proposal, status: "pending_approval", proposalRevision: 4 } : proposal,
        ],
      });
    } else if (path.endsWith("/periods")) await route.fulfill({ json: [period] });
    else if (path === "/api/hr/kpi/me/proposals/22/resubmit") {
      expect(route.request().postDataJSON()).toMatchObject({ expectedRevision: 3, periodId: 9 });
      resubmitted = true;
      await route.fulfill({
        json: { ...proposal, status: "pending_approval", proposalRevision: 4 },
      });
    } else await route.fulfill({ json: [] });
  });

  await page.goto("/dashboard/me/kpi", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await expect(page.getByText(proposal.rejectionReason)).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "Revise and resubmit", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Revise and resubmit KPI" })).toBeVisible();
  await page.getByRole("button", { name: "Resubmit for approval" }).click();
  await expect(page.getByRole("table", { name: "Your KPI proposals" })).toContainText(
    "Awaiting manager approval",
  );
});

test("web visits direct employees to mobile for offline syncing", async ({ page }) => {
  const user = await installDashboardFixture(page, "employee", []);
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const session = { ...user, employeeId: 4 };
    const data = ["/api/users/me", "/api/auth/me", "/api/auth/session"].includes(path)
      ? { ...session, data: session }
      : [];
    await route.fulfill({ json: data });
  });

  await page.goto("/dashboard/official-duty/my-field/visits", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "My Field Visits" })).toBeVisible({
    timeout: 90_000,
  });
  await expect(
    page.getByText(/use the mobile app for offline field work and syncing/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Sync", exact: true })).toHaveCount(0);
});
