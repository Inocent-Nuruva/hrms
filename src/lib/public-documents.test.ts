import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, it, vi } from "vitest"
import {
  approvedText,
  indexingOrigin,
  publishedDocuments,
} from "./public-documents"

afterEach(() => vi.unstubAllEnvs())
it.each(["development", "uat", "staging", "production"])(
  "requires a canonical production host and explicit indexing in %s",
  (appEnv) => {
    vi.stubEnv("APP_ENV", appEnv)
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("HRMS_PUBLIC_ORIGIN", "https://portal.example.test")
    vi.stubEnv("HRMS_PUBLIC_INDEXING", "false")
    expect(indexingOrigin("portal.example.test")).toBeNull()
    vi.stubEnv("HRMS_PUBLIC_INDEXING", "true")
    expect(indexingOrigin("other.example.test")).toBeNull()
    expect(indexingOrigin("portal.example.test")).toBe(
      appEnv === "production" ? "https://portal.example.test" : null,
    )
    vi.stubEnv("HRMS_PUBLIC_ORIGIN", "http://portal.example.test")
    expect(indexingOrigin("portal.example.test")).toBeNull()
  },
)

it("lists only configured documents with nonempty text", async () => {
  const folder = await mkdtemp(join(tmpdir(), "hrms-document-test-"))
  try {
    vi.stubEnv("HRMS_PRIVACY_POLICY_FILE", join(folder, "privacy.txt"))
    vi.stubEnv("HRMS_TERMS_FILE", join(folder, "terms.txt"))
    expect(await publishedDocuments()).toEqual([])
    await writeFile(join(folder, "privacy.txt"), "Sample notice for this test.")
    await writeFile(join(folder, "terms.txt"), " ")
    expect(await approvedText("privacy")).toBe("Sample notice for this test.")
    expect(await publishedDocuments()).toEqual(["privacy"])
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
