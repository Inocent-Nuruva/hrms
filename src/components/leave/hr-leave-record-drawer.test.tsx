// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({
  previewHrLeaveRecord: vi.fn(),
  createHrLeaveRecord: vi.fn(),
  activateHrLeaveRecord: vi.fn(),
  updateHrLeaveRecord: vi.fn(),
  cancelHrLeaveRecord: vi.fn(),
  fileToBase64UploadDto: vi.fn(),
}))
vi.mock("@/lib/admin-api", () => api)
vi.mock("@/lib/error-alert", () => ({ showErrorAlert: vi.fn() }))
vi.mock("@/lib/session-client", () => ({
  readStoredSessionTokens: () => ({ accessToken: "t" }),
}))

import { HrLeaveRecordDrawer, type HrLeaveRecordMode } from "./hr-leave-record-drawer"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  Object.values(api).forEach((fn) => fn.mockReset())
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const request = {
  id: 41,
  leave_no: "LV-41",
  employee_id: 7,
  leave_type_id: 2,
  start_date: "2026-12-01",
  end_date: "2026-12-05",
  reason: "Family matters",
  status: "pending_hr",
  total_days: "5.00",
}

const preview = {
  leave_request_id: 41,
  current_status: "pending_hr",
  employee_id: 7,
  leave_type_id: 2,
  leave_type_name: "Annual Leave",
  start_date: "2026-12-01",
  end_date: "2026-12-05",
  duration_type: "full_day",
  total_days: 5,
  day_counting_method: "calendar_days",
  included_dates: [],
  excluded_dates: [],
  balance_impact: [
    {
      leave_type_id: 2,
      leave_type_name: "Annual Leave",
      leave_year: "2026",
      closed: false,
      available_before: 2,
      days_before: 0,
      days_after: 5,
      change_days: 5,
      available_after: -3,
    },
  ],
  requires_balance_override: true,
  clock_in_dates: ["2026-12-02"],
  manual_adjustment_dates: [],
  overlap: null,
  locked_period: null,
  closed_leave_year: false,
  can_save_draft: true,
  can_activate: true,
}

const wait = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })

async function open(mode: HrLeaveRecordMode, onSaved = vi.fn()) {
  await act(async () => {
    root.render(
      <HrLeaveRecordDrawer
        open
        mode={mode}
        request={request}
        employeeName="Asha Worker"
        leaveTypeName="Annual Leave"
        employeeOptions={[{ value: "7", label: "Asha Worker" }]}
        leaveTypeOptions={[{ value: "2", label: "Annual Leave" }]}
        onOpenChange={vi.fn()}
        onSaved={onSaved}
      />,
    )
  })
  await wait(450)
  return onSaved
}

const button = (label: string) =>
  Array.from(document.body.querySelectorAll("button")).find(
    (node) => node.textContent?.trim() === label,
  ) as HTMLButtonElement
const typeInto = (id: string, value: string) =>
  act(() => {
    const field = document.getElementById(id) as HTMLTextAreaElement
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(field, value)
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })

describe("HrLeaveRecordDrawer", () => {
  it("shows the balance going negative and needs a reason and clock-in confirmation before activating", async () => {
    api.previewHrLeaveRecord.mockResolvedValue(preview)
    api.activateHrLeaveRecord.mockResolvedValue({ id: 41, status: "approved" })
    const onSaved = await open("activate")

    expect(api.previewHrLeaveRecord).toHaveBeenCalledWith("t", {
      leave_request_id: 41,
      leave_type_id: 2,
      start_date: "2026-12-01",
      end_date: "2026-12-05",
    })
    const text = document.body.textContent ?? ""
    expect(text).toContain("This takes the balance below zero")
    expect(text).toContain("-3.00")
    expect(text).toContain("clocked in on 2026-12-02")
    expect(button("Activate leave").disabled).toBe(true)

    await typeInto("hr-leave-override", "Agreed with the manager")
    expect(button("Activate leave").disabled).toBe(true)
    await act(async () => {
      ;(document.body.querySelector('[role="checkbox"]') as HTMLButtonElement).click()
    })
    expect(button("Activate leave").disabled).toBe(false)

    await act(async () => {
      button("Activate leave").click()
    })
    expect(api.activateHrLeaveRecord).toHaveBeenCalledWith("t", 41, {
      leave_type_id: 2,
      start_date: "2026-12-01",
      end_date: "2026-12-05",
      reason: "Family matters",
      balance_override_reason: "Agreed with the manager",
      confirm_clock_in_conflicts: true,
      expected_total_days: 5,
    })
    expect(onSaved).toHaveBeenCalledWith("Leave activated.")
  })

  it("blocks activation when the dates overlap other leave", async () => {
    api.previewHrLeaveRecord.mockResolvedValue({
      ...preview,
      requires_balance_override: false,
      clock_in_dates: [],
      overlap: { leave_no: "LV-9", status: "approved" },
      can_activate: false,
      can_save_draft: false,
    })
    await open("activate")
    expect(document.body.textContent).toContain("Overlaps leave LV-9")
    expect(button("Activate leave").disabled).toBe(true)
  })

  it("requires the self-recording explanation even when the leave reason is blank", async () => {
    api.previewHrLeaveRecord.mockResolvedValue({
      ...preview,
      own_leave: true,
      requires_balance_override: false,
      clock_in_dates: [],
    })
    api.activateHrLeaveRecord.mockResolvedValue({ id: 41 })
    await open("activate")
    expect(document.body.textContent).toContain("This is your own leave")
    expect(button("Activate leave").disabled).toBe(true)
    await typeInto("hr-leave-reason", "")
    await typeInto("hr-leave-own-reason", "I am the only HR person")
    expect(button("Activate leave").disabled).toBe(false)
    await act(async () => {
      button("Activate leave").click()
    })
    expect(api.activateHrLeaveRecord).toHaveBeenCalledWith(
      "t",
      41,
      expect.objectContaining({ reason: "", own_leave_reason: "I am the only HR person" }),
    )
  })

  it("cancels with a reason and no preview", async () => {
    api.cancelHrLeaveRecord.mockResolvedValue({ message: "ok" })
    const onSaved = await open("cancel")
    expect(api.previewHrLeaveRecord).not.toHaveBeenCalled()
    expect(button("Cancel leave").disabled).toBe(true)
    await typeInto("hr-leave-cancel-reason", "Entered by mistake")
    await act(async () => {
      button("Cancel leave").click()
    })
    expect(api.cancelHrLeaveRecord).toHaveBeenCalledWith("t", 41, "Entered by mistake")
    expect(onSaved).toHaveBeenCalled()
  })
})
