import { canAccessDashboardRoute } from "@/lib/dashboard-permissions";

export type DashboardSectionTab = {
  title: string;
  url: string;
  overflow?: boolean;
  /** Pages of one group that name the same tab share it, and show as views under it. */
  tab?: string;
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
      { title: "Employment classification", url: "/dashboard/employees/classification" },
      {
        title: "Profile Updates",
        url: "/dashboard/employees/profile-update-approvals",
      },
      {
        title: "Profile Changes",
        url: "/dashboard/employees/profile-change-requests",
      },
      { title: "Offboarding", url: "/dashboard/employees/offboarding" },
      { title: "Retirement", url: "/dashboard/employees/retirement" },
    ],
  },
  {
    title: "Joining & onboarding",
    items: [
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
  { title: "Profile Update Approvals", url: "/dashboard/employees/profile-update-approvals" },
  { title: "Review recommendations", url: "/dashboard/to-do/recommendations" },
];

export const attendanceSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "Daily Attendance",
    items: [
      { title: "Daily Attendance", url: "/dashboard/attendance/daily-summaries" },
    ],
  },
  {
    title: "To Review",
    items: [
      { title: "Corrections", url: "/dashboard/attendance/correction-requests" },
      { title: "Schedule Requests", url: "/dashboard/attendance/schedule-change-requests" },
      { title: "Overtime Requests", url: "/dashboard/attendance/overtime" },
      { title: "Mobile Punches", url: "/dashboard/attendance/mobile-punches" },
      { title: "Punch Problems", url: "/dashboard/attendance/processing-exceptions" },
      { title: "Unlinked People", url: "/dashboard/attendance/unmatched-logs" },
    ],
  },
  {
    title: "Schedules",
    items: [
      { title: "Week Calendar", url: "/dashboard/attendance/shift-schedules", tab: "Calendar" },
      { title: "Rosters", url: "/dashboard/attendance/timetable-generated-schedules", tab: "Calendar" },
      { title: "Rest Days", url: "/dashboard/attendance/rest-day-rotations", tab: "Calendar" },
      { title: "Extra Shifts & On-call", url: "/dashboard/attendance/extra-shifts", tab: "Calendar" },
      { title: "Assignments", url: "/dashboard/attendance/scope-assignments" },
    ],
  },
  {
    title: "Month Close",
    items: [
      { title: "Review and Transfer", url: "/dashboard/attendance/periods" },
      { title: "Attendance Reports", url: "/dashboard/operations/reports?tab=attendance" },
    ],
  },
  {
    title: "Settings",
    items: [
      { title: "Shifts", url: "/dashboard/attendance/shifts" },
      { title: "Work Schedules", url: "/dashboard/attendance/timetables" },
      { title: "Attendance Policies", url: "/dashboard/attendance/policies", tab: "Rules" },
      { title: "Exemptions", url: "/dashboard/attendance/exemptions", tab: "Rules" },
      { title: "Working-time Limits", url: "/dashboard/attendance/working-time", tab: "Rules" },
      { title: "Holidays", url: "/dashboard/attendance/holidays", tab: "Holidays" },
      { title: "Holiday Calendars", url: "/dashboard/attendance/holiday-groups", tab: "Holidays" },
      { title: "Checkpoints", url: "/dashboard/attendance/checkpoints", tab: "Punch Locations" },
      { title: "Geofences", url: "/dashboard/attendance/geofences", tab: "Punch Locations" },
      { title: "Wi-Fi Networks", url: "/dashboard/attendance/wifi-networks", tab: "Punch Locations" },
      { title: "Recalculation Jobs", url: "/dashboard/attendance/recalculation-jobs", tab: "System Logs" },
      { title: "Device Sync Logs", url: "/dashboard/attendance/device-sync-logs", tab: "System Logs" },
    ],
  },
];

export const employeeAttendanceSectionTabGroups: DashboardSectionTabGroup[] = [
  {
    title: "My Attendance",
    items: [
      { title: "My Attendance History", url: "/dashboard/attendance/attendance-history" },
      { title: "My Schedule", url: "/dashboard/attendance/schedule-preview" },
      { title: "My Attendance Correction Requests", url: "/dashboard/attendance/corrections", tab: "My Requests" },
      { title: "My Schedule Requests", url: "/dashboard/attendance/my-schedule-requests", tab: "My Requests" },
    ],
  },
];

export const attendanceWorkspaceSectionTabGroups: DashboardSectionTabGroup[] = [
  ...employeeAttendanceSectionTabGroups,
  ...attendanceSectionTabGroups,
];

/**
 * Where /dashboard/attendance can open. The shared reports page belongs to
 * another module, so it is never the landing page.
 */
export const attendanceLandingTabGroups: DashboardSectionTabGroup[] = [
  ...attendanceSectionTabGroups,
  ...employeeAttendanceSectionTabGroups,
].map((group) => ({
  ...group,
  items: group.items.filter(({ url }) => url.startsWith("/dashboard/attendance/")),
}));

/**
 * Attendance pages that were merged into another page. Old bookmarks and
 * notification links are sent to the page that now does the job.
 */
export const mergedAttendanceViews: Readonly<Record<string, string>> = {
  overview: "daily-summaries",
  "punch-imports": "daily-summaries?action=import",
  "shift-assignments": "scope-assignments",
  "employee-timetables": "scope-assignments",
  "shift-breaks": "shifts",
  "shift-rotation-groups": "timetables",
  "shift-rotation-rules": "timetables",
  "timetable-days": "timetables",
  "timetable-shift-rules": "timetables",
  "timetable-holiday-rules": "timetables",
  "timetable-rotations": "timetables",
  "timetable-rotation-rules": "timetables",
  "configuration-versions": "shifts",
};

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
      { title: "My Development", url: "/dashboard/me/development" },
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
      { title: "Arrears", url: "/dashboard/me/finance/arrears" },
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
      { title: "Opening balances", url: "/dashboard/payroll/opening-balances" },
      { title: "Enrollment", url: "/dashboard/payroll/enrollment" },
      { title: "Activation", url: "/dashboard/payroll/activation" },
      { title: "Arrears & Corrections", url: "/dashboard/payroll/arrears" },
      { title: "Deductions", url: "/dashboard/payroll/deductions" },
      { title: "Final settlements", url: "/dashboard/payroll/final-settlements" },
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
      { title: "Intercompany", url: "/dashboard/movements/intercompany" },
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
      { title: "Company broadcasts", url: "/dashboard/operations/broadcasts" },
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
      { title: "Employee numbering", url: "/dashboard/structure/numbering" },
      { title: "Company profile", url: "/dashboard/structure/company-profile" },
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

// One row, like the Employees menu; the logs sit in the "More" overflow.
const ACCESS_CONTROL_OPERATIONS: DashboardSectionTabGroup[] = [
  { title: "Access Control", items: [
    { title: "Devices", url: "/dashboard/access-control/devices" },
    { title: "Groups", url: "/dashboard/access-control/groups" },
    { title: "Organizations", url: "/dashboard/access-control/organizations" },
    { title: "Templates", url: "/dashboard/access-control/templates" },
    { title: "Week Plans", url: "/dashboard/access-control/week-plans" },
    { title: "Credentials", url: "/dashboard/access-control/access-credentials" },
    { title: "Audit Logs", url: "/dashboard/access-control/audit-logs", overflow: true },
    { title: "Command Logs", url: "/dashboard/access-control/device-command-logs", overflow: true },
    { title: "Sync Logs", url: "/dashboard/access-control/hikvision-sync-logs", overflow: true },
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
  {
    title: "Access Control",
    items: [
      ...ACCESS_CONTROL_OPERATIONS[0].items.filter((item) => !item.overflow),
      ...ROLES_AND_PERMISSIONS_TABS,
      { title: "Users", url: "/dashboard/users" },
      ...ACCESS_CONTROL_OPERATIONS[0].items.filter((item) => item.overflow),
    ],
  },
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
