// @vitest-environment jsdom
import * as React from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"

import { OvertimeRequestsPanel } from "./overtime-requests-panel"

const api = vi.hoisted(() => ({
  listHrOvertimeRequests: vi.fn().mockResolvedValue([{
    id: 7,
    employee_name: "Example Employee",
    hrReviewBlockedReason: "The requester and line manager cannot perform the HR review.",
  }]),
  listMyOvertimeRequests: vi.fn(),
  listManagerOvertimeRequests: vi.fn(),
  createMyOvertimeRequest: vi.fn(),
  decideOvertimeRequest: vi.fn(),
}))
vi.mock("@/lib/admin-api", () => api)
vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "light", resolvedTheme: "light" }) }))
vi.mock("@/hooks/use-dashboard-actor", () => ({
  useDashboardActor: () => ({ ready: true, permissionLabels: ["overtime_requests:hr-review"] }),
}))
vi.mock("@/lib/auth-session-store", () => {
  const session = { tokens: { accessToken: "test-token" }, user: { employeeLinked: false } }
  return {
    getSessionSnapshot: () => session,
    getServerSessionSnapshot: () => session,
    subscribeSession: () => () => {},
  }
})

it("opens the HR queue for an unlinked reviewer and explains why a request is blocked", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)

  try {
    await React.act(async () => root.render(<OvertimeRequestsPanel />))
    expect(api.listHrOvertimeRequests).toHaveBeenCalledWith("test-token")
    expect(api.listMyOvertimeRequests).not.toHaveBeenCalled()
    expect(api.listManagerOvertimeRequests).not.toHaveBeenCalled()
    expect(container.textContent).toContain("HR approvals")
    expect(container.textContent).toContain("The requester and line manager cannot perform the HR review.")
    expect([...container.querySelectorAll("button")].some((button) => button.textContent === "Review")).toBe(false)
  } finally {
    await React.act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
