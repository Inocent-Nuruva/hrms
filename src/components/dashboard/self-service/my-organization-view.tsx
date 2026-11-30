"use client"

import Link from "next/link"
import {
  Briefcase16Regular,
  Building16Regular,
  Building20Regular,
  CalendarLtr16Regular,
  Person16Regular,
} from "@fluentui/react-icons"

import { useSelfEmployeeData } from "@/components/dashboard/employee-self-service-view"
import { SelfServicePage, SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import {
  RecordBadges,
  RecordFieldGrid,
  RecordTag,
  type ProfileRecordDisplay,
  type RecordFieldEntry,
} from "@/components/dashboard/employee-profile/profile-record-views"
import {
  ProfileErrorState,
  ProfileInfoCard,
  ProfileLoadingState,
  ProfileReadOnlyCollection,
  ProfileReadOnlyNote,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"
import {
  asRecord,
  asRecordArray,
  employeeDisplayName,
  formatLabelValue,
  formatProfileDate,
  readString,
} from "@/components/dashboard/employee-profile/profile-shared"
import type { AdminRecord } from "@/lib/admin-api"

const LINK_CLASS =
  "inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted"

function present(value: string | null | undefined): value is string {
  return Boolean(value && value.trim() && value !== "-" && value !== "—")
}

function nameOf(value: unknown, keys = ["name", "position_name", "department_name", "branch_name"]) {
  const record = asRecord(value)
  return record ? readString(record, keys) : "-"
}

function personName(record: AdminRecord | null) {
  if (!record) return "-"
  const direct = employeeDisplayName(record)
  if (present(direct)) return direct
  const user = asRecord(asRecord(record.company_user)?.user) ?? asRecord(record.user)
  return user ? employeeDisplayName(user) : readString(record, ["email"])
}

function isYes(value: unknown) {
  return value === true || value === "true" || value === 1
}

function fields(...entries: Array<[string, string | null | undefined]>): RecordFieldEntry[] {
  return entries.filter((entry): entry is [string, string] => present(entry[1])).map(([label, value]) => ({ label, value }))
}

/** Self-service: where I sit in the organization (read-only). */
export function MyOrganizationView() {
  const { loading, error, employee, refresh } = useSelfEmployeeData()

  const branch = employee ? asRecord(employee.primary_branch) ?? asRecord(employee.branch) : null
  const departments = employee
    ? [...asRecordArray(employee.departments), ...asRecordArray(employee.department_assignments)]
    : []
  const primaryDepartment =
    asRecord(employee?.primary_department) ??
    asRecord(departments.find((entry) => isYes(entry.is_primary))?.department) ??
    asRecord(departments[0]?.department)
  const departmentBranch = asRecord(primaryDepartment?.branch)
  const branchName = present(nameOf(branch)) ? nameOf(branch) : nameOf(departmentBranch)
  const positionName = nameOf(employee?.primary_position ?? employee?.position)
  const manager = asRecord(employee?.manager) ?? asRecord(employee?.supervisor)
  const managerName = personName(manager)
  const workLocation =
    [branch, departmentBranch].map((record) => (record ? readString(record, ["city", "address", "country"]) : "-")).find(present) ??
    (employee ? readString(employee, ["work_location", "workLocation"]) : "-")
  const status = employee ? readString(employee, ["employment_status", "status"]) : "-"
  const directReports = asRecordArray(employee?.direct_reports)
  const positions = asRecordArray(employee?.position_assignments)

  const reportingLine: ProfileRecordDisplay[] = [
    ...(manager
      ? [
          {
            key: "manager",
            heading: present(managerName) ? managerName : "Your manager",
            badges: <RecordBadges inline><RecordTag tone="primary">Reports to</RecordTag></RecordBadges>,
            fields: fields(
              ["Employee no.", readString(manager, ["employee_no"])],
              ["Position", nameOf(manager.primary_position ?? manager.position)],
              ["Email", readString(manager, ["email", "work_email"])],
            ),
          },
        ]
      : []),
    ...directReports.map((report, index) => ({
      key: `report-${String(report.id ?? index)}`,
      heading: personName(report),
      badges: <RecordBadges inline><RecordTag>Direct report</RecordTag></RecordBadges>,
      fields: fields(
        ["Employee no.", readString(report, ["employee_no"])],
        ["Position", nameOf(report.primary_position ?? report.position)],
        ["Status", formatLabelValue(readString(report, ["employment_status"]))],
      ),
    })),
  ]

  return (
    <SelfServicePage
      icon={Building20Regular}
      title="My organization"
      description="Your workplace, role and reporting line. HR keeps these details up to date."
      badges={present(status) ? <RecordStatusTag status={status} /> : null}
      actions={
        <Link href="/dashboard/me/profile?tab=employment" className={LINK_CLASS}>
          Employment details
        </Link>
      }
      facts={
        employee
          ? [
              { icon: <Building16Regular />, label: "Branch", value: present(branchName) ? branchName : "Not set", hint: present(workLocation) ? workLocation : null },
              { icon: <Briefcase16Regular />, label: "Department", value: present(nameOf(primaryDepartment)) ? nameOf(primaryDepartment) : "Not set", hint: present(positionName) ? positionName : null },
              { icon: <Person16Regular />, label: "Reports to", value: present(managerName) ? managerName : "Not set", hint: manager && present(readString(manager, ["employee_no"])) ? readString(manager, ["employee_no"]) : null },
              { icon: <CalendarLtr16Regular />, label: "Date joined", value: formatProfileDate(employee.hire_date ?? employee.joining_date), hint: formatLabelValue(readString(employee, ["employment_type"])) },
            ]
          : undefined
      }
    >
      {loading ? <ProfileLoadingState label="Loading organization details…" rows={2} /> : null}
      {!loading && error ? <ProfileErrorState message={error} onRetry={() => void refresh()} /> : null}
      {!loading && !error && !employee ? (
        <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
          Organization details are not available yet.
        </p>
      ) : null}
      {!loading && !error && employee ? (
        <SelfServiceStack>
          <ProfileInfoCard title="Placement" description="Where you work and what you do">
            <ProfileReadOnlyNote>These details are managed by HR. Contact HR if something here is not right.</ProfileReadOnlyNote>
            <RecordFieldGrid
              fields={fields(
                ["Company", nameOf(employee.company, ["name", "company_name"])],
                ["Branch", branchName],
                ["Department", nameOf(primaryDepartment)],
                ["Position", positionName],
                ["Grade", nameOf(employee.grade, ["name", "code"])],
                ["Work location", workLocation],
                ["Employment type", formatLabelValue(readString(employee, ["employment_type"]))],
                ["Date joined", formatProfileDate(employee.hire_date ?? employee.joining_date)],
              )}
            />
          </ProfileInfoCard>
          <ProfileReadOnlyCollection
            title="Reporting line"
            description={`${manager ? "Your manager" : "No manager set"}${directReports.length ? ` · ${directReports.length} direct report${directReports.length === 1 ? "" : "s"}` : ""}`}
            emptyMessage="No manager or direct reports are recorded for you yet."
            records={reportingLine}
          />
          <ProfileReadOnlyCollection
            title="Departments"
            emptyMessage="No department has been assigned yet."
            records={departments.map((entry, index) => {
              const department = asRecord(entry.department) ?? entry
              return {
                key: `department-${String(entry.id ?? index)}`,
                heading: present(nameOf(department)) ? nameOf(department) : "Department",
                badges: <RecordBadges inline isPrimary={isYes(entry.is_primary)} />,
                fields: fields(
                  ["Code", readString(department, ["code"])],
                  ["Branch", nameOf(department.branch)],
                  ["From", formatProfileDate(entry.start_date)],
                ),
              }
            })}
          />
          <ProfileReadOnlyCollection
            title="Positions"
            emptyMessage="No position has been assigned yet."
            records={positions.map((entry, index) => {
              const positionStatus = readString(entry, ["status"])
              return {
                key: `position-${String(entry.id ?? index)}`,
                heading: present(nameOf(entry.position)) ? nameOf(entry.position) : "Position",
                badges: (
                  <RecordBadges inline isPrimary={isYes(entry.is_primary)}>
                    {present(positionStatus) ? <RecordStatusTag status={positionStatus} /> : null}
                  </RecordBadges>
                ),
                fields: fields(
                  ["Assignment", formatLabelValue(readString(entry, ["assignment_type"]))],
                  ["Start", formatProfileDate(entry.start_date)],
                  ["End", formatProfileDate(entry.end_date)],
                ),
              }
            })}
          />
        </SelfServiceStack>
      ) : null}
    </SelfServicePage>
  )
}
