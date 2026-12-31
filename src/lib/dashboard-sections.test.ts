import { describe, expect, it } from "vitest"

import { resolveRequiredPermissions } from "@/lib/dashboard-permissions"
import {
  activitySectionTabGroups,
  attendanceLandingTabGroups,
  attendanceWorkspaceSectionTabGroups,
  employeeSectionTabGroups,
  findFirstAccessibleSectionUrl,
  notificationSectionTabGroups,
  managementKpiSectionTabGroups,
  mergedAttendanceViews,
  officialDutySectionTabGroups,
  operationsReportSectionTabGroups,
  toDoQueues,
} from "@/lib/dashboard-sections"

describe("attendance section selection", () => {
  const landingGroups = attendanceLandingTabGroups

  it("opens attendance operations for HR staff using the employee shell", () => {
    expect(
      findFirstAccessibleSectionUrl(
        landingGroups,
        ["attendance_summaries:read"],
        "employee",
      ),
    ).toBe("/dashboard/attendance/daily-summaries")
  })

  it("keeps ordinary employees in My Attendance", () => {
    expect(findFirstAccessibleSectionUrl(landingGroups, ["data_scope:self", "attendance_summaries:read"], "employee")).toBe(
      "/dashboard/attendance/attendance-history",
    )
  })

  it("keeps attendance to five workspaces besides My Attendance", () => {
    expect(attendanceWorkspaceSectionTabGroups.map(({ title }) => title)).toEqual([
      "My Attendance", "Daily Attendance", "To Review", "Schedules", "Month Close", "Settings",
    ])
    const settings = attendanceWorkspaceSectionTabGroups.find(({ title }) => title === "Settings")!
    expect([...new Set(settings.items.map(({ tab, title }) => tab ?? title))]).toEqual([
      "Shifts", "Work Schedules", "Rules", "Holidays", "Punch Locations", "System Logs",
    ])
  })

  it("sends every merged page to a page that is still in the menu", () => {
    const urls = attendanceWorkspaceSectionTabGroups.flatMap(({ items }) => items.map(({ url }) => url))
    for (const [merged, target] of Object.entries(mergedAttendanceViews)) {
      expect(urls, merged).toContain(`/dashboard/attendance/${target.split("?")[0]}`)
      expect(urls, merged).not.toContain(`/dashboard/attendance/${merged}`)
      expect(resolveRequiredPermissions(`/dashboard/attendance/${merged}`), merged).toEqual(
        resolveRequiredPermissions(`/dashboard/attendance/${target.split("?")[0]}`),
      )
    }
  })

  it("links correction approvals from Attendance only and keeps personal requests in My Attendance", () => {
    expect(toDoQueues.map(({ url }) => url)).not.toContain("/dashboard/attendance/correction-requests")
    expect(attendanceWorkspaceSectionTabGroups.flatMap(({ items }) => items.map(({ url }) => url)))
      .toContain("/dashboard/attendance/correction-requests")
    expect(attendanceWorkspaceSectionTabGroups[0]?.items).toContainEqual({
      title: "My Attendance Correction Requests",
      url: "/dashboard/attendance/corrections",
      tab: "My Requests",
    })
  })
})

describe("activity section navigation", () => {
  it("groups the three workspace tabs and opens requests by default", () => {
    expect(officialDutySectionTabGroups.flatMap((group) => group.items)).toEqual([
      { title: "Requests", url: "/dashboard/official-duty/activities" },
      { title: "Approvals", url: "/dashboard/official-duty/approvals" },
      { title: "Daily Reports", url: "/dashboard/official-duty/daily-activities" },
    ])
    expect(findFirstAccessibleSectionUrl(officialDutySectionTabGroups, [], "employee")).toBe("/dashboard/official-duty/activities")
    expect(activitySectionTabGroups[0]?.items).toEqual([
      { title: "My daily activities", url: "/dashboard/official-duty/daily-activities" },
      { title: "Team daily reports", url: "/dashboard/official-duty/team-activities" },
    ])
  })
})

describe("operations report navigation", () => {
  it("lists report pages together and respects route permissions for the first accessible page", () => {
    expect(operationsReportSectionTabGroups[0]?.items.map((item) => item.title)).toEqual([
      "Reports & Analytics",
      "Scheduled Reporting",
    ])
    expect(
      findFirstAccessibleSectionUrl(
        operationsReportSectionTabGroups,
        ["scheduled_reports:read"],
        "admin",
      ),
    ).toBe("/dashboard/operations/scheduled-reporting")
    expect(
      findFirstAccessibleSectionUrl(
        operationsReportSectionTabGroups,
        ["scheduled_reports:manage_smtp"],
        "admin",
      ),
    ).toBe("/dashboard/operations/scheduled-reporting")
  })
})

describe("notification navigation", () => {
  it("groups the inbox and delivery configuration together", () => {
    expect(notificationSectionTabGroups[0]?.items).toEqual([
      { title: "Current notifications", url: "/dashboard/operations/notifications" },
      { title: "Company broadcasts", url: "/dashboard/operations/broadcasts" },
      { title: "Mail / SMTP configuration", url: "/dashboard/smtp" },
      { title: "SMS configuration", url: "/dashboard/sms" },
    ])
  })
})

describe("employee section navigation", () => {
  it("separates personal employee pages from permission-controlled management", () => {
    expect(employeeSectionTabGroups.map((group) => group.title)).toEqual([
      "My employee workspace",
      "Employee management",
      "Joining & onboarding",
    ])
    expect(employeeSectionTabGroups[0]?.items).toContainEqual({
      title: "My Employee Profile",
      url: "/dashboard/me/profile",
    })
    expect(employeeSectionTabGroups[1]?.items).toContainEqual({
      title: "All Employees",
      url: "/dashboard/employees/all",
    })
    expect(employeeSectionTabGroups[2]?.items).toEqual([
      { title: "Invite", url: "/dashboard/employees/invite" },
      { title: "Registration", url: "/dashboard/employees/registration" },
      { title: "Onboarding", url: "/dashboard/employees/onboarding" },
      { title: "Contracts", url: "/dashboard/employees/contracts" },
      { title: "External workers", url: "/dashboard/employees/external-workers" },
      { title: "Letters", url: "/dashboard/employees/letters" },
      {
        title: "Salary approvals",
        url: "/dashboard/employees/salary-approvals",
      },
      { title: "Recruitment", url: "/dashboard/operations/recruitment" },
    ])
  })

  it("keeps promotion outside the employee tab groups", () => {
    const urls = employeeSectionTabGroups.flatMap((group) =>
      group.items.map((item) => item.url),
    )
    expect(urls).not.toContain("/dashboard/me/promotion")
  })
})


describe("KPI management navigation", () => {
  it("groups KPI tasks into short, navigable sections", () => {
    expect(managementKpiSectionTabGroups.map((group) => group.title)).toEqual([
      "Set up", "Assign & review", "Evaluate", "Insights", "Settings",
    ])
    expect(managementKpiSectionTabGroups[0]?.items[0]).toEqual({
      title: "KPI Library", url: "/dashboard/kpi",
    })
    expect(managementKpiSectionTabGroups.every((group) => group.items.length <= 3)).toBe(true)
  })
})
