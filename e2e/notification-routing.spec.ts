import { expect, test, type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

async function notifications(page: Page, platform: boolean, editable = true) {
  const grants = ["companies:read", "sms:read", "sms:settings-read", "sms:logs-read", "notifications:read", "notifications:settings-read", "notifications:mail-logs-read", "notifications:delivery-logs-read"]
  if (editable) grants.push("notifications:settings-update", "sms:settings-update")
  const user = await installDashboardFixture(page, platform ? "platform" : "company", grants)
  let gateway = { endpoint: "https://provider.example.invalid/send", approved_endpoints: ["https://provider.example.invalid/send"], username: "Example account", password_configured: true, password_storage_ready: true, shortcode: "HRMS", channel: "", enabled: true, source: "installation" }
  let companyGateway = { ...gateway, source: "company", username: "Company provider", shortcode: "COMPANY", tariff: { currency: "TZS", per_segment: "12.50" } }
  let template = { id: 5, title: "Leave notice", templateCode: "leave.notice", systemMessage: "Original message", status: "ACTIVE" }
  let rule = { id: 7, notificationType: "GENERAL", triggerEvent: "leave.notice", recipientType: "EMPLOYEE", channels: ["EMAIL"], priority: "MEDIUM", enabled: true, reminderBeforeMinutes: 10 }
  let scheduled: Record<string, unknown> | null = null
  await page.route("**/api/**", async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const patch = req.method() === "PATCH" ? req.postDataJSON() : null
    let json: unknown = {data: []}
    if (["/api/users/me","/api/auth/me","/api/auth/session"].includes(path)) json = {...user, data:user}
    if (path.endsWith("/notifications/automation/events")) {
      json = [{ code: "hr.leave.end_approaching", name: "Approved leave ending", module: "leave", allowedAudiences: ["EMPLOYEE", "HR"] }]
    } else if (path.endsWith("/notifications/automation/policies")) {
      json = scheduled ? [scheduled] : []
    } else if (path.endsWith("/notifications/automation/policies/hr.leave.end_approaching")) {
      const { version, enabled, ...settings } = patch
      scheduled = { event_code: "hr.leave.end_approaching", version: version + 1, enabled, settings }
      json = scheduled
    } else if (path.endsWith("/notifications/automation/reports")) {
      json = { summary: { rows: 1, notifications: 1, sms: 1, sms_segments: 2 }, smsCosts: [{ currency: "TZS", estimated: "25.00", messages: 1 }], rows: [{
        notification_id: 71, occurrence_id: null, recorded_at: "2026-12-11T07:30:00Z", event: "hr.leave.return_expected",
        channel: "SMS", status: "ACCEPTED", attempts: 1, provider: "FIXTURE", sms_segments: 2,
      }] }
    } else if (path.endsWith("/sms/platform/gateway")) {
      if (patch) gateway = {...gateway, shortcode:patch.shortcode}
      json = gateway
    } else if (path.endsWith("/sms/gateway")) {
      if (patch) companyGateway = { ...companyGateway, shortcode: patch.shortcode, tariff: patch.tariff }
      json = companyGateway
    } else if (path.endsWith("/global")) json = {isEnabled: true, platformEnabled:false, companyEnabled:true, effectiveEnabled:false}
    else if (path.endsWith("/mail-routing")) json = {mode:"redirected", environment:"test", test_recipient_count:2}
    else if (path.endsWith("/templates")) json = [template]
    else if (path.endsWith("/templates/5")) {
      if (patch) template = {...template,title: patch.title,systemMessage:patch.system_message}
      json = template
    } else if (path.endsWith("/rules")) json = [rule]
    else if (path.endsWith("/rules/7")) {
      if (patch) rule = {...rule,reminderBeforeMinutes:patch.reminder_before_minutes}
      json = rule
    }
    await route.fulfill({json})
  })
}

for (const [size,width,height] of [["desktop",1366,900],["mobile",390,844]] as const) {
  test(`configures the SMS gateway on ${size}`, async ({page}) => {
    await page.setViewportSize({width,height})
    await notifications(page,true)
    await page.goto("/dashboard/sms/platform", { waitUntil: "domcontentloaded", timeout: 90_000 })
    await expect(page.getByLabel("Provider account")).toHaveValue("Example account")
    await expect(page.getByLabel("Gateway password")).toHaveValue("")
    await page.getByLabel("Sender short code").fill("PAYROLL")
    const sent = page.waitForRequest(r => r.url().endsWith("/sms/platform/gateway") && r.method() === "PATCH")
    await page.getByRole("button",{name:"Save gateway"}).click()
    expect((await sent).postDataJSON()).not.toHaveProperty("password")
    await expect(page.getByText("SMS gateway saved.")).toBeVisible()
    await expect(page.getByLabel("Sender short code")).toHaveValue("PAYROLL")
  })
  test(`shows routing and edits notification templates and rules on ${size}`, async ({page}) => {
    await page.setViewportSize({width,height})
    await notifications(page,false)
    await page.goto("/dashboard/sms/overview", { waitUntil: "domcontentloaded", timeout: 90_000 })
    await expect(page.getByText(/Both switches must be on/)).toBeVisible()
    await expect(page.getByLabel("Provider account")).toHaveCount(0)
    await page.goto("/dashboard/operations/notifications", { waitUntil: "domcontentloaded", timeout: 90_000 })
    await page.getByRole("tab",{name:"Mail Logs",exact:true}).click()
    await expect(page.getByText(/redirected to 2 configured test recipients/)).toBeVisible()
    for (const kind of ["template","rule"] as const) {
      const tab = kind === "template" ? "Templates" : "Rules"
      await page.getByRole("tab",{name:tab,exact:true}).click()
      await page.getByRole("button",{name:"View",exact:true}).first().click()
      await page.getByRole("button",{name:"Edit "+kind,exact:true}).click()
      const form = page.getByRole("form",{name:"Edit "+kind})
      if (kind === "template") await form.getByRole("textbox",{name:/Title/}).fill("Changed notice")
      else await form.getByRole("spinbutton",{name:"Reminder before (minutes)",exact:true}).fill("0")
      const sent = page.waitForRequest(r => r.method() === "PATCH" && r.url().includes("/notifications/"+kind+"s/"))
      await form.getByRole("button",{name:"Save "+kind,exact:true}).click()
      expect((await sent).postDataJSON()).toMatchObject(kind === "template" ? {title:"Changed notice"} : {reminder_before_minutes:0})
      await expect(form).toHaveCount(0)
      await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click()
    }
  })
}

test("hides template mutation controls for read-only staff", async ({page}) => {
  await notifications(page,false,false)
  await page.goto("/dashboard/operations/notifications", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await page.getByRole("tab",{name:"Templates",exact:true}).click()
  await page.getByRole("button",{name:"View",exact:true}).first().click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await expect(page.getByRole("button",{name:"Edit template"})).toHaveCount(0)
  await expect(page.getByRole("button",{name:"Deactivate template"})).toHaveCount(0)
})

test("publishes a scheduled leave rule with more than one reminder", async ({ page }) => {
  await notifications(page, false)
  await page.goto("/dashboard/operations/notifications", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await page.getByRole("tab", { name: "Rules", exact: true }).click()
  await page.getByText("Scheduled reminders and birthday settings", { exact: true }).click()
  await page.getByText("Enable scheduled delivery", { exact: true }).click()
  await page.getByRole("button", { name: "Add offset", exact: true }).click()
  await page.getByRole("spinbutton", { name: "Offset 2", exact: true }).fill("-4320")
  const saved = page.waitForRequest(request => request.method() === "PATCH" &&
    request.url().endsWith("/notifications/automation/policies/hr.leave.end_approaching"))
  await page.getByRole("button", { name: "Save schedule", exact: true }).click()
  expect((await saved).postDataJSON()).toMatchObject({
    version: 0, enabled: true, channels: ["IN_APP"],
    slots: [{ offsetMinutes: 0 }, { offsetMinutes: -4320 }],
  })
  await expect(page.getByRole("button", { name: "Policy history", exact: true })).toBeVisible()
})

test("filters the notification report by channel and date", async ({ page }) => {
  await notifications(page, false)
  await page.goto("/dashboard/operations/notifications", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await page.getByRole("tab", { name: "Deliveries", exact: true }).click()
  await page.getByText("Notification reports and summary", { exact: true }).click()
  await page.getByLabel("From (UTC)").fill("2026-12-11")
  await page.getByLabel("Report channel", { exact: true }).selectOption("SMS")
  const requested = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/notifications/automation/reports"))
  await page.getByRole("button", { name: "Run report", exact: true }).click()
  const query = new URL((await requested).url()).searchParams
  expect(query.get("channel")).toBe("SMS")
  expect(query.get("from")).toBe("2026-12-11")
  await expect(page.getByRole("cell", { name: "hr.leave.return_expected" })).toBeVisible()
  await expect(page.getByText("Estimated SMS cost · TZS")).toBeVisible()
})

test("edits a company-specific SMS gateway and tariff", async ({ page }) => {
  await notifications(page, false)
  await page.goto("/dashboard/sms/overview", { waitUntil: "domcontentloaded", timeout: 90_000 })
  await page.getByText("Company gateway and SMS tariff", { exact: true }).click()
  await expect(page.getByLabel("Provider account")).toHaveValue("Company provider")
  await page.getByLabel("Sender short code").fill("NEWCOMPANY")
  await page.getByLabel("Cost per SMS segment").fill("18.25")
  const saved = page.waitForRequest(request => request.method() === "PATCH" && request.url().endsWith("/api/sms/gateway"))
  await page.getByRole("button", { name: "Save gateway" }).click()
  expect((await saved).postDataJSON()).toMatchObject({ shortcode: "NEWCOMPANY", tariff: { currency: "TZS", per_segment: "18.25" } })
  await expect(page.getByText("SMS gateway saved.")).toBeVisible()
})
