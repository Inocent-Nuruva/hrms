import { expect, test, type Page } from "@playwright/test";
import { installDashboardFixture } from "./helpers/dashboard-fixture";

async function installIntercompanyFixture(page: Page, grants: string[]) {
  const user = await installDashboardFixture(page, "company", grants);
  await page.addInitScript((permissions) => {
    sessionStorage.setItem(
      "hrms.dashboard.companyWidePermissions",
      JSON.stringify(permissions),
    );
  }, grants);
  return { ...user, companyWidePermissions: grants };
}

test("HR can draft and submit a secondment handoff on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await installIntercompanyFixture(page, [
    "employee_movements:read",
    "employee_movements:intercompany-review",
  ]);
  const rows: Record<string, unknown>[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) {
      await route.fulfill({ json: { ...user, data: user } });
    } else if (
      path === "/api/intercompany-employment-handoffs/receiving-companies"
    ) {
      await route.fulfill({ json: [{ id: 2, name: "Receiving company" }] });
    } else if (
      path === "/api/intercompany-employment-handoffs" &&
      route.request().method() === "POST"
    ) {
      const row = {
        ...route.request().postDataJSON(),
        id: 41,
        side: "SOURCE",
        status: "SUBMITTED",
      };
      rows.push(row);
      await route.fulfill({ status: 201, json: row });
    } else {
      await route.fulfill({
        json:
          path === "/api/intercompany-employment-handoffs"
            ? rows
            : { data: [] },
      });
    }
  });

  await page.goto("/dashboard/movements/intercompany");
  await expect(
    page.getByRole("heading", { name: "Intercompany transfers" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New handoff" }).click();
  await page.getByLabel("Transfer mode").selectOption("SECONDMENT");
  await page.getByLabel("Source employee ID").fill("7");
  await page
    .getByRole("combobox", { name: /Receiving company/ })
    .selectOption("2");
  await page.getByLabel("Effective date").fill("2027-01-11");
  await page.getByLabel("End date").fill("2027-01-24");
  await page.getByLabel("Company registration number").fill("TZ-EMPLOYER-1");
  await page.getByLabel("Transfer reason").fill("Temporary placement");
  await page.getByLabel("Supporting evidence reference").fill("AGR-2027-41");
  const request = page.waitForRequest(
    (req) =>
      req.url().endsWith("/api/intercompany-employment-handoffs") &&
      req.method() === "POST",
  );
  await page.getByRole("button", { name: "Save handoff" }).click();
  expect((await request).postDataJSON()).toMatchObject({
    source_employee_id: 7,
    receiving_company_id: 2,
    mode: "SECONDMENT",
    end_date: "2027-01-24",
  });
  await expect(page.getByRole("row").filter({ hasText: "#41" })).toContainText(
    "submitted",
  );
});

test("Finance opens linked company workflows and completes only after the final settlement is approved", async ({
  page,
}) => {
  const user = await installIntercompanyFixture(page, [
    "employee_movements:read",
    "employee_movements:intercompany-finance",
    "payroll:exit-settlement-read",
  ]);
  let approved = false;
  let completed = false;
  const row = {
    id: 53,
    side: "SOURCE",
    mode: "EMPLOYER_CHANGE",
    source_company_id: 17,
    receiving_company_id: 18,
    source_finance_confirmed: true,
    receiving_finance_confirmed: true,
    effective_date: "2026-12-30",
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path))
      return route.fulfill({ json: { ...user, data: user } });
    if (path === "/api/intercompany-employment-handoffs/53/workflows") {
      return route.fulfill({
        json: {
          side: "SOURCE",
          confirmed_at: "2026-12-30T10:00:00.000Z",
          archived: completed,
          can_complete: approved && !completed,
          source_separations: [],
          blockers: approved
            ? []
            : [{ side: "SOURCE", kind: "final_settlement" }],
          snapshot: {
            side: "SOURCE",
            company_id: 17,
            employee_id: 22,
            recorded_at: "2026-12-30T10:15:00.000Z",
            items: [
              {
                kind: "leave",
                status: "LOCAL_WORKFLOW",
                detail: "Approved exit leave",
                records: [],
              },
              {
                kind: "loan_advance",
                status: "RETAINED",
                detail: "Outstanding loan remains with the source company.",
                records: [],
              },
              {
                kind: "wage_hold",
                status: "RETAINED",
                detail: "Wage hold remains with the source company.",
                records: [],
              },
              {
                kind: "final_settlement",
                status: approved ? "LOCAL_WORKFLOW" : "ACTION_REQUIRED",
                detail: approved
                  ? "Final settlement is approved."
                  : "Approve the source final settlement in its existing payroll workflow.",
                records: [
                  {
                    kind: "offboarding",
                    id: 88,
                    status: "COMPLETED",
                    effective_from: "2026-12-29",
                    effective_to: null,
                    parent_id: null,
                  },
                  {
                    kind: "final_settlement",
                    id: 121,
                    status: approved ? "APPROVED" : "DRAFT",
                    effective_from: "2026-12-29",
                    effective_to: null,
                    parent_id: 88,
                  },
                ],
              },
              {
                kind: "payroll",
                status: "RESOLVED",
                detail: "Source enrollment has ended.",
                records: [],
              },
            ],
          },
        },
      });
    }
    if (path === "/api/intercompany-employment-handoffs/53/decisions") {
      expect(route.request().postDataJSON()).toEqual({
        action: "COMPLETE",
        evidence_reference: "CUTOVER-53",
      });
      completed = true;
      return route.fulfill({
        status: 201,
        json: { ...row, status: "COMPLETED" },
      });
    }
    if (path === "/api/intercompany-employment-handoffs")
      return route.fulfill({
        json: [{ ...row, status: completed ? "COMPLETED" : "READY" }],
      });
    return route.fulfill({ json: { data: [] } });
  });

  await page.goto("/dashboard/movements/intercompany");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const panel = page.getByRole("region", { name: "Company workflow handoffs" });
  await expect(
    panel.getByText("Action required", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("link", { name: /for Final settlement/ }),
  ).toHaveAttribute("href", "/dashboard/payroll/final-settlements?case=88");
  await panel.getByText("Linked records (2)").click();
  await expect(panel.getByText(/Payroll final settlement #121/)).toBeVisible();
  await expect(
    page.getByRole("option", { name: "Complete handoff" }),
  ).toHaveCount(0);

  approved = true;
  await panel.getByRole("button", { name: "Refresh workflow status" }).click();
  await expect(panel.getByText("Final settlement is approved.")).toBeVisible();
  await page.getByLabel("Handoff action").selectOption("COMPLETE");
  await page.getByLabel("Supporting evidence reference").fill("CUTOVER-53");
  await page.getByRole("button", { name: "Save handoff" }).click();
  await expect(
    page.getByRole("row", { name: /#53.*completed/i }),
  ).toBeVisible();
});
