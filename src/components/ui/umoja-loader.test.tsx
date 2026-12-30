// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { UmojaLoader } from "./umoja-loader"

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.useFakeTimers()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("UmojaLoader", () => {
  it("shows startup branding immediately and exposes its status to assistive technology", async () => {
    await act(async () => root.render(<UmojaLoader variant="startup" />))
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Umoja HRMS")
    expect(container.textContent).toContain("Preparing your workspace")
  })

  it("delays content loading to prevent a flash for a fast request", async () => {
    await act(async () => root.render(<UmojaLoader variant="content" label="Loading records" />))
    expect(container.querySelector('[role="status"]')).toBeNull()
    await act(async () => vi.advanceTimersByTime(159))
    expect(container.querySelector('[role="status"]')).toBeNull()
    await act(async () => vi.advanceTimersByTime(1))
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Loading records")
  })

  it("shows a compact action status and clears all loaders when work finishes or fails", async () => {
    await act(async () => root.render(<><UmojaLoader variant="action" label="Saving..." /><UmojaLoader variant="content" label="Loading another section" delayMs={0} /></>))
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(2)
    expect(container.textContent).toContain("Saving...")
    await act(async () => root.render(<p role="alert">Unable to save. Try again.</p>))
    expect(container.querySelector('[role="status"]')).toBeNull()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Unable to save")
  })
})
