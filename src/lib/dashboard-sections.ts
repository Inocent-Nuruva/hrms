import {
  canAccessDashboardRoute,
  type DashboardAccessMode,
} from "@/lib/dashboard-permissions";

export type DashboardSectionTab = {
  title: string;
  url: string;
};

export type DashboardSectionTabGroup = {
  title?: string;
  items: DashboardSectionTab[];
};

const employeeOperationsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Employee management",
    items: [
      { title: "All Employees", url: "/dashboard/employees/all" },
      { title: "Inactive Employees", url: "/dashboard/employees/inactive" },
      {
        title: "Profile Updates",
        url: "/dashboard/employees/profile-update-approvals",
      },
      {
        title: "Profile Changes",
        url: "/dashboard/employees/profile-change-requests",
      },
      { title: "Offboarding", url: "/dashboard/employees/offboarding" },
    ],
  },
  {
    title: "Joining & onboarding",
    items: [
      { title: "Invite", url: "/dashboard/employees/invite" },
      { title: "Registration", url: "/dashboard/employees/registration" },
      { title: "Onboarding", url: "/dashboard/employees/onboarding" },
      { title: "Contracts", url: "/dashboard/employees/contracts" },
      { title: "Letters", url: "/dashboard/employees/letters" },
      {
        title: "Salary approvals",
        url: "/dashboard/employees/salary-approvals",
      },
      { title: "Recruitment", url: "/dashboard/operations/recruitment" },
    ],
  },
];

export const employeeSelfSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My employee workspace",
    items: [
      { title: "My Employee Profile", url: "/dashboard/me/profile" },
      { title: "My Insights", url: "/dashboard/me/insights" },
      {
        title: "Location privacy notice",
        url: "/dashboard/me/location-privacy",
      },
      { title: "My Organization", url: "/dashboard/me/organization" },
      { title: "My Request History", url: "/dashboard/me/requests/timeline" },
      {
        title: "My Profile Changes",
        url: "/dashboard/me/requests/profile-changes",
      },
      { title: "My Resignation", url: "/dashboard/me/requests/resignation" },
      { title: "My Onboarding", url: "/dashboard/me/onboarding" },
      { title: "My Offboarding", url: "/dashboard/me/offboarding" },
      { title: "My Contracts", url: "/dashboard/me/contracts" },
      { title: "My Team Overview", url: "/dashboard/me/team/overview" },
      { title: "My Team Members", url: "/dashboard/me/team/members" },
      { title: "My Team Attendance", url: "/dashboard/me/team/attendance" },
      { title: "My Team Actions", url: "/dashboard/me/team/actions" },
      { title: "My Team Recommendations", url: "/dashboard/me/team/recommendations" },
    ],
  },
];

export const employeeSectionTabGroups: DashboardSectionTabGroup[] = [
  ...employeeSelfSectionTabGroups,
  ...employeeOperationsSectionTabGroups,
];

export const toDoQueues: DashboardSectionTab[] = [
  { title: "Requests Awaiting My Action", url: "/dashboard/me/requests/actions" },
  { title: "My payroll approvals", url: "/dashboard/payroll/approvals" },
  { title: "Correction Requests", url: "/dashboard/attendance/correction-requests" },
  { title: "Profile Update Approvals", url: "/dashboard/employees/profile-update-approvals" },
  { title: "Review recommendations", url: "/dashboard/to-do/recommendations" },
];

export const attendanceSectionTabGroups: DashboardSectionTabGroup[] = [
  { title: "Today", items: [{ title: "Today's Attendance", url: "/dashboard/attendance/operations-today" }] },
  {
    title: "Records",
    items: [
      {
        title: "Daily Summaries",
        url: "/dashboard/attendance/daily-summaries",
      },
      { title: "Import Punches", url: "/dashboard/attendance/punch-imports" },
      {
        title: "Processing Exceptions",
        url: "/dashboard/attendance/processing-exceptions",
      },
      {
        title: "Recalculation Jobs",
        url: "/dashboard/attendance/recalculation-jobs",
      },
      {
        title: "Exemptions",
        url: "/dashboard/attendance/exemptions",
      },
      { title: "Unmatched Logs", url: "/dashboard/attendance/unmatched-logs" },
      {
        title: "Device Sync Logs",
        url: "/dashboard/attendance/device-sync-logs",
      },
    ],
  },
  {
    title: "Approvals",
    items: [
      { title: "Correction Requests", url: "/dashboard/attendance/correction-requests" },
      { title: "Mobile Punch Review", url: "/dashboard/attendance/mobile-punches" },
      { title: "Attendance Periods", url: "/dashboard/attendance/periods" },
      { title: "Schedule Changes", url: "/dashboard/attendance/schedule-change-requests" },
    ],
  },
  {
    title: "Settings",
    items: [
      { title: "Policies", url: "/dashboard/attendance/policies" },
      { title: "Holiday Groups", url: "/dashboard/attendance/holiday-groups" },
      { title: "Holidays", url: "/dashboard/attendance/holidays" },
      { title: "Geofences", url: "/dashboard/attendance/geofences" },
      { title: "Wi-Fi Networks", url: "/dashboard/attendance/wifi-networks" },
      { title: "Checkpoints", url: "/dashboard/attendance/checkpoints" },
    ],
  },
  {
    title: "Schedule",
    items: [
      {
        title: "Shift Schedules",
        url: "/dashboard/attendance/shift-schedules",
      },
      {
        title: "Generated Schedules",
        url: "/dashboard/attendance/timetable-generated-schedules",
      },
      { title: "Shifts", url: "/dashboard/attendance/shifts" },
      { title: "Shift Breaks", url: "/dashboard/attendance/shift-breaks" },
      {
        title: "Shift Assignments",
        url: "/dashboard/attendance/shift-assignments",
      },
      { title: "Scope Assignments", url: "/dashboard/attendance/scope-assignments" },
      { title: "Saturday Rotations", url: "/dashboard/attendance/saturday-rotations" },
      {
        title: "Rotation Groups",
        url: "/dashboard/attendance/shift-rotation-groups",
      },
      {
        title: "Rotation Rules",
        url: "/dashboard/attendance/shift-rotation-rules",
      },
      { title: "Timetables", url: "/dashboard/attendance/timetables" },
      { title: "Timetable Days", url: "/dashboard/attendance/timetable-days" },
      {
        title: "Timetable Shift Options",
        url: "/dashboard/attendance/timetable-shift-rules",
      },
      {
        title: "Timetable Holiday Rules",
        url: "/dashboard/attendance/timetable-holiday-rules",
      },
      {
        title: "Timetable Rotations",
        url: "/dashboard/attendance/timetable-rotations",
      },
      {
        title: "Timetable Rotation Rules",
        url: "/dashboard/attendance/timetable-rotation-rules",
      },
      {
        title: "Employee Timetables",
        url: "/dashboard/attendance/employee-timetables",
      },
    ],
  },
];

export const employeeAttendanceSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My attendance",
    items: [
      {
        title: "My Attendance History",
        url: "/dashboard/attendance/attendance-history",
      },
      { title: "My Schedule", url: "/dashboard/attendance/schedule-preview" },
      { title: "My Schedule Requests", url: "/dashboard/attendance/my-schedule-requests" },
      {
        title: "My Attendance Correction Requests",
        url: "/dashboard/attendance/corrections",
      },
    ],
  },
  {
    title: "Overtime",
    items: [{ title: "Overtime requests", url: "/dashboard/attendance/overtime" }],
  },
];

export const attendanceWorkspaceSectionTabGroups: DashboardSectionTabGroup[] = [
  ...employeeAttendanceSectionTabGroups,
  ...attendanceSectionTabGroups,
];

/**
 * HR staff can intentionally use the employee shell while retaining access to
 * operational attendance pages. Route permissions, rather than the shell
 * label alone, decide whether Attendance opens the HR or personal workspace.
 */
export function resolveAttendanceSectionTabGroups(
  permissionLabels: string[],
  accessMode: DashboardAccessMode,
  isAdmin: boolean,
): DashboardSectionTabGroup[] {
  const canAccessAttendanceOperations = Boolean(
    findFirstAccessibleSectionUrl(
      attendanceSectionTabGroups,
      permissionLabels,
      accessMode,
    ),
  );

  return isAdmin || canAccessAttendanceOperations
    ? attendanceWorkspaceSectionTabGroups
    : employeeAttendanceSectionTabGroups;
}

export const selfRequestSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My requests",
    items: [
      { title: "My Request History", url: "/dashboard/me/requests/timeline" },
      {
        title: "My Profile Changes",
        url: "/dashboard/me/requests/profile-changes",
      },
      { title: "My Resignation", url: "/dashboard/me/requests/resignation" },
    ],
  },
];

export const selfLeaveSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My leave",
    items: [
      { title: "My Leave Requests", url: "/dashboard/me/leave/requests" },
      { title: "My Leave Balance", url: "/dashboard/me/leave/balances" },
      { title: "Holiday Calendar", url: "/dashboard/me/leave/holidays" },
      { title: "Leave Policies", url: "/dashboard/me/leave/policies" },
    ],
  },
];

export const personalKpiSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My KPI & Performance",
    items: [
      { title: "My KPIs", url: "/dashboard/me/kpi" },
      { title: "My Scorecards", url: "/dashboard/me/scorecards" },
      { title: "My Evaluations", url: "/dashboard/me/evaluations" },
    ],
  },
];

export const managementKpiSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Set up",
    items: [
      { title: "KPI Library", url: "/dashboard/kpi" },
      { title: "Reporting Periods", url: "/dashboard/kpi/periods" },
      { title: "Templates", url: "/dashboard/kpi/templates" },
    ],
  },
  {
    title: "Assign & review",
    items: [
      { title: "Assignments", url: "/dashboard/kpi/assignments" },
      { title: "Scorecards", url: "/dashboard/kpi/scorecards" },
      { title: "Achievement Reviews", url: "/dashboard/kpi/reviews" },
    ],
  },
  {
    title: "Evaluate",
    items: [
      { title: "Performance Reviews", url: "/dashboard/kpi/evaluations" },
      { title: "Review Periods", url: "/dashboard/kpi/evaluation-cycles" },
      { title: "Review Criteria", url: "/dashboard/kpi/evaluation-templates" },
    ],
  },
  {
    title: "Insights",
    items: [
      { title: "Analytics", url: "/dashboard/kpi/analytics" },
    ],
  },
  {
    title: "Settings",
    items: [
      { title: "Scoring Policies", url: "/dashboard/kpi/scoring-policies" },
      { title: "Scorecard Templates", url: "/dashboard/kpi/scorecard-templates" },
    ],
  },
];

export const positionsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    items: [{ title: "Positions", url: "/dashboard/positions" }],
  },
];


const probationOperationsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Probation management",
    items: [
      { title: "Overview", url: "/dashboard/probation/overview" },
      { title: "Policies", url: "/dashboard/probation/policies" },
      { title: "Letter templates", url: "/dashboard/probation/letter-templates" },
      { title: "Cases", url: "/dashboard/probation/cases" },
      { title: "My team", url: "/dashboard/probation/team" },
    ],
  },
];

export const probationSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My probation",
    items: [{ title: "My Probation", url: "/dashboard/me/probation" }],
  },
  ...probationOperationsSectionTabGroups,
];

const fieldOperationsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Field management",
    items: [
      { title: "Overview", url: "/dashboard/official-duty/field/overview" },
      { title: "Field Visits", url: "/dashboard/official-duty/field/visits" },
      { title: "Map", url: "/dashboard/official-duty/field/map" },
      { title: "Parties", url: "/dashboard/official-duty/field/parties" },
      { title: "Setup", url: "/dashboard/official-duty/field/setup" },
    ],
  },
];

export const selfFieldSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My field work",
    items: [
      { title: "My Field Visits", url: "/dashboard/official-duty/my-field/visits" },
      { title: "My Field Plans", url: "/dashboard/official-duty/my-field/plans" },
      { title: "My Field Follow-ups", url: "/dashboard/official-duty/my-field/follow-ups" },
    ],
  },
];

export const fieldSectionTabGroups: DashboardSectionTabGroup[] = [
  ...selfFieldSectionTabGroups,
  ...fieldOperationsSectionTabGroups,
];

const financeOperationsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Finance management",
    items: [
      { title: "Overview", url: "/dashboard/finance/overview" },
      { title: "Products", url: "/dashboard/finance/products" },
      { title: "Applications", url: "/dashboard/finance/applications" },
      { title: "Accounts", url: "/dashboard/finance/accounts" },
      { title: "Servicing", url: "/dashboard/finance/servicing" },
      { title: "Reports", url: "/dashboard/finance/reports" },
      { title: "Settings", url: "/dashboard/finance/settings" },
      {
        title: "Bank, ERP & migration",
        url: "/dashboard/finance/integrations",
      },
    ],
  },
];

export const selfFinanceSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My finance",
    items: [
      { title: "Overview", url: "/dashboard/me/finance" },
      { title: "Payslips", url: "/dashboard/me/finance/payslips" },
      { title: "Earnings & Allowances", url: "/dashboard/me/finance/earnings" },
      { title: "Deductions & Contributions", url: "/dashboard/me/finance/deductions" },
      { title: "Loans & Advances", url: "/dashboard/me/finance/loans" },
      { title: "Salary History", url: "/dashboard/me/finance/history" },
    ],
  },
];

export const financeSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Payroll",
    items: [
      { title: "Setup", url: "/dashboard/payroll/setup" },
      { title: "Enrollment", url: "/dashboard/payroll/enrollment" },
      { title: "Activation", url: "/dashboard/payroll/activation" },
    ],
  },
  {
    title: "My finance",
    items: [
      {
        title: "My Finance",
        url: "/dashboard/me/finance",
      },
    ],
  },
  ...financeOperationsSectionTabGroups,
];

export const activitySectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Daily activities",
    items: [
      { title: "My daily activities", url: "/dashboard/official-duty/daily-activities" },
      { title: "Team daily reports", url: "/dashboard/official-duty/team-activities" },
    ],
  },
];


const movementOperationsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Movement operations",
    items: [
      { title: "Overview", url: "/dashboard/movements/overview" },
      { title: "Cases", url: "/dashboard/movements/cases" },
      { title: "Operations", url: "/dashboard/movements/operations" },
      { title: "Settings", url: "/dashboard/movements/settings" },
    ],
  },
];

export const movementSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My movements",
    items: [{ title: "My Movements", url: "/dashboard/me/movements" }],
  },
  ...movementOperationsSectionTabGroups,
];

export const smsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    items: [
      { title: "Overview", url: "/dashboard/sms/overview" },
      { title: "Registry", url: "/dashboard/sms/registry" },
      { title: "Logs", url: "/dashboard/sms/logs" },
      { title: "Platform", url: "/dashboard/sms/platform" },
    ],
  },
];

export const notificationSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    items: [
      {
        title: "Current notifications",
        url: "/dashboard/operations/notifications",
      },
      { title: "Mail / SMTP configuration", url: "/dashboard/smtp" },
      { title: "SMS configuration", url: "/dashboard/sms" },
    ],
  },
];

export const operationsReportSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Reports",
    items: [
      { title: "Reports & Analytics", url: "/dashboard/operations/reports" },
      {
        title: "Scheduled Reporting",
        url: "/dashboard/operations/scheduled-reporting",
      },
    ],
  },
];

export const selfTeamSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My team",
    items: [
      { title: "My Team Overview", url: "/dashboard/me/team/overview" },
      { title: "My Team Members", url: "/dashboard/me/team/members" },
      { title: "My Team Attendance", url: "/dashboard/me/team/attendance" },
      { title: "My Team Activity Summary", url: "/dashboard/me/team/activity-summary" },
      { title: "My Team Actions", url: "/dashboard/me/team/actions" },
      { title: "My Team Recommendations", url: "/dashboard/me/team/recommendations" },
      { title: "Movements", url: "/dashboard/team/movements" },
    ],
  },
];

export const structureSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    items: [
      { title: "Cost centers", url: "/dashboard/structure/cost-centers" },
      { title: "Grades", url: "/dashboard/structure/grades" },
      { title: "Numbering", url: "/dashboard/structure/numbering" },
    ],
  },
];

export const insightsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    items: [
      { title: "HR", url: "/dashboard/insights/hr" },
      { title: "Management", url: "/dashboard/insights/management" },
      { title: "Manager", url: "/dashboard/insights/manager" },
      { title: "Sales field", url: "/dashboard/insights/sales-field" },
      { title: "Ready?", url: "/dashboard/insights/readiness" },
      { title: "Identity audit", url: "/dashboard/insights/identity-audit" },
    ],
  },
];

const leaveOperationsSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Leave management",
    items: [
      { title: "Leave Types", url: "/dashboard/leave-management/types" },
      { title: "Leave Requests", url: "/dashboard/leave-management/requests" },
      {
        title: "Team Calendar",
        url: "/dashboard/leave-management/team-calendar",
      },
      { title: "Leave Balances", url: "/dashboard/leave-management/balances" },
      {
        title: "Balance Import",
        url: "/dashboard/leave-management/balance-import",
      },
      {
        title: "Balance Transactions",
        url: "/dashboard/leave-management/transactions",
      },
      { title: "Leave Reports", url: "/dashboard/leave-management/reports" },
      { title: "Holidays", url: "/dashboard/leave-management/holidays" },
      { title: "Policies", url: "/dashboard/leave-management/policies" },
      { title: "Workflows", url: "/dashboard/leave-management/workflows" },
      { title: "Year-end Rollover", url: "/dashboard/leave-management/rollover" },
      { title: "Statutory Rules", url: "/dashboard/leave-management/statutory" },
      { title: "Leave Operations", url: "/dashboard/leave-management/operations" },
    ],
  },
];

export const leaveManagementSectionTabGroups: DashboardSectionTabGroup[] = [
  ...selfLeaveSectionTabGroups,
  ...leaveOperationsSectionTabGroups,
];

const ACCESS_CONTROL_OPERATIONS: DashboardSectionTabGroup[] = [
  { title: "Inventory", items: [
    { title: "Devices", url: "/dashboard/access-control/devices" },
    { title: "Door inventory", url: "/dashboard/access-control/doors" },
  ] },
  { title: "Shared configuration", items: [
    { title: "Groups", url: "/dashboard/access-control/groups" },
    { title: "Organizations", url: "/dashboard/access-control/organizations" },
    { title: "Templates", url: "/dashboard/access-control/templates" },
    { title: "Week Plans", url: "/dashboard/access-control/week-plans" },
  ] },
  { title: "Monitoring", items: [
    { title: "Audit Logs", url: "/dashboard/access-control/audit-logs" },
    { title: "Command Logs", url: "/dashboard/access-control/device-command-logs" },
    { title: "Sync Logs", url: "/dashboard/access-control/hikvision-sync-logs" },
    { title: "Credential inventory", url: "/dashboard/access-control/access-credentials" },
  ] },
];

export const ROLES_AND_PERMISSIONS_TITLE = "Roles & Permissions";

const ROLES_AND_PERMISSIONS_TABS: DashboardSectionTab[] = [
  { title: "Roles", url: "/dashboard/roles" },
  { title: "Permissions", url: "/dashboard/permissions" },
];

export const accessControlDeviceSectionTabGroups: DashboardSectionTabGroup[] = [
  ...ACCESS_CONTROL_OPERATIONS,
];

export const accessGovernanceSectionTabGroups: DashboardSectionTabGroup[] = [
  { items: ROLES_AND_PERMISSIONS_TABS },
];

export const accessControlSectionTabGroups: DashboardSectionTabGroup[] = [
  ...ACCESS_CONTROL_OPERATIONS,
  { title: ROLES_AND_PERMISSIONS_TITLE, items: [...ROLES_AND_PERMISSIONS_TABS, { title: "Users", url: "/dashboard/users" }] },
];

export const officialDutySectionTabGroups: DashboardSectionTabGroup[] = [
  {
    items: [
      { title: "Requests", url: "/dashboard/official-duty/activities" },
      { title: "Approvals", url: "/dashboard/official-duty/approvals" },
      { title: "Daily Reports", url: "/dashboard/official-duty/daily-activities" },
    ],
  },
];

export function allDashboardSectionTabGroups(): DashboardSectionTabGroup[] {
  return [
    employeeSectionTabGroups,
    attendanceSectionTabGroups,
    employeeAttendanceSectionTabGroups,
    selfRequestSectionTabGroups,
    selfLeaveSectionTabGroups,
    positionsSectionTabGroups,
    probationSectionTabGroups,
    financeSectionTabGroups,
    selfFinanceSectionTabGroups,
    movementSectionTabGroups,
    smsSectionTabGroups,
    operationsReportSectionTabGroups,
    selfTeamSectionTabGroups,
    structureSectionTabGroups,
    leaveManagementSectionTabGroups,
    officialDutySectionTabGroups,
    accessControlSectionTabGroups,
    insightsSectionTabGroups,
  ].flat();
}

export function findFirstAccessibleSectionUrl(
  groups: DashboardSectionTabGroup[],
  permissionLabels: string[],
  accessMode?: "admin" | "employee",
) {
  for (const group of groups) {
    const item = group.items.find((entry) =>
      canAccessDashboardRoute(entry.url, permissionLabels, accessMode),
    );
    if (item) {
      return item.url;
    }
  }

  return null;
}
