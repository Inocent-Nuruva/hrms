"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FluentSelect } from "@/components/ui/fluent-select";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { downloadLeaveRegister, downloadLeaveReport } from "@/lib/admin-api";
import type { LeaveRequestsQueryParams, LeaveReportType } from "@/lib/admin-api";
import { showErrorAlert } from "@/lib/error-alert";

type ReportPreset = { label: string; report: LeaveReportType } |
  { label: string; register: Pick<LeaveRequestsQueryParams, "status" | "execution_status"> };

const REPORTS = {
  all: { label: "All leave requests", register: {} },
  pending: { label: "Pending leave requests", register: { status: "pending" } },
  approved: { label: "Approved leave requests", register: { status: "approved" } },
  rejected: { label: "Rejected leave requests", register: { status: "rejected" } },
  cancelled: { label: "Cancelled leave requests", register: { status: "cancelled" } },
  completed: { label: "Completed leave", register: { execution_status: "completed" } },
  ongoing: { label: "Employees on leave", register: { execution_status: "ongoing" } },
  upcoming: { label: "Upcoming leave", register: { execution_status: "upcoming" } },
  expected: { label: "Expected return to work", register: {} },
  returns: { label: "Returns due today", register: { execution_status: "due_today" } },
  overdue: { label: "Unconfirmed returns", register: { execution_status: "overdue_return" } },
  monitoring: { label: "Return-to-work monitoring", report: "return-monitoring" },
  employee: { label: "Individual employee leave history", register: {} },
  balances: { label: "Employee leave balances", report: "balances" },
  utilization: { label: "Leave utilization", report: "utilization" },
  history: { label: "Approval history", report: "approval-history" },
  adjustments: { label: "Leave adjustments", report: "adjustments" },
  unpaid: { label: "Approved unpaid leave", report: "unpaid" },
  encashments: { label: "Encashment requests", report: "encashments" },
  department: { label: "Department summary", report: "by-department" },
  company: { label: "Company summary", report: "by-company" },
} satisfies Record<string, ReportPreset>;

type ReportKey = keyof typeof REPORTS;
type ReportFormat = "xlsx" | "csv" | "pdf";
const FORMATS = { xlsx: "Excel", csv: "CSV", pdf: "PDF" } as const;

export function LeaveReportDownloads({ token, canExport, canExportBalances, canReadRequests }: {
  token: string | null;
  canExport: boolean;
  canExportBalances: boolean;
  canReadRequests: boolean;
}) {
  const [preset, setPreset] = React.useState<ReportKey>("all");
  const [employeeNumber, setEmployeeNumber] = React.useState("");
  const [filters, setFilters] = React.useState({ fiscal_year: String(new Date().getFullYear()), from_date: "", to_date: "" });
  const [busy, setBusy] = React.useState<ReportFormat | null>(null);
  if (!canExport && !canExportBalances) return null;

  const availableReports = Object.entries(REPORTS).filter(([key, item]) =>
    key === "balances" ? canExport || canExportBalances : canExport && (canReadRequests || "report" in item));
  const selected = availableReports.some(([key]) => key === preset) ? preset : "balances";
  const report = REPORTS[selected];
  const annual = selected === "balances" || selected === "utilization";
  const dates = { from_date: filters.from_date || undefined, to_date: filters.to_date || undefined };

  const download = async (format: ReportFormat) => {
    if (!token) return;
    setBusy(format);
    try {
      const file = "report" in report
        ? await downloadLeaveReport(token, report.report, format, annual ? { fiscal_year: filters.fiscal_year } : filters)
        : await downloadLeaveRegister(token, format, {
          ...report.register,
          ...(selected === "expected" ? {
            expected_return_from: dates.from_date ?? `${filters.fiscal_year}-01-01`,
            expected_return_to: dates.to_date ?? `${filters.fiscal_year}-12-31`,
          } : { ...dates, calendar_year: Number(filters.fiscal_year) }),
          employee_number: selected === "employee" ? employeeNumber.trim() : undefined,
        });
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "report" in report ? file.filename : `leave-${selected}.${format}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showErrorAlert(error instanceof Error ? error.message : "Could not download the report.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-4 rounded-lg border border-border p-4">
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="Report" className="min-w-0">
          <FluentSelect ariaLabel="Report" value={selected} onChange={(value) => setPreset(value as ReportKey)}
            options={availableReports
              .map(([value, item]) => ({ value, label: item.label }))} />
        </FormField>
        <FormField label="Leave year" htmlFor="leave-report-year">
          <Input id="leave-report-year" inputMode="numeric" maxLength={4} value={filters.fiscal_year}
            onChange={(event) => setFilters({ ...filters, fiscal_year: event.target.value })} />
        </FormField>
        {selected === "employee" && <FormField label="Employee number" htmlFor="leave-report-employee">
          <Input id="leave-report-employee" value={employeeNumber} maxLength={64} onChange={(event) => setEmployeeNumber(event.target.value)} />
        </FormField>}
        {!annual && <>
          <FormField label="From"><DateInput aria-label="From" value={filters.from_date} onChange={(event) => setFilters({ ...filters, from_date: event.target.value })} /></FormField>
          <FormField label="To"><DateInput aria-label="To" value={filters.to_date} onChange={(event) => setFilters({ ...filters, to_date: event.target.value })} /></FormField>
        </>}
      </div>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(FORMATS) as ReportFormat[]).map((format) => <Button key={format}
          appearance={format === "xlsx" ? "primary" : "secondary"} size="small"
          disabled={!token || busy !== null || !/^\d{4}$/.test(filters.fiscal_year) || Number(filters.fiscal_year) < 1900 || Number(filters.fiscal_year) > 9998 ||
            (!annual && filters.to_date !== "" && filters.from_date > filters.to_date) ||
            (selected === "employee" && !employeeNumber.trim())} onClick={() => void download(format)}>
          {busy === format ? "Preparing…" : FORMATS[format]}
        </Button>)}
      </div>
    </section>
  );
}
