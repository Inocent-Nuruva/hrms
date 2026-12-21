// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, hydrateRoot, type Root } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NavMain } from "./nav-main"

const navigation = vi.hoisted(() => ({ path: "/dashboard/employees/onboarding", push: vi.fn(), setOpenMobile: vi.fn() }))
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.path,
  useRouter: () => ({ push: navigation.push }),
}))
vi.mock("@/components/ui/sidebar", () => ({
  useSidebar: () => ({ isMobile: true, setOpenMobile: navigation.setOpenMobile }),
}))

const items = [
  { title: "Branches", url: "/dashboard/branches" },
  { title: "Employees", items: [{ title: "Joining & onboarding", url: "/dashboard/employees/onboarding" }] },
  { title: "Reports", url: "/dashboard/reports", disabled: true },
]
let container: HTMLDivElement
let root: Root | undefined

beforeEach(() => {
  vi.clearAllMocks()
  navigation.path = "/dashboard/employees/onboarding"
  localStorage.clear()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })))
  container = document.createElement("div")
  document.body.appendChild(container)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  container.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function pinControl(label: string) {
  const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  expect(button).not.toBeNull()
  return button!
}

describe("sidebar navigation pin controls", () => {
  it("closes the previous accordion when another group opens", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<NavMain items={[
        { title: "Employees", items: [
          { title: "Onboarding", url: "/dashboard/employees/onboarding" },
          { title: "Directory", url: "/dashboard/employees/all" },
        ] },
        { title: "KPI Management", items: [
          { title: "Library", url: "/dashboard/kpi" },
          { title: "Scorecards", url: "/dashboard/kpi/scorecards" },
        ] },
      ]} />)
    })
    expect(JSON.parse(localStorage.getItem("hrms.sidebar.fluent-open-groups.v1")!)).toEqual(["category:Employees"])
    const kpiGroup = Array.from(container.querySelectorAll<HTMLButtonElement>(".fui-NavCategoryItem"))
      .find((button) => button.textContent?.includes("KPI Management"))!
    await act(async () => kpiGroup.click())
    expect(JSON.parse(localStorage.getItem("hrms.sidebar.fluent-open-groups.v1")!)).toEqual(["category:KPI Management"])
  })

  it("retains the module name when only one permitted destination remains", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<NavMain items={[{ title: "Employees", items: [{ title: "My profile", url: "/dashboard/me/profile" }] }]} />)
    })
    const link = container.querySelector<HTMLButtonElement>('button[value="/dashboard/me/profile"]')!
    expect(link.textContent).toContain("Employees")
    expect(link.textContent).not.toContain("My profile")
    await act(async () => link.click())
    expect(navigation.push).toHaveBeenCalledWith("/dashboard/me/profile")
  })
  it("shows KPI & Performance as a direct link when only the personal destination is available", async () => {
    navigation.path = "/dashboard/me/kpi/overview"
    await act(async () => {
      root = createRoot(container)
      root.render(<NavMain items={[{
        title: "KPI & Performance",
        url: "/dashboard/me/kpi/overview",
        items: [{ title: "My KPI & Performance", url: "/dashboard/me/kpi/overview" }],
      }]} />)
    })
    expect(container.querySelector('[data-active-category="true"]')).toBeNull()
    expect(container.textContent).toContain("KPI & Performance")
    expect(container.querySelector('button[value="/dashboard/me/kpi/overview"]')).not.toBeNull()
  })
  it("keeps a KPI detail route inside the active existing sidebar group", async () => {
    navigation.path = "/dashboard/kpi/scorecards/42"
    await act(async () => {
      root = createRoot(container)
      root.render(<NavMain items={[{
        title: "KPI Management",
        url: "/dashboard/kpi",
        items: [
          { title: "KPI Library", url: "/dashboard/kpi" },
          { title: "Scorecards", url: "/dashboard/kpi/scorecards" },
          { title: "Analytics", url: "/dashboard/kpi/analytics" },
        ],
      }]} />)
    })
    expect(container.querySelector('[data-active-category="true"]')?.textContent).toContain("KPI Management")
    expect(container.querySelector('button[value="/dashboard/kpi/scorecards"]')).not.toBeNull()
    expect(localStorage.getItem("hrms.sidebar.fluent-open-groups.v1")).toContain("KPI Management")
  })
  it("keeps pin controls separate from navigation for top-level, nested and favourite items", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<NavMain items={items} attentionUrls={["/dashboard/branches"]} />)
    })
    expect(container.querySelector("button button, button a, a button")).toBeNull()
    expect(container.querySelector('[aria-label="Branches needs attention"]')).not.toBeNull()
    for (const [title, pinnedTitle] of [["Branches", "Branches"], ["Employees", "Joining & onboarding"]]) {
      const pin = pinControl(`Pin ${title}`)
      expect(pin.parentElement?.closest("button")).toBeNull()
      await act(async () => pin.click())
      expect(pinControl(`Unpin ${pinnedTitle}`).getAttribute("aria-pressed")).toBe("true")
      expect(container.querySelector("button button")).toBeNull()
    }
    expect(navigation.push).not.toHaveBeenCalled()
    expect(navigation.setOpenMobile).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem("hrms.sidebar.pinned-links.v1")!)).toEqual([
      "/dashboard/branches", "/dashboard/employees/onboarding",
    ])
    await act(async () => pinControl("Unpin Branches").click())
    expect(pinControl("Pin Branches").getAttribute("aria-pressed")).toBe("false")
    const destination = container.querySelector<HTMLButtonElement>('button[value="/dashboard/branches"]')!
    await act(async () => destination.click())
    expect(navigation.push).toHaveBeenCalledWith("/dashboard/branches")
    expect(navigation.setOpenMobile).toHaveBeenCalledWith(false)
  })

  it("keeps disabled destinations disabled after pinning", async () => {
    await act(async () => {
      root = createRoot(container)
      root.render(<NavMain items={items} />)
    })
    await act(async () => pinControl("Pin Reports").click())
    const destination = container.querySelector<HTMLButtonElement>('button[value="/dashboard/reports"]')!
    expect(destination.disabled).toBe(true)
    await act(async () => destination.click())
    expect(navigation.push).not.toHaveBeenCalled()
  })

  it("hydrates server markup without invalid nesting or recoverable errors", async () => {
    const recoverable = vi.fn()
    const consoleError = vi.spyOn(console, "error")
    container.innerHTML = renderToString(<NavMain items={items} />)
    await act(async () => {
      root = hydrateRoot(container, <NavMain items={items} />, { onRecoverableError: recoverable })
    })
    expect(recoverable).not.toHaveBeenCalled()
    expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/cannot contain|cannot be a descendant|hydration/i)
    expect(container.querySelector("button button")).toBeNull()
  })
})
