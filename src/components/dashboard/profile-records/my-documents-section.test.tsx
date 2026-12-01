// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock("@/lib/admin-api", () => ({
  adminRequest: mocks.request,
  buildUrl: (path: string) => path,
  fileToBase64UploadDto: vi.fn(),
}))
vi.mock("@/components/dashboard/profile-records/record-form-dialog", () => ({
  useRecordForm: () => ({ dialog: null, open: vi.fn() }),
}))
vi.mock("@/components/ui/fluent-toast-store", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock("@/components/ui/fluent-dialog-service", () => ({ fluentConfirm: vi.fn() }))

import { MyDocumentsSection } from "./my-documents-section"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  document.body.innerHTML = ""
})

it("shows issued letters alongside profile documents without editable actions", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  mocks.request.mockImplementation((path: string) => Promise.resolve(path === "/api/me/documents"
    ? [{ id: 1, title: "Confirmation letter", document_type: "CONFIRMATION_LETTER", is_employee_letter: true }]
    : [{ id: 1, title: "Identity document", can_modify: true }]))
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(<MyDocumentsSection token="test-token" />) })
  expect(container.textContent).toContain("Identity document")
  expect(container.textContent).toContain("Confirmation letter")
  expect(container.querySelectorAll('button[aria-label="Edit document"]')).toHaveLength(1)
  const fetchMock = vi.fn().mockRejectedValue(new Error("test transport"))
  vi.stubGlobal("fetch", fetchMock)
  const letterButton = [...container.querySelectorAll("button")].find((button) => button.textContent === "Confirmation letter")
  expect(letterButton).toBeTruthy()
  await act(async () => { letterButton!.click() })
  expect(fetchMock).toHaveBeenCalledWith("/api/me/documents/1/download", expect.objectContaining({ headers: { Authorization: "Bearer test-token" } }))
  await act(async () => { root.unmount() })
})

it("keeps profile documents visible if the letters document endpoint fails", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  mocks.request.mockImplementation((path: string) => path === "/api/me/documents"
    ? Promise.reject(new Error("unavailable"))
    : Promise.resolve([{ id: 4, title: "Identity document", can_modify: true }]))
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(<MyDocumentsSection token="test-token" />) })
  expect(container.textContent).toContain("Identity document")
  await act(async () => { root.unmount() })
})
