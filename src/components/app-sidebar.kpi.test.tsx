// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AppSidebar } from "./app-sidebar"

type Item = { title: string; url?: string; items?: Item[] }
const capture = vi.hoisted(() => {
  return { items: [] as Item[] }
})
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/kpi/scorecards",
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock("@/components/nav-main", () => ({
  NavMain: ({ items }: { items: Item[] }) => { capture.items = items; return <div data-testid="nav-main" /> },
}))
vi.mock("@/components/ui/sidebar", () => ({
  Sidebar: ({ children }: { children: React.ReactNode }) => <aside>{children}</aside>,
  SidebarContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SidebarRail: () => <div />,
  useSidebar: () => ({ isMobile: false, setOpenMobile: vi.fn() }),
}))
vi.mock("@/lib/notifications-store", () => ({
  useNotifications: () => ({ attentionItems: [], markAsRead: vi.fn() }),
}))
vi.mock("@/hooks/use-notification-attention", () => ({ useNotificationAttentionRoutes: () => [] }))
vi.mock("@/hooks/use-forbidden-route-guard", () => ({
  useForbiddenPrefixes: () => 0,
  useProbePlatformCompaniesAccess: () => undefined,
}))

let container: HTMLDivElement
let root: Root | undefined
beforeEach(() => {
  capture.items = []
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  container = document.createElement("div")
  document.body.appendChild(container)
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  container.remove()
  vi.unstubAllGlobals()
})

function kpiLinks(items: Item[]): string[] {
  return items.flatMap((item) => item.items ? kpiLinks(item.items) : item.url?.startsWith("/dashboard/kpi") ? [item.url] : [])
}

async function renderFor(role: string, permission: string | string[], accessMode: "admin" | "employee" = "admin") {
  await act(async () => {
    root = createRoot(container)
    root.render(<AppSidebar accessMode={accessMode} scope="company" roleNames={[role]} permissionLabels={Array.isArray(permission) ? permission : [permission]} identityReady />)
  })
  return kpiLinks(capture.items)
}

describe("existing sidebar KPI integration", () => {
  it("shows KPI navigation to company and branch managers without phase flags", async () => {
    const admin = await renderFor("COMPANY_ADMIN", ["data_scope:company", "kpi_assignments:read", "kpi:administer", "kpi:manage", "kpi:read", "kpi:self-service"])
    expect(admin).toContain("/dashboard/kpi")
    expect(capture.items.find((item) => item.title === "KPI & Performance")?.items?.map((item) => item.title)).toEqual(["My KPI & Performance", "KPI Management"])
    await act(async () => root?.unmount())
    root = undefined
    const branchManager = await renderFor("MANAGER", ["data_scope:branch", "kpi_assignments:read", "kpi:manage", "kpi:read"])
    expect(branchManager).toContain("/dashboard/kpi")
  })

  it("shows the full KPI group to company HR and scoped review links to managers", async () => {
    const admin = await renderFor("HR_ADMIN", ["data_scope:company", "kpi_assignments:read", "kpi:administer", "kpi:manage", "kpi:read"])
    expect(admin).toEqual(["/dashboard/kpi"])
    await act(async () => root?.unmount())
    root = undefined
    const manager = await renderFor("MANAGER", ["data_scope:department", "kpi_assignments:read", "kpi:manage", "kpi:read"])
    expect(manager).toContain("/dashboard/kpi")
  })

  it("shows assignment management to a custom role with a scoped KPI grant", async () => {
    const links = await renderFor("TEST", "kpi_assignments:read")
    expect(links).toContain("/dashboard/kpi")
    expect(capture.items.find((item) => item.title === "KPI & Performance")?.items?.map((item) => item.title)).toEqual(["KPI Management"])
  })

  it("keeps read-only management and employee navigation restrictive", async () => {
    const management = await renderFor("VIEWER", ["data_scope:company", "kpi_assignments:read", "kpi:read", "kpi_analytics:company-read"])
    expect(management).toEqual(["/dashboard/kpi"])
    expect(capture.items.find((item) => item.title === "KPI & Performance")?.items?.map((item) => item.title)).toEqual(["KPI Management"])
    await act(async () => root?.unmount())
    root = undefined
    const employee = await renderFor("EMPLOYEE", ["data_scope:self", "kpi:self-service"], "employee")
    expect(employee).toEqual([])
    expect(capture.items.find((item) => item.title === "KPI & Performance")?.items?.map((item) => item.title)).toEqual(["My KPI & Performance"])
  })
})


describe("employee-only sidebar", () => {
  it("shows personal daily work to employees and team reports to authorized managers", async () => {
    await renderFor("EMPLOYEE", ["data_scope:self"], "employee")
    const officialDutyLinks = () => capture.items
      .find((item) => item.title === "Official Duty & Activities")?.items
      ?.flatMap((group) => group.items?.map((item) => item.url) ?? [])
    expect(officialDutyLinks()).toContain("/dashboard/official-duty/daily-activities")
    expect(officialDutyLinks()).toContain("/dashboard/official-duty/my-field/visits")
    expect(officialDutyLinks()).not.toContain("/dashboard/official-duty/field/overview")
    await act(async () => root?.unmount())
    root = undefined
    await renderFor("MANAGER", ["work_activities:manager-review"], "admin")
    expect(officialDutyLinks()).toContain("/dashboard/official-duty/team-activities")
    await act(async () => root?.unmount())
    root = undefined
    await renderFor("MANAGER", ["data_scope:company"], "admin")
    expect(officialDutyLinks() ?? []).not.toContain("/dashboard/official-duty/team-activities")
  })
  it("keeps personal navigation and hides employee, leave and attendance administration", async () => {
    await renderFor("EMPLOYEE", ["data_scope:self", "employees:read", "leave_requests:read", "leave_balances:read", "leave_types:read", "attendance_summaries:read", "attendance_policies:read", "offboarding_requests:read"], "employee")
    function paths(items: Item[]): string[] { return items.flatMap((item) => [item.url ?? "", ...paths(item.items ?? [])]) }
    const links = paths(capture.items)
    expect(links).toContain("/dashboard/me/profile")
    expect(links.some((url) => url.startsWith("/dashboard/employees/"))).toBe(false)
    expect(links.some((url) => url.startsWith("/dashboard/leave-management/"))).toBe(false)
    expect(links).not.toContain("/dashboard/attendance/daily-summaries")
    expect(links).not.toContain("/dashboard/attendance/policies")
    expect(links.some((url) => url.startsWith("/dashboard/me/team/"))).toBe(false)
  })
})
