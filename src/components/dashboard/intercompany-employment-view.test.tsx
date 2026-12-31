// @vitest-environment jsdom
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { IntercompanyEmploymentView } from "./intercompany-employment-view"

const calls = vi.hoisted(() => ({
  listIntercompanyHandoffs: vi.fn(),
  listIntercompanyReceivingCompanies: vi.fn(),
  saveIntercompanyHandoff: vi.fn(),
}))
vi.mock("@/lib/admin-api", () => calls)
vi.mock("@/lib/session-client", () => ({
  readStoredSessionTokens: () => ({ accessToken: "test-token" }),
}))
vi.mock("@/hooks/use-dashboard-actor", () => ({
  useDashboardActor: () => ({
    companyWidePermissionLabels: ["employee_movements:intercompany-review"],
  }),
}))
vi.mock("@/components/ui/app-drawer", () => ({
  AppDrawer: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div>{children}</div> : null,
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.resetAllMocks()
  calls.listIntercompanyHandoffs.mockResolvedValue([])
  calls.listIntercompanyReceivingCompanies.mockResolvedValue([
    { id: 9, name: "Authorized receiver" },
  ])
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function click(label: string) {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent === label,
  )
  expect(button).toBeDefined()
  await act(async () => button?.click())
}

it("offers only authorized receiving companies and clears the secondment end date when the mode changes", async () => {
  await act(async () => root.render(<IntercompanyEmploymentView />))
  await click("New handoff")
  expect(calls.listIntercompanyReceivingCompanies).toHaveBeenCalledWith("test-token")
  const [company, mode] = container.querySelectorAll("select")
  expect([...company.options].map(({ text }) => text)).toEqual([
    "Select company",
    "Authorized receiver",
  ])
  await act(async () => {
    mode.value = "SECONDMENT"
    mode.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(container.querySelectorAll('input[type="date"]')).toHaveLength(2)
  await act(async () => {
    mode.value = "EMPLOYER_CHANGE"
    mode.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(container.querySelectorAll('input[type="date"]')).toHaveLength(1)
})

it("requires the signed receiving contract when accepting a change of legal employer", async () => {
  calls.listIntercompanyHandoffs.mockResolvedValue([
    {
      id: 27,
      side: "RECEIVING",
      status: "SOURCE_APPROVED",
      mode: "EMPLOYER_CHANGE",
      source_company_id: 2,
      receiving_company_id: 9,
      effective_date: "2026-12-30",
    },
  ])
  await act(async () => root.render(<IntercompanyEmploymentView />))
  await click("Open")
  const action = container.querySelector("select")!
  await act(async () => {
    action.value = "ACCEPT_RECEIVING"
    action.dispatchEvent(new Event("change", { bubbles: true }))
  })
  const contract = [...container.querySelectorAll("label")].find((label) =>
    label.textContent?.includes("Signed receiving contract"),
  )
  expect(contract?.querySelector("input")?.required).toBe(true)
})
