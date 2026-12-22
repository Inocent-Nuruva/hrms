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
    if (path === "/api/hikvision/devices/1/attendance/logs") {
      const employeeNo = url.searchParams.get("employee_no")
      const matches = !employeeNo || employeeNo === "100"
      json = {
        data: matches ? [{ id: 12, employee_no: "100", employee_name: "Attendance Employee", event_type: "Check in" }] : [],
        meta: { totalPages: employeeNo ? 1 : 2, totalItems: employeeNo ? Number(matches) : 21 },
      }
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

test("manages door inventory in the owning device workspace", async ({ page }) => {
  await installDeviceFixture(page, [
    ...permissions, "access_doors:create", "access_doors:update", "access_doors:delete",
  ])
  const door = {
    id: 8, device_id: 1, door_no: 2, door_name: "Lobby door", open_duration: 6,
    sync_status: "PENDING", enable_leader_card: false,
  }
  const doors = [door]
  const deviceQueries: (string | null)[] = []
  const doorUpdates: unknown[] = []
  let importedFrom: string | undefined

  await page.route("**/api/access-control/attendance-devices?*", (route) =>
    route.fulfill({ json: { data: [{ id: 1, device_name: "Main Gate", status: "ACTIVE" }] } }),
  )
  await page.route(/\/api\/access-control\/doors(?:[/?]|$)/, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const deviceId = url.searchParams.get("device_id")
    if (url.pathname === "/api/access-control/doors") {
      if (request.method() === "POST") {
        const payload = request.postDataJSON()
        const saved = { ...payload, id: 10, open_duration: 0, sync_status: "PENDING", enable_leader_card: false }
        doors.push(saved)
        await route.fulfill({ json: { data: saved } })
        return
      }
      deviceQueries.push(deviceId)
      await route.fulfill({ json: { data: doors.filter((item) => String(item.device_id) === deviceId) } })
    } else if (url.pathname.endsWith("/8/device-config")) {
      deviceQueries.push(deviceId)
      await route.fulfill({ json: { door_id: door.id, device_id: 1, configuration: { open_duration: 7 } } })
    } else if (url.pathname.endsWith("/8/sync-to-device")) {
      deviceQueries.push(deviceId)
      Object.assign(door, { sync_status: "SYNCED", last_synced_at: "2026-12-14T08:00:00Z" })
      await route.fulfill({ json: { door_id: door.id, device_id: 1 } })
    } else if (url.pathname.endsWith("/8") && request.method() === "PATCH") {
      deviceQueries.push(deviceId)
      doorUpdates.push(request.postDataJSON())
      Object.assign(door, request.postDataJSON())
      await route.fulfill({ json: { data: door } })
    } else if (url.pathname.includes("/sync-from-device/")) {
      importedFrom = url.pathname.split("/").at(-1)
      doors.push({ ...door, id: 9, door_no: 3, door_name: "Imported side door" })
      await route.fulfill({ json: { failed: 0 } })
    } else {
      await route.fallback()
    }
  })

  await page.goto("/dashboard/access-control/doors")
  await expect(page).toHaveURL(/\/access-control\/devices$/)
  await expect(page.getByRole("tab", { name: "Door inventory", exact: true })).toHaveCount(0)
  await page.getByRole("row").filter({ hasText: "Main Gate" }).click()
  await expect(page).toHaveURL(/\/access-control\/devices\/1$/)
  await page.getByRole("tab", { name: "Access control", exact: true }).click()
  const inventory = page.getByRole("region", { name: "Door inventory" })
  await expect(inventory.getByRole("row", { name: /Lobby door/ })).toBeVisible()
  await inventory.getByRole("button", { name: "Manage door", exact: true }).click()
  const drawer = page.getByRole("dialog", { name: "Lobby door" })
  await expect(drawer.getByText("Saved configuration", { exact: true })).toBeVisible()
  await expect(drawer.locator("dd").filter({ hasText: /^6$/ })).toBeVisible()
  await expect(drawer.getByRole("button", { name: "Open door", exact: true })).toBeVisible()
  await expect(drawer.getByRole("button", { name: "Delete door", exact: true })).toBeVisible()
  await drawer.getByRole("button", { name: "Read device configuration" }).click()
  await expect(drawer.locator("pre")).toContainText('"open_duration": 7')
  await drawer.getByRole("button", { name: "Sync configuration", exact: true }).click()
  await drawer.getByRole("region", { name: "Confirm door action" }).getByRole("button", { name: "Sync door configuration", exact: true }).click()
  await expect(drawer.getByText("Last synced", { exact: true })).toBeVisible()
  await drawer.getByRole("button", { name: "Edit door", exact: true }).click()
  const editor = page.getByRole("dialog", { name: "Edit door" })
  await expect(editor.getByRole("combobox", { name: "Device", exact: true })).toHaveCount(0)
  await editor.getByRole("textbox", { name: "Door Name", exact: true }).fill("Updated lobby door")
  await editor.getByRole("button", { name: "Save door" }).click()
  await expect(inventory.getByRole("row", { name: /Updated lobby door/ })).toBeVisible()
  expect(doorUpdates).toEqual([{ door_name: "Updated lobby door" }])

  await inventory.getByRole("button", { name: "Add door", exact: true }).click()
  const add = page.getByRole("dialog", { name: "Add door" })
  await add.getByRole("spinbutton", { name: "Door Number", exact: true }).fill("4")
  await add.getByRole("textbox", { name: "Door Name", exact: true }).fill("Warehouse door")
  await add.getByRole("button", { name: "Save door" }).click()
  await expect(inventory.getByRole("row", { name: /Warehouse door/ })).toBeVisible()
  expect(doors.find((item) => item.id === 10)?.device_id).toBe(1)

  await inventory.getByRole("button", { name: "Import doors from device" }).click()
  await expect(inventory.getByRole("row", { name: /Imported side door/ })).toBeVisible()
  expect(importedFrom).toBe("1")
  expect(new Set(deviceQueries)).toEqual(new Set(["1"]))
})

test("shows device access configuration in permission-scoped tabs with tables", async ({ page }) => {
  await installDeviceFixture(page, [
    ...permissions, "access_organizations:read", "access_schedule_templates:read",
    "access_week_plans:read", "access_week_plans:update",
  ])

  const weekPlan = {
    id: 21, device_id: 1, hikvision_plan_no: "3", name: null, enable: true,
    segments: [{ week: "Monday", enable: true, TimeSegment: { beginTime: "08:00:00", endTime: "17:00:00" } }],
  }
  const planScopes: (string | null)[] = []
  let syncedTo: number | undefined
  await page.route(/\/api\/access-control\/(?:organizations|schedule-templates|week-plans|device-setup)(?:[/?]|$)/, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    switch (url.pathname) {
      case "/api/access-control/organizations":
        return route.fulfill({ json: { data: [{ id: 4, org_name: "Head office", org_code: "HQ", sync_status: "SYNCED" }] } })
      case "/api/access-control/schedule-templates":
        return route.fulfill({ json: { data: url.searchParams.get("device_id") === "1" ? [
          { id: 5, device_id: 1, template_name: "Office hours", hikvision_template_no: "6", status: "ACTIVE" },
        ] : [] } })
      case "/api/access-control/week-plans": {
        const deviceId = url.searchParams.get("device_id")
        planScopes.push(deviceId)
        const otherPlan = { ...weekPlan, id: 22, device_id: 2, name: "Side gate plan" }
        return route.fulfill({ json: { data: deviceId === "1" ? [weekPlan] : [weekPlan, otherPlan] } })
      }
      case "/api/access-control/week-plans/21":
        return route.fulfill({ json: { data: weekPlan } })
      case "/api/access-control/week-plans/21/sync-to-device":
        syncedTo = request.postDataJSON().device_id
        return route.fulfill({ json: { ok: true } })
      case "/api/access-control/device-setup/1/preview":
        return route.fulfill({ json: {
          device: { id: 1, health: { status: "ONLINE" } }, included_employee_count: 2, notes: [],
          groups: [{ id: 5, name: "Reception staff", ready: false, included_employee_count: 2,
            issues: [{ severity: "error", message: "Assign a schedule template." }] }],
        } })
      default:
        return route.fallback()
    }
  })

  await page.goto("/dashboard/access-control/devices/1")
  await page.getByRole("tab", { name: "Access control", exact: true }).click()
  const tabs = page.getByRole("tablist", { name: "Device access control" })
  await expect(tabs.getByRole("tab")).toHaveText(["Doors", "Access groups", "Organizations", "Schedule templates", "Week plans", "Setup review"])
  const doors = tabs.getByRole("tab", { name: "Doors", exact: true })
  await expect(doors).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("table", { name: "Doors table", exact: true })).toBeVisible()
  await doors.press("ArrowRight")
  await expect(page.getByRole("table", { name: "Assigned access groups" })).toBeVisible()
  await expect(page.getByRole("table", { name: "Doors table", exact: true })).toHaveCount(0)

  await tabs.getByRole("tab", { name: "Organizations", exact: true }).click()
  await expect(page.getByRole("table", { name: "Organizations" }).getByText("Head office", { exact: true })).toBeVisible()
  await tabs.getByRole("tab", { name: "Schedule templates", exact: true }).click()
  await expect(page.getByRole("table", { name: "Schedule templates" }).getByText("Office hours", { exact: true })).toBeVisible()
  await tabs.getByRole("tab", { name: "Week plans", exact: true }).click()
  const plans = page.getByRole("table", { name: "Week plans table", exact: true })
  await expect(plans.getByRole("row", { name: /Week Plan 3/ })).toBeVisible()
  await expect(plans.getByText("Side gate plan", { exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "Filters" }).click()
  await page.getByRole("combobox", { name: "Configuration scope" }).click()
  await page.getByRole("option", { name: "Company catalog", exact: true }).click()
  await expect(plans.getByText("Side gate plan", { exact: true })).toBeVisible()
  expect(planScopes).toEqual(["1", null])

  await plans.getByRole("row", { name: /Week Plan 3/ }).getByRole("button", { name: "View configuration" }).click()
  const planDrawer = page.getByRole("dialog", { name: "Week Plan 3", exact: true })
  await expect(planDrawer.getByRole("row", { name: /Monday/ })).toContainText("08:00–17:00")
  await planDrawer.getByRole("button", { name: "Sync to this device", exact: true }).click()
  await planDrawer.getByRole("region", { name: "Confirm synchronization" }).getByRole("button", { name: "Sync", exact: true }).click()
  await expect(planDrawer.getByRole("status")).toContainText("Synchronization request completed")
  expect(syncedTo).toBe(1)
  await planDrawer.getByRole("button", { name: "Close", exact: true }).last().click()

  await tabs.getByRole("tab", { name: "Setup review", exact: true }).click()
  await page.getByRole("button", { name: "Review setup", exact: true }).click()
  const setup = page.getByRole("table", { name: "Setup review table", exact: true })
  await expect(setup.getByRole("row", { name: /Reception staff/ })).toContainText("Assign a schedule template.")
})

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
  await page.getByRole("tab", { name: "Access groups", exact: true }).click()
  await page.getByRole("button", { name: "Assign group", exact: true }).click()
  const drawer = page.getByRole("dialog", { name: "Assign access group" })
  await drawer.getByRole("combobox", { name: /^Access group\b/ }).click()
  await drawer.getByRole("combobox", { name: "Search Access group", exact: true }).fill("Reception")
  await drawer.getByRole("option", { name: "Reception staff" }).click()
  expect(requests.some((request) =>
    request.path === "/api/access-control/groups" && request.query.get("search") === "Reception",
  )).toBe(true)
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
  await page.getByRole("button", { name: "More actions" }).click()
  await page.getByRole("menuitem", { name: "Biometric Access" }).click()
  await expect(page.getByText("****0194", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Back to employees" }).click()
  await expect(page.getByText("Device Employee", { exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Attendance", exact: true }).click()
  const attendance = page.getByRole("tabpanel", { name: "Attendance", exact: true })
  const attendanceEmployee = attendance.getByText("Attendance Employee", { exact: true })
  await expect(attendanceEmployee).toBeVisible()
  await expect(attendance.getByRole("button", { name: "Filter", exact: true })).toHaveCount(0)
  await attendance.getByRole("button", { name: "Next", exact: true }).click()
  const attendancePath = "/api/hikvision/devices/1/attendance/logs"
  await expect.poll(() => requests.some(({ path, query }) => path === attendancePath && query.get("page") === "2")).toBe(true)
  const attendanceSearch = attendance.getByRole("searchbox", { name: "Device employee number" })
  await attendanceSearch.fill("999")
  await expect(attendance.getByText("No attendance records yet.")).toBeVisible()
  await expect(attendanceSearch).toBeFocused()
  expect(requests.find(({ path, query }) => path === attendancePath && query.get("employee_no") === "999")?.query.get("page")).toBe("1")
  await attendanceSearch.locator("..").getByRole("button", { name: "clear", exact: true }).click()
  await expect(attendanceEmployee).toBeVisible()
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

test("device employee picker displays and searches active employees by name and number", async ({ page }) => {
  await installDeviceFixture(page, [...permissions, "employee_device_assignments:create"])
  const employees = [
    { id: 31, fullName: "Already Assigned", employeeNo: "100", employmentStatus: "active" },
    { id: 32, fullName: "Amina Joseph Mwakalinga", employeeNo: "00000072", employmentStatus: "active" },
    { id: 33, first_name: "Daniel", last_name: "Mushi", employee_no: "00000073", employmentStatus: "active" },
    { id: 34, fullName: "Inactive Employee", employeeNo: "00000074", employmentStatus: "inactive" },
    { id: 35, fullName: "Suspended Employee", employeeNo: "00000075", employmentStatus: "suspended" },
  ]
  await page.route(/\/api\/employees(?:\?.*)?$/, (route) => {
    const status = new URL(route.request().url()).searchParams.get("employment_status")
    return route.fulfill({ json: {
      data: employees.filter((employee) => !status || employee.employmentStatus === status),
    } })
  })

  await page.goto("/dashboard/access-control/devices/1")
  await page.getByRole("tab", { name: "Employees & credentials" }).click()
  await page.getByRole("button", { name: "Advanced enrollment", exact: true }).click()

  const drawer = page.getByRole("dialog", { name: "Assign Employee To Device" })
  await drawer.getByRole("button", { name: /^Select employee/ }).click()
  const directoryEmployee = drawer.getByRole("button", { name: "Amina Joseph Mwakalinga 00000072", exact: true })
  const employeeWithSplitName = drawer.getByRole("button", { name: "Daniel Mushi 00000073", exact: true })
  await expect(directoryEmployee).toBeVisible()
  await expect(employeeWithSplitName).toBeVisible()
  await expect(drawer.getByRole("button", { name: /Already Assigned|Inactive Employee|Suspended Employee/ })).toHaveCount(0)

  const search = drawer.getByPlaceholder("Search employees by number or name")
  for (const query of ["Suspended Employee", "Mwakalinga", "00000072"]) {
    const directorySearch = page.waitForRequest((request) => {
      const url = new URL(request.url())
      return url.pathname === "/api/employees" && url.searchParams.get("search") === query
    })
    await search.fill(query)
    const request = await directorySearch
    expect(new URL(request.url()).searchParams.get("employment_status")).toBe("active")
    await expect(directoryEmployee).toHaveCount(query === "Suspended Employee" ? 0 : 1)
    await expect(drawer.getByRole("button", { name: /Suspended Employee/ })).toHaveCount(0)
    await expect(employeeWithSplitName).toHaveCount(0)
  }

  await directoryEmployee.click()
  await expect(drawer.getByRole("button", { name: /^Amina Joseph Mwakalinga \(00000072\)/ })).toBeVisible()
})

const deviceRegistrationCases = [
  { label: "links an existing device user", employeeNo: "00000072", conflict: false },
  { label: "registers a new device user", employeeNo: null, conflict: false },
  { label: "reports a device number conflict", employeeNo: "00000072", conflict: true },
]

for (const { label, employeeNo, conflict } of deviceRegistrationCases) {
  test(`device assignment ${label} with one request`, async ({ page }) => {
    const exactLookup = Boolean(employeeNo && !conflict)
    await installDeviceFixture(page, [...permissions, "employee_device_assignments:create", "employee_device_assignments:read"])
    await page.route(/\/api\/employees(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: 32, fullName: "Amina Joseph Mwakalinga", employeeNo: "HR/072", employmentStatus: "active" }],
    } }))
    await page.route(/\/api\/access-control\/groups(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: 5, group_name: "Reception staff", status: "ACTIVE" }],
    } }))
    let lookupAttempts = 0
    await page.route("**/employee-device-assignment-matches?*", (route) => {
      lookupAttempts += 1
      if (exactLookup && lookupAttempts === 1) {
        return route.fulfill({ status: 503, json: { message: "Try again shortly" } })
      }
      const number = new URL(route.request().url()).searchParams.get("deviceEmployeeNo")
      return route.fulfill({ json: {
        data: employeeNo && (!exactLookup || number === employeeNo)
          ? [{ id: 52, employee_name: "Amina Mwakalinga", employee_no: employeeNo }]
          : [],
      } })
    })
    const conflictMessage = "Device employee_no 00000072 is already linked to employee 41"
    const registerPath = "/api/access-control/employees/32/devices/1/users/register"
    await page.route(`**${registerPath}`, (route) => conflict
      ? route.fulfill({ status: 409, json: { statusCode: 409, message: conflictMessage } })
      : route.fulfill({ json: { result: {
          status: employeeNo ? "LINKED" : "SYNCED",
          device_employee_no: employeeNo ?? "00000073",
          assignment: { reader_verification: { status: employeeNo ? "MISMATCH" : "VERIFIED" } },
        } } }))
    const writes: { path: string; payload: unknown }[] = []
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname
      if (request.method() === "POST" && path.startsWith("/api/access-control/employees/32/devices")) {
        writes.push({ path, payload: request.postDataJSON() })
      }
    })

    await page.goto("/dashboard/access-control/devices/1")
    await page.getByRole("tab", { name: "Employees & credentials" }).click()
    await page.getByRole("button", { name: "Advanced enrollment", exact: true }).click()
    const drawer = page.getByRole("dialog", { name: "Assign Employee To Device" })
    await drawer.getByRole("button", { name: /^Select employee/ }).click()
    await drawer.getByRole("button", { name: /Amina Joseph Mwakalinga/ }).click()

    const deviceUser = drawer.getByRole("combobox", { name: "Device User", exact: true })
    // New assignments default to "any one credential" so a single fingerprint,
    // card or password/PIN is enough at the reader.
    await expect(drawer.getByRole("combobox", { name: "User Verify Mode", exact: true }))
      .toContainText("Any one: card, fingerprint or password/PIN (recommended)")
    const assign = drawer.getByRole("button", { name: "Assign To Device", exact: true })
    await expect(assign).toBeDisabled()
    if (exactLookup && employeeNo) {
      await expect(drawer.getByRole("alert")).toContainText("Could not look up device users")
      await expect(deviceUser).toBeDisabled()
      await drawer.getByRole("button", { name: "Retry", exact: true }).click()
      await expect(drawer.getByText(/No imported users matched by name/)).toBeVisible()
      await drawer.getByLabel("Find by device user number").fill(employeeNo)
      await drawer.getByRole("button", { name: "Find", exact: true }).click()
    }
    await deviceUser.click()
    await page.getByRole("option", {
      name: employeeNo ? `Amina Mwakalinga (${employeeNo})` : "Register as a new device user",
      exact: true,
    }).click()
    await assign.click()

    if (conflict) {
      await expect(drawer.getByText(conflictMessage)).toBeVisible()
    } else {
      await expect(drawer.getByText(/Employee linked in HRMS/)).toContainText(employeeNo ? "Reader settings differ" : "Verified on reader")
      await expect(drawer.getByText(/HRMS Employee No.*HR\/072/)).toBeVisible()
      await expect(drawer.getByText(`Device User No. ${employeeNo ?? "00000073"}`)).toBeVisible()
    }
    expect(writes).toEqual([{ path: registerPath, payload: {
      ...(employeeNo ? { employee_no: employeeNo, link_existing: true } : {}),
      access_group_id: 5,
      user_verify_mode: "cardOrFpOrPw",
      sync_now: true,
    } }])
  })
}

test("manage access adds membership, retries the reader, enrolls a fingerprint, and previews remaining doors", async ({ page }) => {
  await installDeviceFixture(page, [...permissions, "employee_device_assignments:create", "employee_device_assignments:read", "data_scope:company"])
  const group = { id: 5, name: "Reception staff", status: "ACTIVE", organization_id: 7 }
  const reader = { device_id: 1, device_name: "Main Gate", employee_no: "00000072", user_verify_mode: "fp", reader_verification: { status: "VERIFIED" } }
  await page.route(/\/api\/access-control\/attendance-devices\/1\/employees(?:\?.*)?$/, (route) => route.fulfill({ json: { data: [
    { id: 11, employee_id: 31, employee_name: "Linked Employee", hrms_employee_no: "HR/031", employee_no: "100" },
    { id: 52, employee_id: null, employee_name: "Amina Mwakalinga", employee_no: "00000072" },
  ] } }))
  let membership = false
  let enrolled = false
  let fingerprintCaptured = false
  let membershipWrites = 0
  let readerWrites = 0
  const employeeSearches: (string | null)[] = []
  await page.route(/\/api\/employees(?:\?.*)?$/, (route) => {
    employeeSearches.push(new URL(route.request().url()).searchParams.get("search"))
    return route.fulfill({ json: { data: [
      { id: 32, fullName: "Amina Joseph Mwakalinga", employeeNo: "HR/072", employmentStatus: "active" },
    ] } })
  })
  await page.route(/\/api\/access-control\/groups(?:\?.*)?$/, (route) => {
    const params = new URL(route.request().url()).searchParams
    return route.fulfill({ json: { data: params.has("employee_id") && !membership ? [] : [group] } })
  })
  await page.route("**/api/access-control/groups/5", (route) => route.fulfill({ json: { data: group } }))
  await page.route("**/api/access-control/groups/5/doors", (route) => route.fulfill({ json: { data: [
    { id: 8, door_id: 3, device_id: 1, door_no: 1, door_name: "Reception door", schedule_template_name: "Office hours" },
    { id: 9, door_id: 4, device_id: 1, door_no: 2, door_name: "Storage door", schedule_template_name: "Office hours" },
  ] } }))
  await page.route("**/api/access-control/groups/5/devices", (route) => route.fulfill({ json: { data: [{ device_id: 1, device_name: "Main Gate" }] } }))
  await page.route("**/api/access-control/groups/5/employees", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ employee_ids: [32], active_only: true })
    membershipWrites += 1
    membership = true
    return route.fulfill({ json: { data: { created: 1 } } })
  })
  await page.route("**/api/access-control/groups/5/employees/32", (route) => {
    membership = false
    return route.fulfill({ json: { message: "Membership removed" } })
  })
  await page.route("**/api/access-control/attendance-devices/employee-device-assignment-matches?*", (route) => {
    const query = new URL(route.request().url()).searchParams
    expect(query.get("deviceEmployeeNo")).toBe("00000072")
    expect(query.get("employeeId")).toBe("32")
    return route.fulfill({ json: { data: [
      { id: 52, employee_name: "Amina Mwakalinga", employee_no: "00000072", user_verify_mode: "fp" },
    ] } })
  })
  await page.route("**/api/access-control/employees/32/devices", (route) => route.fulfill({ json: { data: enrolled ? [reader] : [] } }))
  await page.route("**/api/access-control/employees/32/devices/1/users/register", (route) => {
    readerWrites += 1
    expect(route.request().postDataJSON()).toMatchObject({ access_group_id: 5, employee_no: "00000072", link_existing: true, include_existing_groups: true, user_verify_mode: "fp" })
    if (readerWrites === 1) return route.fulfill({ status: 503, json: { message: "Reader temporarily unavailable" } })
    enrolled = true
    return route.fulfill({ json: { result: { assignment: reader, device_employee_no: "00000072" } } })
  })
  await page.route("**/api/access-control/employees/32/devices/1/users/fingerprints", (route) => route.fulfill({
    json: { data: fingerprintCaptured ? [{ id: 4, fingerprint_id: "2", finger_no: 2, status: "ACTIVE", sync_status: "SYNCED" }] : [] },
  }))
  await page.route("**/api/access-control/employees/32/devices/1/users/fingerprints/capture", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ finger_no: 2, sync_to_device: true })
    fingerprintCaptured = true
    return route.fulfill({ json: { data: { id: 4 } } })
  })
  await page.route(/\/api\/access-control\/employees\/32\/devices\/1\/effective-access(?:\?.*)?$/, (route) => {
    const exclude = new URL(route.request().url()).searchParams.has("exclude_group_id")
    const sharedGroup = { id: 6, name: "Staff access" }
    return route.fulfill({ json: { device_name: "Main Gate", issues: [], desired_rights: [
      { door_no: 1, door_name: "Reception door", groups: exclude ? [sharedGroup] : [{ id: 5, name: "Reception staff" }, sharedGroup] },
      ...(exclude ? [] : [{ door_no: 2, door_name: "Storage door", groups: [{ id: 5, name: "Reception staff" }] }]),
    ] } })
  })

  await page.goto("/dashboard/access-control/devices/1")
  await page.getByRole("tab", { name: "Employees & credentials" }).click()
  const drawer = page.getByRole("dialog", { name: "Manage access", exact: true })
  const closeDrawer = drawer.getByRole("button", { name: "Close", exact: true }).last()
  await page.getByRole("button", { name: "Manage access for Linked Employee", exact: true }).click()
  await expect(drawer.getByText("Linked Employee (HR/031)", { exact: true })).toBeVisible()
  await expect(drawer.getByRole("button", { name: "Current access" })).toHaveAttribute("aria-pressed", "true")
  await closeDrawer.click()
  await expect(drawer).toBeHidden()

  await page.getByRole("button", { name: "Manage access", exact: true }).click()
  for (const [label, query, option] of [["Employee", "Amina", /Amina Joseph Mwakalinga/], ["Access group", "Reception", "Reception staff"]] as const) {
    await drawer.getByRole("combobox", { name: new RegExp(`^${label}\\b`) }).click()
    const search = drawer.getByRole("combobox", { name: `Search ${label}`, exact: true })
    await search.fill(query)
    await expect(drawer.getByRole("option", { name: option })).toBeVisible()
    await search.fill("")
    await expect(search).toHaveValue("")
    await search.press("Escape")
    await expect(search).toBeHidden()
    await expect(drawer).toBeVisible()
  }
  await closeDrawer.click()
  await expect(drawer).toBeHidden()

  await page.getByRole("button", { name: "Link reader user Amina Mwakalinga", exact: true }).click()
  await expect(drawer.getByText("Reader user Amina Mwakalinga · 00000072", { exact: true })).toBeVisible()
  const employeePicker = drawer.getByRole("combobox", { name: "Employee", exact: true })
  await expect(employeePicker).toHaveText("Select an employee")
  await employeePicker.click()
  await expect(drawer.getByRole("combobox", { name: "Search Employee", exact: true })).toHaveValue("Amina Mwakalinga")
  await expect.poll(() => employeeSearches).toContain("Amina Mwakalinga")
  await drawer.getByRole("option", { name: /Amina Joseph Mwakalinga/ }).click()
  await drawer.getByRole("combobox", { name: /^Access group/ }).click()
  await drawer.getByRole("combobox", { name: "Search Access group", exact: true }).fill("Reception")
  await drawer.getByRole("option", { name: "Reception staff", exact: true }).click()
  await expect(drawer.getByText("Storage door", { exact: true })).toBeVisible()
  await expect(drawer.getByRole("combobox", { name: "Device user", exact: true })).toHaveText("Amina Mwakalinga (00000072)")
  await expect(drawer.getByRole("combobox", { name: "Verification mode", exact: true })).toHaveText("Fingerprint only")
  await drawer.getByRole("button", { name: "Add to group and link reader user", exact: true }).click()
  await expect(drawer.getByText(/temporarily unavailable/i)).toBeVisible()
  await drawer.getByRole("button", { name: "Retry this reader", exact: true }).click()
  await expect(drawer.getByText(/Verified on reader/)).toBeVisible()
  expect(membershipWrites).toBe(1)
  expect(readerWrites).toBe(2)

  await drawer.getByRole("combobox", { name: "Credential type" }).click()
  await page.getByRole("option", { name: "Fingerprint", exact: true }).click()
  await drawer.getByRole("combobox", { name: "Finger position" }).click()
  await page.getByRole("option", { name: "Left index", exact: true }).click()
  await drawer.getByRole("button", { name: "Capture fingerprint" }).click()
  await expect(drawer.getByText("Credential updated.")).toBeVisible()
  await expect(drawer.getByText("Left index · active")).toBeVisible()

  // Fingerprint routes take the fingerprint number, not the database row id (4).
  const fingerprintSyncs: string[] = []
  await page.route("**/api/access-control/employees/32/devices/1/users/fingerprints/*/resync", (route) => {
    fingerprintSyncs.push(new URL(route.request().url()).pathname)
    return route.fulfill({ json: { message: "Synchronized" } })
  })
  await drawer.getByText("Left index · active").locator("..").getByRole("button", { name: "Sync", exact: true }).click()
  await expect.poll(() => fingerprintSyncs).toEqual(["/api/access-control/employees/32/devices/1/users/fingerprints/2/resync"])

  await drawer.getByRole("button", { name: "Current access", exact: true }).click()
  await drawer.getByRole("button", { name: "Review removal", exact: true }).click()
  await expect(drawer.getByText(/Still granted · Reception door through Staff access/)).toBeVisible()
  await expect(drawer.getByText(/Removed from the HRMS plan · Storage door/)).toBeVisible()
  await drawer.getByRole("button", { name: "Confirm group removal", exact: true }).click()
  await expect(drawer.getByText(/Group membership removed in HRMS/)).toBeVisible()
  expect(enrolled).toBe(true)
})

test("device employee actions stay in their column on desktop and mobile", async ({ page }) => {
  await installDeviceFixture(page, [...permissions, "employee_device_assignments:read", "employee_device_assignments:delete"])
  await page.route(/\/api\/access-control\/attendance-devices\/1\/employees(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [
      { id: 11, employee_id: 31, employee_name: "Amina Joseph Mwakalinga", employee_no: "00000072", hrms_employee_no: "HR/072",
        reader_verification: { status: "VERIFIED", checked_at: "2026-11-20T16:32:00.000Z" }, assigned_at: "2026-11-20T16:32:00.000Z" },
      { id: 12, employee_id: null, employee_name: "Unlinked Device User", employee_no: "00000059",
        sync_status: "SYNCED", assigned_at: "2026-11-20T16:32:00.000Z" },
    ],
  } }))

  await page.goto("/dashboard/access-control/devices/1")
  await page.getByRole("tab", { name: "Employees & credentials" }).click({ timeout: 60_000 })
  const region = page.getByRole("region", { name: "Device employees scroll area" })
  const table = region.getByRole("table", { name: "Device employees" })
  const linked = table.getByRole("row").filter({ hasText: "Amina Joseph Mwakalinga" })
  const unlinked = table.getByRole("row").filter({ hasText: "Unlinked Device User" })
  const search = page.getByRole("searchbox", { name: "Search device employees" })
  await expect(linked.getByRole("cell", { name: "Verified on reader", exact: false })).toBeVisible()
  for (const number of ["HR/072", "00000072"]) {
    await search.fill(number)
    await expect(linked.getByRole("cell", { name: number, exact: true })).toBeVisible()
    await expect(unlinked).toHaveCount(0)
  }
  await search.clear()
  const actionNames = ["View imported fingerprints", "Sync user", "Manage credentials", "Access history", "Remove employee"]
  for (const name of actionNames) {
    const action = linked.getByRole("button", { name, exact: true })
    await expect(action).toBeEnabled()
    await expect(action).toHaveText("")
    await expect(action.locator("svg")).toBeVisible()
  }
  await expect(unlinked.getByRole("button", { name: "View imported fingerprints" })).toBeEnabled()
  await expect(unlinked.getByRole("button", { name: "Manage credentials" })).toBeDisabled()
  await expect(unlinked.getByRole("button", { name: "Access history" })).toBeDisabled()
  await expect(unlinked.getByRole("button", { name: "Remove employee" })).toBeDisabled()

  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 900 })
    const layout = await linked.evaluate((row: HTMLTableRowElement) => {
      const assigned = row.cells[5]
      const actions = row.cells[6]
      const assignedBounds = assigned.getBoundingClientRect()
      const actionBounds = actions.getBoundingClientRect()
      const date = document.createRange()
      date.selectNodeContents(assigned)
      return {
        dateFits: date.getBoundingClientRect().right <= assignedBounds.right,
        actionsFit: [...actions.querySelectorAll("button")].every((button) => {
          const bounds = button.getBoundingClientRect()
          return bounds.left >= actionBounds.left && bounds.right <= actionBounds.right
        }),
      }
    })
    expect(layout, `${width}px device employees table`).toEqual({ dateFits: true, actionsFit: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }

  // Phones get the shared ResizableTable card layout: actions stay inside each card.
  await page.setViewportSize({ width: 390, height: 900 })
  const card = page.getByRole("list", { name: "Device employees list" }).getByRole("listitem").filter({ hasText: "Amina Joseph Mwakalinga" })
  await expect(card.getByRole("button", { name: "Access history", exact: true })).toBeVisible()
  const cardFits = await card.evaluate((item: HTMLElement) => {
    const bounds = item.getBoundingClientRect()
    return [...item.querySelectorAll("button")].every((button) => {
      const box = button.getBoundingClientRect()
      return box.left >= bounds.left && box.right <= bounds.right
    })
  })
  expect(cardFits, "390px device employee card").toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.setViewportSize({ width: 768, height: 900 })
  await region.focus()
  await page.keyboard.press("ArrowRight")
  await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
  await linked.getByRole("button", { name: "Access history" }).click()
  await expect(page.getByRole("dialog", { name: "Access history" })).toBeVisible()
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
  await expect(details.getByText("Synced", { exact: true })).toBeVisible()
  expect(requests.find((request) => request.path.endsWith("/access-credentials/5"))?.query.get("device_id")).toBe("1")
  await page.keyboard.press("Escape")

  await card.getByRole("button", { name: "Manage credential status" }).click()
  const action = page.getByRole("dialog", { name: "Manage credential lifecycle" })
  await action.getByRole("button", { name: "Disable", exact: true }).click()
  await expect(card.getByText("Inactive", { exact: true })).toBeVisible()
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
