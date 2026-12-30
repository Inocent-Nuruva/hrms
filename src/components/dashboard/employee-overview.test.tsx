import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { EmployeeOverview, EmployeeOverviewMinimal, EmployeeOverviewMobile, type EmployeeOverviewData, type EmployeeOverviewLayout } from "./employee-overview"

const data: EmployeeOverviewData = {
  name: "Test Employee",
  initials: "TE",
  rolesLabel: "Employee",
  status: "Active",
  attendance: "Present",
  attendanceTone: "present",
  checkIn: "08:30 AM",
  checkOut: "05:00 PM",
  leaveLeft: "12",
  leaveTypes: "3",
  details: [
    { label: "Employee no.", value: "EMP-12" },
    { label: "Position", value: "Analyst" },
    { label: "Department", value: "Operations" },
    { label: "Branch", value: "Head Office" },
    { label: "Joined", value: "1 Nov 2026" },
  ],
  actions: [
    { href: "/dashboard/attendance", title: "My attendance", kind: "attendance" },
    { href: "/dashboard/me/documents", title: "My documents", kind: "documents" },
  ],
}

describe("employee overview layouts", () => {
  it.each(["classic", "split", "minimal"] as EmployeeOverviewLayout[])("shows the same employee data and permitted links in %s", (layout) => {
    const html = renderToStaticMarkup(<EmployeeOverview data={data} layout={layout} background="lavender" accent="#4338ca" />)
    expect(html).toContain(`data-overview-layout="${layout}"`)
    expect(html).toContain(`data-mobile-overview-layout="${layout}"`)
    expect(html).toContain("Test Employee")
    expect(html).toContain("EMP-12")
    expect(html).not.toContain("08:30 AM")
    expect(html).not.toContain("05:00 PM")
    expect(html).not.toContain("Check in")
    expect(html).not.toContain("Check out")
    expect(html).toContain("My documents")
    expect(html).toContain('href="/dashboard/me/documents"')
    expect(html).not.toContain("Request leave")
  })

  it("places joined beside department and branch across the last row in minimal", () => {
    const html = renderToStaticMarkup(<EmployeeOverviewMinimal data={data} />)
    expect(html.indexOf("Joined")).toBeLessThan(html.indexOf("Branch"))
    expect(html).toMatch(/col-span-2[^>]*><dt[^>]*>Branch/)
  })

  it.each(["classic", "split", "minimal"] as EmployeeOverviewLayout[])("shows leave values without check-in times in the %s mobile summary", (layout) => {
    const html = renderToStaticMarkup(<EmployeeOverviewMobile data={data} layout={layout} />)
    expect(html).toContain("Leave left")
    expect(html).toContain("Leave types")
    expect(html).not.toContain("Check in")
    expect(html).not.toContain("Check out")
    expect(html).toContain('href="/dashboard/attendance"')
  })

  it.each(["classic", "split"] as EmployeeOverviewLayout[])("keeps the illustrated shortcut icons in %s", (layout) => {
    const html = renderToStaticMarkup(<EmployeeOverview data={data} layout={layout} background="reference" accent="#4338ca" />)
    expect(html).toContain("classic-attendance.png")
    expect(html).toContain("classic-documents.png")
  })
})
