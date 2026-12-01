import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import * as sections from "@/lib/dashboard-sections"
import { resolveRequiredPermissions } from "@/lib/dashboard-permissions"
import type { DashboardSectionTabGroup } from "@/lib/dashboard-sections"

// Route access is fail-closed: a menu URL with no permission rule is hidden
// from every user. This keeps every registered menu item reachable by the
// roles that hold its permission.

function sectionUrls() {
  const urls = new Set<string>()
  for (const value of Object.values(sections)) {
    if (!Array.isArray(value)) continue
    for (const entry of value as Array<DashboardSectionTabGroup | { url?: string }>) {
      if ("items" in entry && Array.isArray(entry.items)) entry.items.forEach((item) => urls.add(item.url))
      else if ("url" in entry && typeof entry.url === "string") urls.add(entry.url)
    }
  }
  return urls
}

function sidebarUrls() {
  const source = readFileSync(path.join(__dirname, "../components/app-sidebar.tsx"), "utf8")
  return new Set(Array.from(source.matchAll(/url:\s*"([^"]+)"/g), (match) => match[1]))
}

describe("navigation registry", () => {
  const all = Array.from(new Set([...sectionUrls(), ...sidebarUrls()]))
    .map((url) => url.split(/[?#]/)[0])
    // "/dashboard" itself is always allowed (handled before the rule lookup).
    .filter((url) => url.startsWith("/dashboard/"))

  it("registers menu URLs", () => {
    expect(all.length).toBeGreaterThan(100)
  })

  it.each(all)("%s has a permission rule", (url) => {
    expect(resolveRequiredPermissions(url)).not.toBeUndefined()
  })
})
