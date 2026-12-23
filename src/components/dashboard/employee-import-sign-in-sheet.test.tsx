// @vitest-environment jsdom
import * as React from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { EmployeeImportSignInSheet } from "@/components/dashboard/employee-import-sign-in-sheet"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import {
  downloadEmployeeImportSignInSheet,
  getEmployeeImportSignInSheetStatus,
} from "@/lib/admin-api"

vi.mock("@/lib/admin-api", () => ({
  getEmployeeImportSignInSheetStatus: vi.fn(),
  downloadEmployeeImportSignInSheet: vi.fn(),
}))
vi.mock("@/components/ui/fluent-dialog-service", () => ({
  fluentConfirm: vi.fn(),
}))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  URL.createObjectURL = vi.fn(() => "blob:sheet")
  URL.revokeObjectURL = vi.fn()
})

afterEach(async () => {
  await React.act(async () => root.unmount())
  container.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const render = () =>
  React.act(async () =>
    root.render(<EmployeeImportSignInSheet token="hr-token" batchId="IMPORT-1" />),
  )

it("offers the sheet for employees waiting for a temporary password and downloads it after confirmation", async () => {
  vi.mocked(getEmployeeImportSignInSheetStatus)
    .mockResolvedValueOnce({ eligibleCount: 63, lastIssuedAt: null, lastIssuedCount: null })
    .mockResolvedValueOnce({ eligibleCount: 63, lastIssuedAt: "2026-12-22T08:00:00.000Z", lastIssuedCount: 63 })
  vi.mocked(fluentConfirm).mockResolvedValue(true)
  vi.mocked(downloadEmployeeImportSignInSheet).mockResolvedValue({
    blob: new Blob(["xlsx"]),
    filename: "IMPORT-1-sign-in-sheet.xlsx",
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})

  await render()
  expect(container.textContent).toContain("63 employees waiting for a temporary password")

  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("Download"))!
  await React.act(async () => button.click())

  expect(fluentConfirm).toHaveBeenCalledWith(
    expect.stringContaining("This gives 63 employees a temporary password"),
    expect.objectContaining({ title: "Download sign-in sheet" }),
  )
  expect(downloadEmployeeImportSignInSheet).toHaveBeenCalledWith("hr-token", "IMPORT-1")
  expect(click).toHaveBeenCalled()
  // Reloaded: a second download warns that the earlier sheet stops working.
  expect(container.textContent).toContain("Last issued")
  expect(container.textContent).toContain("Issue again")
})

it("does not download when HR cancels", async () => {
  vi.mocked(getEmployeeImportSignInSheetStatus).mockResolvedValue({
    eligibleCount: 2,
    lastIssuedAt: "2026-12-22T08:00:00.000Z",
    lastIssuedCount: 5,
  })
  vi.mocked(fluentConfirm).mockResolvedValue(false)

  await render()
  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("Issue again"))!
  await React.act(async () => button.click())

  expect(fluentConfirm).toHaveBeenCalledWith(
    expect.stringContaining("the earlier sheet stops working"),
    expect.anything(),
  )
  expect(downloadEmployeeImportSignInSheet).not.toHaveBeenCalled()
})

it("stays hidden when nobody is waiting or HR lacks the permission", async () => {
  vi.mocked(getEmployeeImportSignInSheetStatus).mockResolvedValueOnce({
    eligibleCount: 0,
    lastIssuedAt: null,
    lastIssuedCount: null,
  })
  await render()
  expect(container.textContent).toBe("")

  vi.mocked(getEmployeeImportSignInSheetStatus).mockRejectedValueOnce(
    Object.assign(new Error("Forbidden"), { status: 403 }),
  )
  await React.act(async () =>
    root.render(<EmployeeImportSignInSheet token="hr-token" batchId="IMPORT-2" />),
  )
  expect(container.textContent).toBe("")
})

it("asks again when another request cancels the status check", async () => {
  vi.mocked(getEmployeeImportSignInSheetStatus)
    .mockRejectedValueOnce(new DOMException("The operation was aborted.", "AbortError"))
    .mockResolvedValueOnce({ eligibleCount: 63, lastIssuedAt: null, lastIssuedCount: null })

  await render()

  expect(getEmployeeImportSignInSheetStatus).toHaveBeenCalledTimes(2)
  expect(container.textContent).toContain("63 employees waiting for a temporary password")
})

it("shows a failed status check with a retry instead of hiding the sheet", async () => {
  vi.mocked(getEmployeeImportSignInSheetStatus)
    .mockRejectedValueOnce(
      Object.assign(new Error("The service is temporarily unavailable."), { status: 503 }),
    )
    .mockResolvedValueOnce({ eligibleCount: 4, lastIssuedAt: null, lastIssuedCount: null })

  await render()
  expect(container.textContent).toContain("The service is temporarily unavailable.")

  const retry = [...container.querySelectorAll("button")].find((item) => item.textContent === "Retry")!
  await React.act(async () => retry.click())

  expect(container.textContent).toContain("4 employees waiting for a temporary password")
})
