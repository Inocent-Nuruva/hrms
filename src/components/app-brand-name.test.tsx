import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AppBrandName } from "./app-brand-name"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("product brand", () => {
  it("shows the first word extra bold and the second in normal weight", () => {
    expect(renderToStaticMarkup(<AppBrandName />)).toBe(
      '<span><span class="font-extrabold">Umoja</span> <span class="font-normal">HRMS</span></span>',
    )
  })

  it("adds the environment label to browser titles only", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENV_LABEL", "UAT")
    vi.resetModules()
    const brand = await import("@/lib/brand")
    expect(brand.APP_TITLE).toBe("Umoja HRMS UAT")
    expect(brand.APP_NAME).toBe("Umoja HRMS")
  })
})
