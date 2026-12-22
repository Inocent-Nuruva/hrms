import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

// These layout checks use intercepted requests and reload many pages in one context.
test.use({ serviceWorkers: "block" })

/** Set to a folder to save a screenshot of every page and size. */
const SHOTS = process.env.ATTENDANCE_SHOTS

const grants = [
  "attendance_summaries", "attendance_policies", "attendance_processing", "attendance_recalculation", "attendance_mobile_punches",
  "attendance_mobile_devices", "attendance_retention", "attendance_holidays", "attendance_holiday_groups", "attendance_geofences",
  "attendance_wifi_networks", "attendance_checkpoints", "attendance_devices", "attendance_device_sync_logs", "attendance_logs", "hikvision_sync_logs", "team_attendance",
  "shifts", "shift_schedules", "shift_assignments", "shift_breaks", "shift_rotation_groups", "shift_rotation_rules", "shift_change_requests",
  "timetables", "timetable_days", "timetable_shift_rules", "timetable_holiday_rules", "timetable_rotations", "timetable_rotation_rules",
  "employee_timetables", "generated_schedules", "timetable_generated_schedules", "employees", "branches", "departments",
].flatMap((name) => ["read", "create", "update", "delete", "execute"].map((action) => `${name}:${action}`))
  .concat("self_service_requests:final_approve", "overtime_requests:hr-review", "overtime_requests:read")

const now = new Date()
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
const pick = (id: number, values: string[]) => values[id % values.length]

/** One row with the fields every attendance list reads. */
const row = (id: number) => ({
  id, employee_id: id, employee_no: `QA/${1000 + id}`, employee_name: `Example Person ${id}`, first_name: "Example", last_name: `Person ${id}`,
  full_name: `Example Person ${id}`, name: `Example record ${id}`, code: `EX-${id}`, branch_id: 3, branch_name: "Head office", department_id: 5, department_name: "Operations",
  attendance_date: today, schedule_date: today, work_date: today, holiday_date: today, effective_from: today, start_date: today, end_date: today,
  attendance_status: pick(id, ["PRESENT", "LATE", "ABSENT"]), primary_status: pick(id, ["PRESENT", "PRESENT", "ABSENT"]), arrival_status: pick(id, ["ON_TIME", "LATE"]),
  check_in_time: "08:05", check_out_time: "17:10", worked_minutes: 545, shift_id: 1, timetable_id: 1, rotation_group_id: 1,
  exception_type: "MISSING_CHECK_OUT", message: "End punch missing", reason: "Test reason", requested_minutes: 60, actual_minutes: 55,
  punch_type: "CHECK_IN", punch_time: `${today}T05:05:00.000Z`, validation_status: pick(id, ["APPROVED", "PENDING_OVERRIDE"]),
  start_time: "08:00", end_time: "17:00", break_type: "LUNCH", is_paid: id % 2 === 0, latitude: -6.8, longitude: 39.28, radius_meters: 100, ssid: `Office ${id}`,
  request_type: "SHIFT_CHANGE", absent_days: 4, scope_type: "EMPLOYEE", scope_name: `Example Person ${id}`, shift_name: "Morning", policy_name: "Head office policy",
  device_name: "Main gate reader", sync_type: "LOGS", created_at: `${today}T05:05:00.000Z`, updated_at: `${today}T05:05:00.000Z`, is_active: id === 1,
})
const statuses: [RegExp, string[]][] = [
  [/exceptions/, ["OPEN"]],
  [/recalc|jobs/, ["PENDING", "COMPLETED", "FAILED"]],
  [/overtime/, ["PENDING_HR", "APPROVED"]],
  [/correction/, ["pending_hr_approval"]],
  [/generated/, ["DRAFT", "PUBLISHED"]],
  [/change-requests/, ["PENDING", "APPROVED"]],
  [/sync/, ["SUCCESS", "FAILED"]],
  [/mobile/, ["ACTIVE", "PENDING"]],
]

async function install(page: Page) {
  const user = await installDashboardFixture(page, "company", grants)
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    const values = statuses.find(([pattern]) => pattern.test(path))?.[1] ?? ["ACTIVE", "INACTIVE"]
    const rows = Array.from({ length: 30 }, (_, index) => ({ ...row(index + 1), status: pick(index, values) }))
    let json: unknown = { data: rows, items: rows, total: 30, meta: { page: 1, limit: 130, total: 30, totalItems: 30, totalPages: 1, total_pages: 1 } }
    if (["/api/auth/session", "/api/auth/me", "/api/users/me"].includes(path)) json = { ...user, data: user }
    else if (/status-counts|status-summary/.test(path)) json = {
      total: 30, counts: { OPEN: 30, RESOLVED: 0, IGNORED: 0, PRESENT: 20, ABSENT: 10 },
      ...(path.includes("daily-summaries") ? { dimensions: { primary: { PRESENT: 20, ABSENT: 10 }, punch: { MISSING_CHECK_OUT: 2 }, arrival: { LATE: 15 }, departure: {} } } : {}),
    }
    else if (path.endsWith("/attendance/periods/1")) json = { period: { id: 1, start_date: today, end_date: today, status: "UNDER_REVIEW" }, blockers: [], actions: [], absences: [] }
    else if (path.endsWith("/attendance/assignments/options")) json = Object.fromEntries(["BRANCH", "DEPARTMENT", "GROUP", "EMPLOYEE", "shifts", "policies", "timetables"].map((key) => [key, [{ id: 1, name: "Example" }]]))
    else if (path.endsWith("/attendance/assignments/conflicts") || path.endsWith("/attendance/assignments/override-conflicts")) json = []
    else if (/attendance\/assignments$|periods$|change-requests$|exemptions|overtime|my-schedule-change-requests$/.test(path)) json = rows
    else if (path.includes("/attendance/configuration-versions/")) json = { options: [{ id: 1, name: "Example" }], scheduled: [] }
    else if (path.endsWith("/rest-day-rotations/proposals") || path.endsWith("/attendance/working-time/issues")) json = []
    else if (path.endsWith("/attendance/review/unlinked-people")) json = {
      people: rows.map(({ id }) => ({ device_id: 1, device_name: "Main gate reader", employee_no: String(id), person_name: `Example Person ${id}`, punches: 3, first_date: today, last_date: today, suggested_employee_id: id })),
      employees: rows.map(({ id, name, employee_no }) => ({ id, name, employee_no, active: true, linked_devices: [] })),
    }
    else if (path.endsWith("/attendance/working-time/day-assignments")) json = rows.map((item) => ({ ...item, date: today, kind: pick(item.id, ["SHIFT", "ON_CALL", "STANDBY"]) }))
    else if (path.endsWith("/attendance/working-time/options")) json = { employees: [{ id: 1, name: "Example Person 1" }], shifts: [{ id: 1, name: "Morning" }], timezone: "Africa/Dar_es_Salaam" }
    else if (path.endsWith("/attendance/working-time/rules")) json = rows.map(({ id }) => ({ id, effective_on: today, max_daily_minutes: 600, max_weekly_minutes: 2700, min_shift_rest_minutes: null, min_weekly_rest_minutes: null, max_consecutive_days: 6, max_daily_availability_minutes: null, on_call_counts_as_work: false, standby_counts_as_work: false, block_period: true }))
    else if (path.endsWith("/rest-day-rotations/scopes")) json = [{ id: 1, name: "Example", type: "DEPARTMENT" }]
    else if (path.endsWith("/my-schedule-change-requests/shifts")) json = [{ id: 1, name: "Example" }]
    else if (path.endsWith("/rest-day-rotations")) json = [{ id: 1, department: "Operations", month: today, minimum_staff: 2, assignments: [{ date: today, employee_id: 1 }] }]
    else if (/notifications|cleanup|readiness|setup-status|inbox/.test(path)) json = { data: [] }
    await route.fulfill({ json })
  })
}

/** `table`: a full-height list. `form`: no table, so only the header is measured. */
const pages: { name: string; kind: "table" | "form" }[] = [
  ...[
    "daily-summaries", "processing-exceptions", "recalculation-jobs", "unmatched-logs", "device-sync-logs", "mobile-punches", "overtime", "correction-requests",
    "shifts", "scope-assignments", "timetables", "timetable-generated-schedules", "extra-shifts", "working-time",
    "policies", "holidays", "holiday-groups", "geofences", "wifi-networks", "checkpoints",
  ].map((name) => ({ name, kind: "table" as const })),
  ...["periods", "exemptions", "rest-day-rotations", "shift-schedules", "schedule-change-requests", "my-schedule-requests", "attendance-history", "schedule-preview", "corrections", "punch-action"]
    .map((name) => ({ name, kind: "form" as const })),
]
const selectedViews = process.env.ATTENDANCE_TEST_VIEWS?.split(",").map((view) => view.trim())

for (const [size, width, height] of [["mobile", 390, 844], ["tablet", 768, 1024], ["laptop", 1366, 768]] as const) {
  test(`Attendance headers and filters stay compact on ${size}`, async ({ page }) => {
    test.setTimeout(1_500_000)
    await page.setViewportSize({ width, height })
    await install(page)
    let current = ""
    const crashed: string[] = []
    page.on("console", (message) => { if (message.text().includes("boundary failure")) crashed.push(current) })
    for (const { name, kind } of pages.filter(({ name }) => !selectedViews || selectedViews.includes(name))) {
      current = name
      await test.step(name, async () => {
        await page.goto(`/dashboard/attendance/${name}`)
        await expect.soft(page, `${name} opens`).toHaveURL(new RegExp(`/attendance/${name}$`))
        const heading = page.locator("[data-dashboard-scroll] h1").first()
        await expect.soft(heading, `${name} heading`).toBeVisible({ timeout: 60_000 })
        const rows = size === "mobile"
          ? page.locator("[data-dashboard-scroll] ul[aria-label$=' list']").first()
          : page.locator("[data-dashboard-scroll] table[aria-label$=' table']").first()
        if (kind === "table") {
          await expect.soft(rows.locator(size === "mobile" ? "li" : "tbody tr").nth(1), `${name} rows`).toBeVisible({ timeout: 30_000 })
        }
        await page.waitForTimeout(500)
        const layout = await page.evaluate(([table, mobile]) => {
          const pane = document.querySelector("[data-dashboard-scroll]")!
          const card = pane.querySelector("h1")?.closest("section")
          const content = table
            ? pane.querySelector(mobile ? "ul[aria-label$=' list']" : "table[aria-label$=' table']")
            : null
          const top = card?.getBoundingClientRect().top ?? 0
          return {
            used: content ? content.getBoundingClientRect().top - top : null,
            width: card ? card.getBoundingClientRect().width / pane.clientWidth : 0,
            sideways: pane.scrollWidth - pane.clientWidth,
            pageScroll: pane.scrollHeight - pane.clientHeight,
          }
        }, [kind === "table", size === "mobile"] as const)
        console.log(`${size} ${name}: header+filters ${layout.used === null ? "-" : `${Math.round((layout.used / height) * 100)}%`}, page scroll ${layout.pageScroll}px`)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-${name}.png`, animations: "disabled" })
        expect.soft(layout.sideways, `${name} page does not scroll sideways`).toBeLessThanOrEqual(0)
        if (kind === "table") {
          expect.soft((layout.used ?? height) / height, `${name} header and filters`).toBeLessThanOrEqual(0.3)
          if (size !== "mobile") expect.soft(layout.pageScroll, `${name} table fits the page`).toBeLessThanOrEqual(1)
        }
      })
    }
    expect(crashed, "pages that showed the error screen").toEqual([])
  })
}

test("filters, status counts and drawers work from the compact header", async ({ page }) => {
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await install(page)
  const exceptionQueries: URLSearchParams[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith("/processing/exceptions")) exceptionQueries.push(url.searchParams)
  })
  const lastQuery = () => exceptionQueries.at(-1)
  await page.goto("/dashboard/attendance/processing-exceptions")
  const filters = page.getByRole("button", { name: /^Filters/ })
  await expect(filters).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => lastQuery()?.get("status")).toBe("OPEN")

  // Filters load only after Apply.
  await filters.click()
  await page.getByRole("combobox", { name: "Type", exact: true }).click()
  await page.getByRole("option").nth(1).click()
  expect(lastQuery()?.get("exception_type")).toBeFalsy()
  await page.getByRole("button", { name: "Apply", exact: true }).click()
  await expect.poll(() => lastQuery()?.get("exception_type")).toBeTruthy()
  await page.getByRole("button", { name: /^Remove filter Type/ }).click()
  await expect.poll(() => lastQuery()?.get("exception_type")).toBeFalsy()

  // The search loads on Enter and reloads when cleared.
  const search = page.getByRole("searchbox", { name: /Search punch problems/ })
  await search.fill("QA/1001")
  await search.press("Enter")
  await expect.poll(() => lastQuery()?.get("search")).toBe("QA/1001")

  await page.getByRole("group", { name: "Filter by status" }).getByRole("button", { name: /Resolved/ }).click()
  await expect.poll(() => lastQuery()?.get("status")).toBe("RESOLVED")
  await page.getByRole("button", { name: "Clear all" }).click()
  await expect.poll(() => lastQuery()?.get("status")).toBe("OPEN")

  await page.goto("/dashboard/attendance/recalculation-jobs")
  await page.getByRole("button", { name: "More actions" }).click({ timeout: 60_000 })
  await page.getByRole("menuitem", { name: "Rebuild" }).click()
  const rebuildDrawer = page.getByRole("dialog", { name: "Rebuild daily summaries" })
  await rebuildDrawer.getByRole("button", { name: "Start rebuild" }).click()
  await expect(rebuildDrawer.getByRole("alert")).toHaveText("Start date and end date are required.")
  for (const name of ["Select start date", "Select end date"]) {
    await rebuildDrawer.getByLabel(name, { exact: true }).click()
    await page.locator('[aria-current="date"]').getByRole("button").click()
  }
  const rebuild = page.waitForRequest((request) => request.method() === "POST" && request.url().includes("/daily-summaries/refresh"))
  await rebuildDrawer.getByRole("button", { name: "Start rebuild" }).click()
  await rebuild
  await expect(rebuildDrawer).toHaveCount(0)

  await page.goto("/dashboard/attendance/scope-assignments")
  await page.getByRole("button", { name: "New assignment" }).click({ timeout: 60_000 })
  const drawer = page.getByRole("dialog", { name: "New assignment" })
  await drawer.getByRole("combobox", { name: "Who" }).selectOption("COMPANY")
  await drawer.getByRole("combobox", { name: "Work schedule or shift" }).click()
  await drawer.getByRole("option", { name: "Example Shift", exact: true }).click()
  await drawer.getByLabel("Effective from").fill(today)
  await drawer.getByLabel("Reason").fill("New roster")
  const saved = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/attendance/assignments")
  await drawer.getByRole("button", { name: "Save assignment" }).click()
  expect((await saved).postDataJSON()).toMatchObject({ scope_type: "COMPANY", shift_id: 1, effective_from: today, reason: "New roster" })
  await expect(drawer).toHaveCount(0)

  await page.goto("/dashboard/attendance/overtime")
  await page.locator("[data-dashboard-scroll] ul[aria-label$=' list'] li").first().getByRole("button", { name: "Review" }).click({ timeout: 60_000 })
  const review = page.getByRole("dialog", { name: "Review overtime request" })
  await expect(review.getByRole("button", { name: "Reject" })).toBeDisabled()
  const decision = page.waitForRequest((request) => request.method() !== "GET" && /overtime/.test(request.url()))
  await review.getByRole("button", { name: "Approve" }).click()
  await decision
  await expect(review).toHaveCount(0)
})

test("every Filters popover fits and shows its buttons on a short screen", async ({ page }) => {
  test.setTimeout(900_000)
  // A 1920×1080 laptop at 150% zoom.
  await page.setViewportSize({ width: 1278, height: 560 })
  await install(page)
  let opened = 0
  for (const { name } of pages) {
    await test.step(name, async () => {
      await page.goto(`/dashboard/attendance/${name}`)
      await expect(page.locator("[data-dashboard-scroll] h1").first()).toBeVisible({ timeout: 60_000 })
      await page.waitForTimeout(500)
      // Colours come from the Fluent theme; without it a button is invisible.
      const unstyled = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-hrms-button-tone=brand]:not(:disabled)")]
        .filter((button) => button.offsetParent && ["rgba(0, 0, 0, 0)", "rgb(255, 255, 255)"].includes(getComputedStyle(button).backgroundColor))
        .map((button) => button.innerText))
      expect.soft(await unstyled(), `${name} buttons without a colour`).toEqual([])
      const filters = page.getByRole("button", { name: /^Filters/ })
      if (!(await filters.count())) return
      opened += 1
      await filters.first().click()
      const popover = page.getByRole("dialog", { name: "Filters" })
      await expect(popover).toBeVisible()
      await page.waitForTimeout(300)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/filters-${name}.png` })
      expect.soft(await unstyled(), `${name} popover buttons without a colour`).toEqual([])
      const apply = popover.getByRole("button", { name: "Apply", exact: true })
      if (await apply.count()) await expect.soft(apply, `${name} Apply on screen`).toBeInViewport({ ratio: 1 })
      const overflow = await popover.evaluate((element) => Math.max(...[element, ...element.querySelectorAll("div")]
        .filter((box) => ["auto", "scroll", "hidden"].includes(getComputedStyle(box).overflowX))
        .map((box) => box.scrollWidth - box.clientWidth)))
      expect.soft(overflow, `${name} popover sideways overflow`).toBeLessThanOrEqual(1)
    })
  }
  expect(opened).toBeGreaterThan(0)
})
