import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

const permissions = [
  "attendance_devices:read",
  "attendance_devices:update",
  "employees:read",
  "access_control_sync:execute",
  "access_doors:read",
  "access_groups:read",
  "access_groups:update",
  "employee_device_assignments:update",
  "employee_access_credentials:read",
  "employee_access_credentials:update",
]

async function installDeviceFixture(page: Page, grants: string[] = permissions) {
  const user = await installDashboardFixture(page, "company", grants)
  const requests: { path: string; method: string; query: URLSearchParams; body: unknown }[] = []
  let name = "Main Gate"
  let linked = false
  const credential = {
    id: 4,
    device_id: 1,
    employee_no: "100",
    credential_type: "CARD",
    credential_status: "ACTIVE",
    card_no: "****0194",
  }
  const sharedCredential = {
    id: 5,
    device_id: null,
    scoped_device_id: 1,
    employee_no: "101",
    credential_type: "FINGERPRINT",
    credential_status: "ACTIVE",
    fingerprint_id: "Slot 3",
    shared_across_devices: true,
    device_sync_status: "SYNCED",
  }
  await page.route("**/api/**", async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()
    const body = req.postData() ? req.postDataJSON() : null
    requests.push({ path, method, query: url.searchParams, body })
    let json: unknown = { data: [] }
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) json = { ...user, data: user }
    if (path === "/api/attendance/devices/1" || path === "/api/access-control/attendance-devices/1") {
      if (method === "PATCH" && body?.device_name) name = body.device_name
      json = {
        id: 1,
        device_name: name,
        status: "ACTIVE",
        vendor_name: "Hikvision",
        integration_type: "hikvision",
        device_code: "GATE",
        ip_address: "192.0.2.10",
        port: 80,
        protocol: "http",
        timezone: "Africa/Dar_es_Salaam",
        branch_id: 3,
        sync_mode: "PULL",
        auth_type: "digest",
        api_username: "device-user",
        last_sync_at: "2026-12-03T00:00:00.000Z",
      }
    }
    if (path === "/api/access-control/attendance-devices/1/employees")
      json = {
        data: [
          {
            id: 11,
            employee_id: 31,
            employee_name: "Device Employee",
            employee_no: "100",
            sync_status: "SYNCED",
          },
        ],
      }
    if (path === "/api/access-control/doors" && url.searchParams.get("device_id") === "1") {
      json = { data: [{ id: 8, device_id: 1, door_no: 2, door_name: "Lobby door", sync_status: "SYNCED" }] }
    }
    if (path === "/api/access-control/groups") {
      json = {
        data:
          linked || !url.searchParams.has("device_id")
            ? [{ id: 5, group_name: "Reception staff", status: "ACTIVE" }]
            : [],
      }
    }
    if (path === "/api/access-control/groups/5/devices" && method === "POST") linked = true
    if (path === "/api/access-control/groups/5/doors")
      json = {
        data: [
          { id: 64, device_id: 1, door_id: 8, door_no: 2, hikvision_template_no: "9" },
          { id: 65, device_id: 2, door_id: 19, door_no: 99, hikvision_template_no: "10" },
        ],
      }
    if (url.searchParams.get("device_id") === "1") {
      if (path === "/api/access-control/access-credentials") {
        json = url.searchParams.get("page") === "2"
          ? { data: [sharedCredential], meta: { total: 21, total_pages: 2 } }
          : {
              data: [
                credential,
                sharedCredential,
                { ...credential, id: 99, device_id: 2, card_no: "****9999" },
              ],
              meta: { total: 21, total_pages: 2 },
            }
      }
      if (path === "/api/access-control/access-credentials/4") json = { data: credential }
      if (path === "/api/access-control/access-credentials/5") json = { data: sharedCredential }
      if (path === "/api/access-control/access-credentials/4/disable" && method === "PATCH") {
        credential.credential_status = "INACTIVE"
        json = { data: credential }
      }
    }
    if (path === "/api/hikvision/devices/1/manage" && method === "POST") {
      if (body?.action === "CHECK_RESTART") json = { supported: true }
      if (body?.action === "RESTART") json = { accepted: true }
      if (body?.action === "SYNC_USERS") json = { job_id: "52", state: "waiting" }
    }
    if (path === "/api/hikvision/sync-jobs/52" && url.searchParams.get("device_id") === "1") {
      json = { id: "52", state: "completed", result: { status: "SUCCESS" } }
    }
    if (path === "/api/access-control/attendance-devices/1/sync" && method === "POST")
      json = { success: true }
    if (path === "/api/hikvision/devices/1/attendance/sync/status") {
      json = {
        id: 26,
        device_id: 1,
        status: "failed",
        employee_no: "100",
        max_results: 50,
        sync_start_time: "2026-12-03T00:00:00.000Z",
        sync_end_time: "2026-12-04T00:00:00.000Z",
      }
    }
    if (path === "/api/hikvision/devices/1/attendance/sync" && method === "POST")
      json = { sync_started: true }
    if (path === "/api/hikvision/devices/1/attendance/logs")
      json = {
        data: [{ id: 12, employee_no: "100", employee_name: "Attendance Employee", event_type: "Check in" }],
      }
    if (path === "/api/hikvision/devices/1/attendance/sync-history")
      json = { data: [{ id: 55, status: "SUCCESS", sync_type: "ATTENDANCE" }] }
    if (
      path === "/api/access-control/reconciliation-operations" &&
      url.searchParams.get("device_id") === "1"
    ) {
      json = {
        data: [
          {
            id: 12,
            device_id: 1,
            employee_id: 31,
            reason: "GROUP_CHANGED",
            status: "RETRY",
            last_error: "Reader offline",
          },
        ],
      }
    }
    if (path === "/api/access-control/reconciliation-devices/1/operations/12/retry") json = { queued: true }
    if (path === "/api/access-control/reconciliation-devices/1") json = { enabled: true }
    await route.fulfill({ json })
  })
  return requests
}

test("manages configuration, access, synchronization and history for one device", async ({ page }) => {
  const requests = await installDeviceFixture(page)
  await page.goto("/dashboard/access-control/devices/1")
  await expect(page.getByRole("heading", { name: "Main Gate", exact: true })).toBeVisible()
  await expect(page.getByRole("tablist", { name: "Access Control pages" })).toHaveCount(0)
  await page.getByRole("tab", { name: "Settings & operations" }).click()
  await page.getByRole("button", { name: "Edit settings" }).click()
  await page.getByRole("textbox", { name: "Device Name" }).fill("Reception Gate")
  await page.getByRole("button", { name: "Save settings" }).click()
  await expect(page.getByRole("heading", { name: "Reception Gate" })).toBeVisible()
  expect(
    requests.find(
      (request) => request.method === "PATCH" && request.path === "/api/access-control/attendance-devices/1",
    )?.body,
  ).toEqual({ device_name: "Reception Gate" })
  await page.getByRole("button", { name: "Test connection" }).click()
  await expect
    .poll(() =>
      requests.some(
        (request) =>
          request.method === "POST" &&
          request.path === "/api/access-control/attendance-devices/1/test-connection",
      ),
    )
    .toBe(true)

  await page.getByRole("button", { name: "Check restart support" }).click()
  await page.getByRole("button", { name: "Restart device", exact: true }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Restart device" }).click()
  await expect
    .poll(() =>
      requests.some(
        (request) =>
          request.path === "/api/hikvision/devices/1/manage" &&
          (request.body as { action?: string })?.action === "RESTART",
      ),
    )
    .toBe(true)

  await page.getByRole("tab", { name: "Access control", exact: true }).click()
  await expect(page.getByText("Lobby door", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Assign group", exact: true }).click()
  const drawer = page.getByRole("dialog", { name: "Assign access group" })
  await drawer.getByRole("combobox", { name: "Access group", exact: true }).click()
  await page.getByRole("option", { name: "Reception staff" }).click()
  await drawer.getByRole("button", { name: "Assign group" }).click()
  await page.getByRole("button", { name: "View rules" }).click()
  await expect(page.getByText("Door 2 · 9", { exact: true })).toBeVisible()
  await expect(page.getByText(/Door 99/)).toHaveCount(0)
  expect(
    requests.find((request) => request.method === "POST" && request.path.endsWith("/groups/5/devices"))?.body,
  ).toEqual({ device_ids: [1] })
  await page.keyboard.press("Escape")

  await page.getByRole("tab", { name: "Employees & credentials" }).click()
  await expect(page.getByText("Device Employee", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Biometric Access" }).click()
  await expect(page.getByText("****0194", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Back to employees" }).click()
  await expect(page.getByText("Device Employee", { exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Attendance", exact: true }).click()
  await expect(page.getByText("Attendance Employee", { exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Synchronization", exact: true }).click()
  await page.getByRole("button", { name: "Retry attendance sync" }).click()
  await expect
    .poll(
      () =>
        requests.find(
          (request) =>
            request.method === "POST" && request.path === "/api/hikvision/devices/1/attendance/sync",
        )?.body,
    )
    .toEqual({
      startTime: "2026-12-03T00:00:00.000Z",
      endTime: "2026-12-04T00:00:00.000Z",
      employeeNo: "100",
      maxResults: 50,
    })
  await page.getByRole("button", { name: "Sync device", exact: true }).click()
  const users = page.getByText("Device users", { exact: true }).locator("../..")
  await users.getByRole("button", { name: "Import", exact: true }).click()
  await users.getByRole("button", { name: "Check status" }).click()
  await expect
    .poll(() =>
      requests.find((request) => request.path === "/api/hikvision/sync-jobs/52")?.query.get("device_id"),
    )
    .toBe("1")
  await expect(page.getByText("Reader offline", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(page.getByText("Operation 12 queued for retry.")).toBeVisible()
  expect(
    requests.some(
      (request) =>
        request.method === "POST" &&
        request.path === "/api/access-control/reconciliation-devices/1/operations/12/retry",
    ),
  ).toBe(true)
  await page.getByRole("tab", { name: "Logs & history" }).click()
  await page.getByRole("combobox", { name: "History type" }).click()
  await page.getByRole("option", { name: "Attendance sync history" }).click()
  await expect(page.getByRole("cell", { name: "SUCCESS" })).toBeVisible()
  await expect(page).toHaveURL(/\/access-control\/devices\/1$/)

  await page.route(/\/api\/hikvision\/sync-jobs\/52\?device_id=1$/, (route) =>
    route.fulfill({ status: 404, json: { statusCode: 404, message: "Sync job not found" } }),
  )
  await page.reload()
  await page.getByRole("tab", { name: "Synchronization", exact: true }).click()
  await users.getByRole("button", { name: "Check status" }).click()
  await expect(users.getByRole("button", { name: "Retry", exact: true })).toBeEnabled()
})

test("keeps a read-only device workspace usable on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const requests = await installDeviceFixture(page, ["attendance_devices:read"])
  await page.goto("/dashboard/access-control/devices/1")
  await expect(page.getByRole("heading", { name: "Main Gate" })).toBeVisible()
  await page.getByRole("tab", { name: "Overview" }).press("ArrowRight")
  await expect(page.getByRole("tab", { name: "Settings & operations" })).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await expect(page.getByText("192.0.2.10", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Edit settings" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Test connection" })).toHaveCount(0)
  await expect(page.getByRole("tab", { name: "Synchronization" })).toHaveCount(0)
  await expect(page.getByRole("tab", { name: "Attendance", exact: true })).toHaveCount(0)
  expect(requests.some((request) => request.path.startsWith("/api/hikvision/"))).toBe(false)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test("moves legacy Biometric Access bookmarks into the device workspace", async ({ page }) => {
  const requests = await installDeviceFixture(page)
  await page.goto("/dashboard/attendance/biometric-access")
  await expect(page).toHaveURL(/\/access-control\/devices$/)

  await page.goto("/dashboard/attendance/biometric-access?device_id=1")
  await expect(page).toHaveURL(/\/access-control\/devices\/1\?tab=biometric-access$/)
  await expect(page.getByRole("heading", { name: "Biometric Access" })).toBeVisible()
  await expect(page.getByText("****9999", { exact: true })).toHaveCount(0)
  const card = page.getByRole("row").filter({ hasText: "****0194" })
  const fingerprint = page.getByRole("row").filter({ hasText: "Slot 3" })
  await expect(fingerprint).toBeVisible()
  await expect(fingerprint.getByRole("button", { name: "Manage credential status" })).toHaveCount(0)

  await fingerprint.getByRole("button", { name: "View details" }).click()
  const details = page.getByRole("dialog", { name: "Credential details" })
  await expect(details.getByText("Shared credential")).toBeVisible()
  await expect(details.getByText("SYNCED", { exact: true })).toBeVisible()
  expect(requests.find((request) => request.path.endsWith("/access-credentials/5"))?.query.get("device_id")).toBe("1")
  await page.keyboard.press("Escape")

  await card.getByRole("button", { name: "Manage credential status" }).click()
  const action = page.getByRole("dialog", { name: "Manage credential lifecycle" })
  await action.getByRole("button", { name: "Disable", exact: true }).click()
  await expect(card.getByText("INACTIVE", { exact: true })).toBeVisible()
  expect(requests.find((request) => request.method === "PATCH" && request.path.endsWith("/4/disable"))?.query.get("device_id")).toBe("1")

  await page.getByRole("button", { name: "Next", exact: true }).click()
  await expect(fingerprint).toBeVisible()
  await expect(card).toHaveCount(0)
  expect(requests.some((request) =>
    request.path.endsWith("/access-credentials") &&
    request.query.get("device_id") === "1" &&
    request.query.get("page") === "2",
  )).toBe(true)
})
