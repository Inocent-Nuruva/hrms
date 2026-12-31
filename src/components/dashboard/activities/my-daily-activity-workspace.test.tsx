// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { MyDailyActivityWorkspace } from "./my-daily-activity-workspace"

const api = vi.hoisted(() => ({
  getMyActivitiesToday: vi.fn(), getMyActivityReport: vi.fn(), listMyActivities: vi.fn(),
  listMyActivityCategories: vi.fn(), listMyActivityKpiAssignments: vi.fn(),
  listMyDocuments: vi.fn(), addMyActivityEvidence: vi.fn(), uploadMyDocument: vi.fn(), fileToBase64UploadDto: vi.fn(),
  updateMyActivityEntry: vi.fn(),
}))
vi.mock("@/lib/admin-api", () => ({ ...api, addMyActivityEntry: vi.fn(), submitMyActivityReport: vi.fn() }))
vi.mock("@/lib/kpi-session", () => ({ readKpiToken: () => "token" }))
vi.mock("@/components/dashboard/self-service/self-service-page", () => ({ SelfServicePage: ({ actions, children }: { actions: React.ReactNode; children: React.ReactNode }) => <div>{actions}{children}</div> }))

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals() })

it("shows the return reason and corrects a ratio on the original activity", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const entry = { id: 8, title: "Client visits", status: "COMPLETED", kpiAssignmentId: 31, kpiMeasurement: { numerator: 2, denominator: 4 }, evidence: [{ id: 1, documentId: 12 }] }
  const report = { id: 5, activityDate: "2026-12-03", status: "RETURNED_FOR_CORRECTION", managerComments: "Please correct the completed count.", entries: [entry] }
  api.getMyActivitiesToday.mockResolvedValue(report)
  api.listMyActivityCategories.mockResolvedValue([])
  api.listMyActivityKpiAssignments.mockResolvedValue([{ id: 31, name: "Visits", activityAggregation: "ratio" }])
  api.updateMyActivityEntry.mockResolvedValue({ ...report, entries: [{ ...entry, kpiMeasurement: { numerator: 3, denominator: 4 } }] })
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => { root.render(<MyDailyActivityWorkspace />) })
    expect(container.textContent).toContain(report.managerComments)
    const button = (name: string) => [...container.querySelectorAll("button")].find((node) => node.textContent === name)!
    await act(async () => { button("Edit KPI details").click() })
    const completed = [...container.querySelectorAll("input")].find((input) => input.value === "2")!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(completed, "3")
      completed.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(async () => { button("Save KPI details").click() })
    expect(api.updateMyActivityEntry).toHaveBeenCalledWith("token", 5, 8, { kpi_assignment_id: 31, kpi_measurement: { numerator: 3, denominator: 4 } })
    expect(container.textContent).toContain("Evidence attached: 1")
  } finally { await act(async () => root.unmount()); container.remove() }
})

it("opens an earlier report and loads KPI choices for its date", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const today = { id: 5, activityDate: "2026-12-03", status: "DRAFT", entries: [] }
  const earlier = { id: 4, activityDate: "2026-12-01", status: "APPROVED", employeeSummary: "Earlier work", entries: [{ id: 8, title: "Old activity", description: "Done", status: "COMPLETED" }] }
  api.getMyActivitiesToday.mockResolvedValue(today)
  api.listMyActivityCategories.mockResolvedValue([])
  api.listMyActivityKpiAssignments.mockResolvedValue([])
  api.listMyActivities.mockResolvedValue([earlier])
  api.getMyActivityReport.mockResolvedValue(earlier)
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => { root.render(<MyDailyActivityWorkspace />) })
    const button = (text: string) => [...container.querySelectorAll("button")].find((node) => node.textContent?.includes(text))!
    await act(async () => { button("View report history").click() })
    expect(api.listMyActivities).toHaveBeenCalledWith("token", { page: 1, limit: 20 })
    await act(async () => { button("2026-12-01").click() })
    expect(api.getMyActivityReport).toHaveBeenCalledWith("token", 4)
    expect(api.listMyActivityKpiAssignments).toHaveBeenCalledWith("token", "2026-12-01")
    expect(container.textContent).toContain("Old activity")
    expect(container.textContent).toContain("Earlier work")
    expect(container.textContent).not.toContain("Record an activity")
  } finally { await act(async () => root.unmount()); container.remove() }
})

it("allows an employee to attach one of their documents to a draft activity", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const draft = { id: 5, activityDate: "2026-12-03", status: "DRAFT", entries: [{ id: 8, title: "Client meeting", description: "Visited client", status: "COMPLETED", evidence: [] }] }
  api.getMyActivitiesToday.mockResolvedValue(draft)
  api.listMyActivityCategories.mockResolvedValue([])
  api.listMyActivityKpiAssignments.mockResolvedValue([])
  api.listMyDocuments.mockResolvedValue([{ id: 12, title: "Meeting note" }])
  api.addMyActivityEvidence.mockResolvedValue({ ...draft, entries: [{ ...draft.entries[0], evidence: [{ id: 1, documentId: 12 }] }] })
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => { root.render(<MyDailyActivityWorkspace />) })
    const button = (text: string) => [...container.querySelectorAll("button")].find((node) => node.textContent?.includes(text))!
    await act(async () => { button("Add evidence").click() })
    expect(api.listMyDocuments).toHaveBeenCalledWith("token")
    const dropdown = [...container.querySelectorAll('[role="combobox"]')].find((node) => node.textContent?.includes("Choose a document")) as HTMLElement
    await act(async () => { dropdown.click() })
    const option = [...document.querySelectorAll('[role="option"]')].find((node) => node.textContent === "Meeting note") as HTMLElement
    await act(async () => { option.click() })
    await act(async () => { button("Attach document").click() })
    expect(api.addMyActivityEvidence).toHaveBeenCalledWith("token", 8, { document_id: 12 })
    expect(container.textContent).toContain("Evidence attached: 1")
  } finally { await act(async () => root.unmount()); container.remove() }
})

it("requires a reason before deferring an activity", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  api.getMyActivitiesToday.mockResolvedValue({ id: 5, activityDate: "2026-12-03", status: "DRAFT", entries: [{ id: 8, title: "Client meeting", description: "Visit", status: "PLANNED" }] })
  api.listMyActivityCategories.mockResolvedValue([])
  api.listMyActivityKpiAssignments.mockResolvedValue([])
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => { root.render(<MyDailyActivityWorkspace />) })
    const button = (text: string) => [...container.querySelectorAll("button")].find((node) => node.textContent?.includes(text))!
    await act(async () => { button("Change status").click() })
    const section = container.querySelector('[aria-label="Change activity status"]')!
    await act(async () => { (section.querySelector('[role="combobox"]') as HTMLElement).click() })
    const deferred = [...document.querySelectorAll('[role="option"]')].find((node) => node.textContent === "DEFERRED") as HTMLElement
    await act(async () => { deferred.click() })
    await act(async () => { button("Save status").click() })
    expect(container.textContent).toContain("Enter a reason for deferring this activity.")
    expect(api.updateMyActivityEntry).not.toHaveBeenCalled()
    const textareas = section.querySelectorAll("textarea")
    api.updateMyActivityEntry.mockResolvedValue({ id: 5, activityDate: "2026-12-03", status: "DRAFT", entries: [{ id: 8, title: "Client meeting", description: "Visit", status: "DEFERRED", deferReason: "Client unavailable" }] })
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textareas[1], "Client unavailable")
      textareas[1].dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(async () => { button("Save status").click() })
    expect(api.updateMyActivityEntry).toHaveBeenCalledWith("token", 5, 8, expect.objectContaining({ status: "DEFERRED", defer_reason: "Client unavailable" }))
  } finally { await act(async () => root.unmount()); container.remove() }
})
