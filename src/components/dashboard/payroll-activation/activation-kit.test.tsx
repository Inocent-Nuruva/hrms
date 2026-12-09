// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { useKeyedData } from "./activation-kit"

vi.mock("@/components/dashboard/payroll-setup/payroll-setup-kit", () => ({
  readToken: () => "test-token",
  errorMessage: (cause: unknown) => cause instanceof Error ? cause.message : "Load failed",
}))

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

it("reloads a GET invalidated by a concurrent mutation without showing an abort warning", async () => {
  let rejectFirst!: (reason: Error) => void
  const load = vi.fn()
    .mockImplementationOnce(() => new Promise<{ name: string }>((_resolve, reject) => { rejectFirst = reject }))
    .mockResolvedValueOnce({ name: "fresh enrollment" })

  function Probe() {
    const { data, error } = useKeyedData<{ name: string }>(load, "enrollment-17")
    return <div>{error ?? data?.name ?? "Loading"}</div>
  }

  await act(async () => root.render(<Probe />))
  await act(async () => rejectFirst(new DOMException("The operation was aborted.", "AbortError")))

  expect(load).toHaveBeenCalledTimes(2)
  expect(container.textContent).toBe("fresh enrollment")
})
