import { beforeEach, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: { scope: "company", employeeLinked: false } as { scope: string; employeeLinked: boolean; companyId?: number },
  loadPhoto: vi.fn(),
}))
vi.mock("@/lib/auth-session-store", () => ({
  getSessionSnapshot: () => ({ user: state.user }),
  getServerSessionSnapshot: () => ({ user: null }),
  subscribeSession: () => () => {},
}))
vi.mock("@/lib/session-client", () => ({
  readStoredSessionTokens: () => ({ accessToken: "token" }),
  SESSION_CLEARED_EVENT: "session-cleared",
}))
vi.mock("@/lib/admin-api", () => ({ getMyProfilePhotoUrl: state.loadPhoto }))

import { ensureMyProfilePhotoUrl, getCachedMyProfilePhotoUrl, invalidateMyProfilePhoto } from "./my-profile-photo"

beforeEach(() => {
  state.user = { scope: "company", employeeLinked: false }
  state.loadPhoto.mockReset()
  invalidateMyProfilePhoto()
})

it("does not request an employee photo for an unlinked account", async () => {
  expect(await ensureMyProfilePhotoUrl("token")).toBeNull()
  expect(state.loadPhoto).not.toHaveBeenCalled()
})

it("loads the photo when the membership is linked", async () => {
  state.user.employeeLinked = true
  state.loadPhoto.mockResolvedValue("/photo.png")
  expect(await ensureMyProfilePhotoUrl("token")).toBe("/photo.png")
  expect(state.loadPhoto).toHaveBeenCalledWith("token")
})

it("clears the previous company's photo and discards an in-flight response after switching", async () => {
  state.user = { scope: "company", employeeLinked: true, companyId: 1 }
  state.loadPhoto.mockResolvedValueOnce("/company-a.png")
  await ensureMyProfilePhotoUrl("first")
  expect(getCachedMyProfilePhotoUrl()).toBe("/company-a.png")

  let finish!: (url: string) => void
  state.loadPhoto.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve }))
  const pending = ensureMyProfilePhotoUrl("first", { force: true })
  await vi.waitFor(() => expect(state.loadPhoto).toHaveBeenCalledTimes(2))

  state.user = { scope: "company", employeeLinked: true, companyId: 2 }
  expect(getCachedMyProfilePhotoUrl()).toBeNull()
  finish("/company-a-late.png")
  expect(await pending).toBeNull()
  state.loadPhoto.mockResolvedValueOnce(null)
  expect(await ensureMyProfilePhotoUrl("second")).toBeNull()
})
