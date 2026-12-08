// @vitest-environment jsdom
import React, { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { HrProfileRecordApprovals } from "./profile-records"

const mocks = vi.hoisted(() => ({ request: vi.fn(), prompt: vi.fn() }))
vi.mock("@/lib/admin-api", () => ({ adminRequest: mocks.request }))
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 3 } }) }))
vi.mock("@/components/dashboard/profile-records/record-form-dialog", () => ({ useRecordForm: vi.fn() }))
vi.mock("@/components/ui/fluent-toast-store", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock("@/components/ui/fluent-dialog-service", () => ({ fluentConfirm: vi.fn(), fluentPrompt: mocks.prompt }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it("reviews only the selected employee’s pending records and refreshes the profile after approval", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const queue = "/api/hr/profile-record-changes?status=PENDING_HR&employee_id=42"
  const review = "/api/hr/profile-record-changes/9/approve"
  const ownRequest = { id: 10, status: "PENDING_HR", action: "CREATE", record_label: "Contact", requested_by_user_id: 3 }
  const employeeRequest = { id: 9, status: "PENDING_HR", action: "UPDATE", record_label: "Bank account", requested_by_user_id: 4 }
  mocks.request.mockResolvedValueOnce([ownRequest, employeeRequest])
    .mockResolvedValueOnce({ status: "APPLIED" })
    .mockResolvedValueOnce([ownRequest])
  mocks.prompt.mockResolvedValue("")
  const refreshProfile = vi.fn().mockResolvedValue(undefined)
  const container = document.createElement("div")
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(<HrProfileRecordApprovals token="test-token" employeeId={42} onApproved={refreshProfile} />)
    })
    const buttons = [...container.querySelectorAll("button")].filter((button) => button.textContent === "Approve")
    expect(container.textContent).toContain("Requires another reviewer")
    expect(buttons).toHaveLength(1)
    await act(async () => { buttons[0].click() })
    expect(mocks.request.mock.calls.map(([url]) => url)).toEqual([queue, review, queue])
    expect(refreshProfile).toHaveBeenCalledOnce()
    expect(container.textContent).not.toContain("bank account")
  } finally {
    await act(async () => { root.unmount() })
  }
})
