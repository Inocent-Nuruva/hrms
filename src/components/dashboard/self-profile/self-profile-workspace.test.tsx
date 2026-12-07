// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"

// Renders the whole workspace (hero, tabs, sections); slow machines need more than 5s.
vi.setConfig({ testTimeout: 30_000 })

const mocks = vi.hoisted(() => ({ request: vi.fn(), formOpen: vi.fn() }))
vi.mock("@/lib/admin-api", () => ({
  adminRequest: mocks.request,
  buildUrl: (path: string) => path,
  fileToBase64UploadDto: vi.fn(),
  resolveBackendMediaUrl: (value: string) => value,
}))
vi.mock("@/components/dashboard/profile-records/record-form-dialog", () => ({
  useRecordForm: () => ({ dialog: null, open: mocks.formOpen }),
}))
vi.mock("@/components/dashboard/profile-records/my-documents-section", () => ({
  MyDocumentsSection: () => <div>documents-section</div>,
}))
vi.mock("@/components/ui/fluent-toast-store", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock("@/components/ui/fluent-dialog-service", () => ({ fluentConfirm: vi.fn(), fluentPrompt: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }))

import { SelfProfileWorkspace, resolveSelfProfileTab, type SelfProfileSection, type SelfProfileTab } from "./self-profile-workspace"

const employee = {
  id: 15,
  employee_no: "EMP-015",
  first_name: "Asha",
  last_name: "Mushi",
  employment_status: "active",
  employment_type: "permanent",
  hire_date: "2024-02-01",
  contacts: [{ id: 3, contact_type: "personal", phone_number: "+255700000001", is_primary: true }],
  addresses: [],
  relatives: [{ id: 8, full_name: "Neema Mushi", relationship: "sister", phone: "+255700000002" }],
  identifications: [
    { id: 21, identification_type: "national_id", identification_number: "1990-0001" },
    { id: 22, identification_type: "tax_id", identification_number: "TIN-777" },
  ],
  bank_accounts: [],
  academic_qualifications: [],
  position_assignments: [{ id: 5, position: { name: "Accountant" }, status: "active", is_primary: true }],
}

let root: Root | null = null

async function render(tab: SelfProfileTab, changes: unknown[] = []) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  mocks.request.mockImplementation((path: string) =>
    Promise.resolve(path === "/api/me/profile-records/changes" ? changes : []),
  )
  const container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  function Workspace() {
    const [location, setLocation] = React.useState<{ tab: SelfProfileTab; section?: SelfProfileSection }>({ tab })
    return (
      <SelfProfileWorkspace
        employee={employee}
        currentUser={{ email: "asha@example.com" }}
        token="t"
        photoUrl=""
        activeTab={location.tab}
        requestedSection={location.section}
        onTabChange={(nextTab, section) => setLocation({ tab: nextTab, section })}
        onRefresh={vi.fn().mockResolvedValue(undefined)}
        openEditor={vi.fn()}
        profileUpdateRequests={[
          { id: 40, request_type: "PERSONAL_INFORMATION", status: "REJECTED", rejection_reason: "Name does not match ID" },
        ]}
        onSubmitRequest={vi.fn()}
        onCancelRequest={vi.fn()}
        requestBusy={false}
        pendingLeaveCount={1}
        pendingCorrectionsCount={0}
        scheduleSummary={[]}
        scheduleDays={[]}
      />
    )
  }
  await act(async () => root!.render(<Workspace />))
  return container
}

async function openSection(container: HTMLElement, id: SelfProfileSection) {
  const tab = container.querySelector<HTMLButtonElement>(`#self-profile-records-tab-${id}`)
  expect(tab).not.toBeNull()
  await act(async () => tab!.click())
  expect(tab?.getAttribute("aria-selected")).toBe("true")
  return container.querySelector("#self-profile-records-panel")!
}

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  document.body.innerHTML = ""
})

it("maps old profile links to the new tabs", () => {
  expect(resolveSelfProfileTab("records", "bank_accounts")).toBe("financial")
  expect(resolveSelfProfileTab("records", "emergency_contacts")).toBe("personal")
  expect(resolveSelfProfileTab(null, "work-schedule")).toBe("employment")
  expect(resolveSelfProfileTab("records", "documents")).toBe("documents")
  expect(resolveSelfProfileTab("records", null)).toBe("qualifications")
  expect(resolveSelfProfileTab("summary")).toBe("overview")
  expect(resolveSelfProfileTab("assignments")).toBe("employment")
  expect(resolveSelfProfileTab("updates")).toBe("requests")
  expect(resolveSelfProfileTab("personal")).toBe("personal")
  expect(resolveSelfProfileTab(undefined)).toBe("overview")
})

it("shows personal records and locks a record that is waiting for HR", async () => {
  const container = await render("personal", [
    { id: 1, record_type: "relative", record_id: 8, action: "UPDATE", status: "PENDING_HR" },
    { id: 2, record_type: "address", record_id: null, action: "CREATE", status: "PENDING_HR", requested_values: { city: "Arusha" } },
  ])
  const family = await openSection(container, "family-contacts")
  expect(family.textContent).toContain("Neema Mushi")
  expect(family.textContent).toContain("Awaiting HR")
  expect(family.querySelector('button[aria-label="Edit Next of kin / relative"]')).toBeNull()
  expect(family.textContent).not.toContain("Personal details")
  const contacts = await openSection(container, "contacts")
  expect(contacts.querySelector('button[aria-label="Edit Contact"]')).not.toBeNull()
  expect(contacts.textContent).not.toContain("Neema Mushi")
  expect((await openSection(container, "addresses")).textContent).toContain("1 new address record is waiting for HR approval")
  // Tax IDs live on the Financial tab, not under Identifications.
  const identifications = await openSection(container, "identifications")
  expect(identifications.textContent).toContain("1990-0001")
  expect(identifications.textContent).not.toContain("TIN-777")
})

it("adds a record through the shared form on the Personal tab", async () => {
  mocks.formOpen.mockResolvedValue(null)
  const container = await render("personal")
  const addresses = await openSection(container, "addresses")
  const addButtons = [...addresses.querySelectorAll("button")].filter((button) => button.textContent?.trim() === "Add address")
  expect(addButtons).toHaveLength(1)
  await act(async () => addButtons[0].click())
  expect(mocks.formOpen).toHaveBeenCalledWith(
    expect.arrayContaining([expect.objectContaining({ name: "address_type" })]),
    expect.objectContaining({ title: "Add Address", confirmLabel: "Add" }),
  )
})

it("shows tax numbers on the Financial tab and employment as read-only", async () => {
  const financial = await render("financial")
  const tax = await openSection(financial, "tax-and-social-security")
  expect(tax.textContent).toContain("TIN-777")
  expect(tax.textContent).toContain("Changes need HR approval")
  await act(async () => root?.unmount())
  root = null
  const employment = await render("employment")
  expect(employment.textContent).toContain("Employment details are managed by HR")
  const positions = await openSection(employment, "positions")
  expect(positions.textContent).toContain("Accountant")
  expect(positions.querySelector('button[aria-label^="Edit"]')).toBeNull()
})

it("shows the rejection reason and a resubmit action on the Requests tab", async () => {
  const container = await render("requests")
  expect(container.textContent).toContain("Name does not match ID")
  expect([...container.querySelectorAll("button")].some((button) => button.getAttribute("aria-label") === "Request again")).toBe(true)
})
