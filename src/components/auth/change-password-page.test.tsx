// @vitest-environment jsdom
import * as React from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import ChangePasswordPage from "@/pages/change-password"
import { authService } from "@/services/authService"
import { getSessionSnapshot, persistAuthSession } from "@/lib/auth-session-store"

const router = vi.hoisted(() => ({
  isReady: true,
  query: {} as Record<string, string>,
  replace: vi.fn(),
}))

vi.mock("next/router", () => ({ useRouter: () => router }))
vi.mock("next/head", () => ({ default: () => null }))
vi.mock("@/components/animate-ui/components/buttons/theme-toggler", () => ({
  ThemeTogglerButton: () => null,
}))
vi.mock("@/components/ui/border-beam", () => ({ BorderBeam: () => null }))
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }))
vi.mock("@/components/auth/ChangePasswordForm", () => ({
  ChangePasswordForm: ({
    onSubmit,
  }: {
    onSubmit: (payload: { currentPassword: string; newPassword: string; confirmPassword: string }) => Promise<void>
  }) => (
    <button
      type="button"
      onClick={() =>
        void onSubmit({
          currentPassword: "Tmp#Pass9word",
          newPassword: "Personal#Pass2026",
          confirmPassword: "Personal#Pass2026",
        })
      }
    >
      submit
    </button>
  ),
}))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let assign: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  assign = vi.fn()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, assign, reload: vi.fn() },
  })
  persistAuthSession({ accessToken: "temporary-session", refreshToken: "old-refresh" }, null)
})

afterEach(async () => {
  await React.act(async () => root.unmount())
  container.remove()
  window.localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const submit = async () => {
  await React.act(async () => root.render(<ChangePasswordPage />))
  await React.act(async () => container.querySelector("button")!.click())
}

it("keeps the employee signed in with the new session and continues to the page they wanted", async () => {
  router.query = { required: "1", next: "/dashboard/leave" }
  vi.spyOn(authService, "changePassword").mockResolvedValue({
    data: { accessToken: "new-access", refreshToken: "new-refresh" },
  } as never)

  await submit()

  expect(authService.changePassword).toHaveBeenCalledWith(
    expect.objectContaining({ currentPassword: "Tmp#Pass9word", newPassword: "Personal#Pass2026" }),
    "temporary-session",
  )
  expect(getSessionSnapshot().tokens).toEqual({ accessToken: "new-access", refreshToken: "new-refresh" })
  expect(assign).toHaveBeenCalledWith("/dashboard/leave")
  expect(assign).not.toHaveBeenCalledWith("/login")
})

it("never continues to an outside address", async () => {
  router.query = { required: "1", next: "//evil.example/dashboard" }
  vi.spyOn(authService, "changePassword").mockResolvedValue({
    accessToken: "new-access",
    refreshToken: "new-refresh",
  } as never)

  await submit()

  expect(assign).toHaveBeenCalledWith("/dashboard")
})
