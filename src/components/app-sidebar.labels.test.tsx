// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AppSidebar, resolveDashboardSearchItems } from "./app-sidebar"
import allPermissions from "@/lib/permission-catalogue.json"
import { isSelfServiceDashboardRoute, PAYE_SETUP_PATH, PAYROLL_SETUP_PATH, PENSION_SETUP_PATH } from "@/lib/dashboard-nav"
import { Alert24Regular, Clock24Regular, CoinMultiple24Regular, DataTrending24Regular } from "@fluentui/react-icons"

type Item = { title: string; url?: string; icon?: React.ComponentType; items?: Item[] }
const capture = vi.hoisted(() => {
  return { items: [] as Item[] }
})
const collapseControl = vi.hoisted(() => ({ toggleSidebar: vi.fn() }))
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock("@/components/nav-main", () => ({
  NavMain: ({ items }: { items: Item[] }) => { capture.items = items; return <div data-testid="nav-main" /> },
}))
vi.mock("@/components/ui/sidebar", () => ({
  Sidebar: ({ children }: { children: React.ReactNode }) => <aside>{children}</aside>,
  SidebarContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SidebarRail: () => <div />,
  useSidebar: () => ({ isMobile: false, setOpenMobile: vi.fn(), toggleSidebar: collapseControl.toggleSidebar }),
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
  collapseControl.toggleSidebar.mockClear()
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

const CANONICAL_MODULE_NAMES = [
  "Bank directory",
  "KPI & Performance", "Forms & Feedback", "To do", "Access Control", "Attendance", "Branches",
  "Companies", "Departments", "Employees", "Assets", "My space", "My Promotion", "Leave Management", "Probation", "Field",
  "My Documents",
  "Finance", "Movements", "Positions", "Structure", "Reports & Analytics", "Notifications", "Insights",
  "Data protection", "Official Duty & Activities",
]

async function topLevelTitles(role: string, permissions: string[], accessMode: "admin" | "employee") {
  await act(async () => {
    root = createRoot(container)
    root.render(<AppSidebar accessMode={accessMode} scope="company" roleNames={[role]} permissionLabels={permissions} identityReady />)
  })
  const titles = capture.items.map((item) => item.title)
  await act(async () => root?.unmount())
  root = undefined
  return titles
}

describe("sidebar module labels follow accessible workspaces", () => {
  it("keeps navigation empty until identity resolves without a second loader", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="admin" scope="company" identityReady={false} />)
    })
    expect(container.textContent).not.toContain("Loading navigation")
    expect(container.querySelector('[data-testid="nav-main"]')).toBeNull()
  })

  it("offers a personal dashboard to linked HR and admin users only", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="admin" scope="company" homeDashboardKind="hr" employeeLinked identityReady permissionLabels={["data_scope:company", "employees:read"]} />)
    })
    expect(capture.items).toContainEqual(expect.objectContaining({ title: "My dashboard", url: "/dashboard/me" }))
    expect(resolveDashboardSearchItems({ scope: "company", accessMode: "admin", homeDashboardKind: "hr", employeeLinked: true, permissionLabels: ["data_scope:company"] }))
      .toContainEqual(expect.objectContaining({ title: "My dashboard", url: "/dashboard/me" }))
    await act(async () => root?.unmount())
    root = undefined
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="admin" scope="company" homeDashboardKind="hr" employeeLinked={false} identityReady permissionLabels={["data_scope:company"]} />)
    })
    expect(capture.items.some((item) => item.url === "/dashboard/me")).toBe(false)
  })

  it("uses the restored Fluent icons across employee and HR modules", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="admin" scope="company" homeDashboardKind="hr" employeeLinked identityReady permissionLabels={["data_scope:company", "employees:read", "kpi:read", "kpi:self-service", "employee_finance:products-read"]} />)
    })
    expect(capture.items.find((item) => item.title === "To do")?.icon).toBe(Alert24Regular)
    expect(capture.items.find((item) => item.title === "Attendance")?.icon).toBe(Clock24Regular)
    expect(capture.items.find((item) => item.title === "KPI & Performance")?.icon).toBe(DataTrending24Regular)
    expect(capture.items.find((item) => item.title === "Finance")?.icon).toBe(CoinMultiple24Regular)
  })

  it("keeps the Umoja brand and keyboard accessible collapse control in the existing sidebar", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="employee" scope="company" roleNames={["EMPLOYEE"]} permissionLabels={["data_scope:self"]} identityReady />)
    })
    expect(container.querySelector('[aria-label="Umoja HRMS"]')).not.toBeNull()
    const collapse = container.querySelector<HTMLButtonElement>('button[aria-label="Collapse navigation"]')
    expect(collapse?.type).toBe("button")
    await act(async () => collapse?.click())
    expect(collapseControl.toggleSidebar).toHaveBeenCalledOnce()
  })
  it.each([
    ["PAYE", PAYE_SETUP_PATH],
    ["Pension", PENSION_SETUP_PATH],
  ])("keeps %s searchable under Payroll Setup without a separate menu link", async (title, url) => {
    const permissionLabels = ["payroll:config-read", "data_scope:company"]
    await topLevelTitles("Payroll reader", permissionLabels, "admin")
    const payrollItems = capture.items.find((item) => item.title === "Finance")?.items
      ?.find((item) => item.title === "Payroll")?.items ?? []
    expect(payrollItems).toContainEqual(expect.objectContaining({ title: "Setup", url: PAYROLL_SETUP_PATH }))
    expect(payrollItems).not.toContainEqual(expect.objectContaining({ url }))
    expect(resolveDashboardSearchItems({ scope: "company", accessMode: "admin", permissionLabels }))
      .toContainEqual(expect.objectContaining({
        title: `Finance / Payroll / Setup / ${title}`,
        url,
        keywords: expect.arrayContaining([`${title.toLowerCase()} setup`]),
      }))

    expect(resolveDashboardSearchItems({ scope: "company", accessMode: "admin", permissionLabels: ["payroll:profiles-read", "data_scope:company"] }))
      .not.toContainEqual(expect.objectContaining({ url }))
  })

  it("hides employee-specific links when the membership has no employee record", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="employee" scope="company" roleNames={["EMPLOYEE"]} permissionLabels={["data_scope:self"]} employeeLinked={false} identityReady />)
    })
    const urls = (items: Item[]): string[] => items.flatMap((item) => [item.url ?? "", ...urls(item.items ?? [])])
    expect(urls(capture.items).filter((url) => url !== "/dashboard/to-do" && isSelfServiceDashboardRoute(url))).toEqual([])
    const search = resolveDashboardSearchItems({ scope: "company", accessMode: "employee", permissionLabels: ["data_scope:self"], employeeLinked: false })
    expect(search.filter((item) => item.url !== "/dashboard/to-do" && isSelfServiceDashboardRoute(item.url))).toEqual([])
  })
  it("does not advertise the removed Access review page", async () => {
    const permissionLabels = ["company_dashboard:read", "access_review:read"]
    expect(await topLevelTitles("AUDITOR", permissionLabels, "admin")).not.toContain("Access Control")
    expect(resolveDashboardSearchItems({ scope: "company", accessMode: "admin", permissionLabels }))
      .not.toContainEqual(expect.objectContaining({ url: "/dashboard/access-review" }))

    expect(await topLevelTitles("Custom role", [...permissionLabels, "roles:read"], "admin"))
      .toContain("Access Control")
  })

  const roles: Array<[string, string[], "admin" | "employee"]> = [
    ["EMPLOYEE", ["data_scope:self"], "employee"],
    ["MANAGER", ["data_scope:department", "self_service_requests:manager_review", "manager_team:read"], "employee"],
    ["MANAGER", ["data_scope:department", "self_service_requests:manager_review", "manager_team:read", "company_dashboard:read"], "admin"],
    ["HR_ADMIN", ["data_scope:company", "employees:read", "attendance_summaries:read", "leave_requests:read", "company_dashboard:read", "dashboard:hr"], "admin"],
    ["COMPANY_ADMIN", ["data_scope:company", "company_dashboard:read", "company_users:read", "dashboard:hr", "dashboard:management"], "admin"],
    ["Custom role", ["data_scope:company", "company_dashboard:read", "dashboard:management"], "admin"],
  ]

  it.each(roles)("%s (%s, %s mode) only sees canonical module names", async (role, permissions, mode) => {
    const titles = await topLevelTitles(role, permissions, mode)
    expect(titles.length).toBeGreaterThan(0)
    for (const title of titles) expect(CANONICAL_MODULE_NAMES).toContain(title)
    expect(titles).not.toContain("My attendance")
    expect(titles).not.toContain("My profile")
  })

  it("shows a direct My space link for employees with only a personal workspace", async () => {
    const titles = await topLevelTitles("EMPLOYEE", ["data_scope:self"], "employee")
    expect(titles).toContain("Attendance")
    expect(titles).toContain("My space")
    expect(titles).toContain("My Documents")
    expect(titles).not.toContain("Employees")

    const search = resolveDashboardSearchItems({ scope: "company", accessMode: "employee", permissionLabels: ["data_scope:self"] })
    expect(search.find((item) => item.url === "/dashboard/me/profile")?.title).toBe("My space / My Employee Profile")
  })

  it("shows My Documents directly to a company HR user with an employee profile", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="admin" scope="company" roleNames={["HR_MANAGER"]} permissionLabels={["data_scope:company", "employees:read"]} employeeLinked identityReady />)
    })
    expect(capture.items.find((item) => item.title === "My Documents")?.url).toBe("/dashboard/me/documents")
  })

  it("keeps Employees for HR users with employee management workspaces", async () => {
    const titles = await topLevelTitles("HR_MANAGER", ["data_scope:company", "employees:read"], "admin")
    expect(titles).toContain("Employees")
    expect(titles).not.toContain("My space")
  })

  it("shows payroll approvals in To do for a reviewer without payroll management permissions", async () => {
    const permissionLabels = ["data_scope:self"]
    await act(async () => {
      root = createRoot(container)
      root.render(<AppSidebar accessMode="employee" scope="company" permissionLabels={permissionLabels} identityReady />)
    })
    const url = "/dashboard/payroll/approvals"
    expect(capture.items.find((item) => item.title === "To do")?.items).toContainEqual({
      title: "My payroll approvals",
      url,
    })
    const search = resolveDashboardSearchItems({ scope: "company", accessMode: "employee", permissionLabels })
    expect(search).toContainEqual(expect.objectContaining({ title: "To do / My payroll approvals", url }))
    expect(search).not.toContainEqual(expect.objectContaining({ url: "/dashboard/payroll/enrollment" }))
  })

  it("shows Official Duty to employees with Business Trips access", async () => {
    const titles = await topLevelTitles(
      "EMPLOYEE",
      ["data_scope:self", "attendance_business_trips:read"],
      "employee",
    )
    expect(titles).toContain("Official Duty & Activities")
  })
})

describe("search labels follow the sidebar's Module / Group / Page path", () => {
  const GENERAL = ["Dashboard", "Settings", "Help"]
  const cases: Array<[string, "admin" | "employee", string[], ("company" | "platform")?]> = [
    ["platform admin", "admin", ["data_scope:company", ...allPermissions], "platform"],
    ["employee", "employee", ["data_scope:self"]],
    ["company admin", "admin", ["data_scope:company"]],
    ["fully permitted HR", "admin", ["data_scope:company", ...allPermissions]],
    ["fully permitted employee shell", "employee", ["data_scope:company", ...allPermissions]],
  ]
  it.each(cases)("every %s search label starts with a sidebar module name", (_label, accessMode, permissionLabels, scope = "company") => {
    const allowed = [...CANONICAL_MODULE_NAMES, ...GENERAL, ...(scope === "platform" ? ["Roles & Permissions", "Public policies"] : [])]
    const items = resolveDashboardSearchItems({ scope, permissionLabels, accessMode })
    expect(items.length).toBeGreaterThan(0)
    const offenders = items.map((item) => item.title).filter((title) => !allowed.includes(title.split(" / ")[0]))
    expect(offenders).toEqual([])
  })
})
