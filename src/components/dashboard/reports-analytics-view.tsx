"use client"

import { StandardTable, StandardTableHeader, StandardTableBody, StandardTableRow, StandardTableHead, StandardTableCell } from "@/components/ui/standard-fluent-table"
import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import Link from "next/link"
import { BarChart3Icon, BookmarkIcon, DownloadIcon, FileSpreadsheetIcon, LayoutDashboardIcon, PlayIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { toast } from "@/components/ui/fluent-toast-store"

import {
  downloadOperationalAnalyticsReport,
  downloadAnalyticsExport,
  deleteSavedAnalyticsReport,
  exportAnalyticsReport,
  getAnalyticsDashboard,
  getAnalyticsReportCatalog,
  listDepartments,
  listOperationalAnalyticsReports,
  listAnalyticsDatasets,
  listSavedAnalyticsReports,
  runOperationalAnalyticsReport,
  runAnalyticsCustomReport,
  runSavedAnalyticsReport,
  saveAnalyticsReport,
  updateSavedAnalyticsReport,
  type AdminRecord,
} from "@/lib/admin-api"
import { AUTH_STORAGE_KEYS } from "@/utils/constants"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import { Button } from "@/components/ui/button"
import { PageShell, PageShellHeader } from "@/components/dashboard/page-shell"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { hasPermission } from "@/lib/dashboard-permissions"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { reportBelongsToDomain, type OperationalReportDomain } from "@/lib/report-domain"
import { StatutoryFilingView } from "@/components/dashboard/statutory-filing-view"
import { PayrollReportWorkspace } from "@/components/dashboard/payroll-report-workspace"

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken"

const reportWorkspaces = [
  ["overview", "Overview", LayoutDashboardIcon],
  ["run", "Run report", PlayIcon],
  ["payroll", "Payroll reporting", FileSpreadsheetIcon],
  ["statutory", "Statutory reports", FileSpreadsheetIcon],
  ["build", "Build report", BarChart3Icon],
  ["saved", "Saved reports", BookmarkIcon],
] as const
type ReportWorkspace = (typeof reportWorkspaces)[number][0]

type CatalogReport = {
  code: string
  name: string
  data_source?: string | null
  required_permissions?: string[]
  implementation_status?: string
  exports?: string[]
}

type CatalogCategory = {
  name: string
  reports: CatalogReport[]
}

type ReportUiConfig = {
  columns: string[]
  cards: Array<{ label: string; field?: string; count?: true }>
}

const REPORT_UI: Record<string, ReportUiConfig> = {
  LEAVE_BALANCE: {
    columns: ["employee_number", "employee_name", "department", "leave_type", "used", "pending", "remaining_balance", "fiscal_year"],
    cards: [{ label: "Rows", count: true }, { label: "Remaining days", field: "remaining_balance" }, { label: "Used days", field: "used" }],
  },
  PAYROLL_REGISTER: {
    columns: ["run_no", "employee_number", "employee_name", "department", "period_start", "period_end", "scheduled_payment_date", "financial_year", "scheduled_tax_year", "currency", "gross_pay", "deductions", "net_pay", "employer_cost"],
    cards: [{ label: "Rows in preview", count: true }],
  },
  BANK_TRANSFER: {
    columns: ["run_no", "employee_number", "employee_name", "bank", "account_number", "payment_amount", "status"],
    cards: [{ label: "Rows", count: true }, { label: "Payment amount", field: "payment_amount" }],
  },
  LOAN_OUTSTANDING: {
    columns: ["loan_reference", "employee_number", "employee_name", "department", "original_loan_amount", "amount_paid", "outstanding_amount", "remaining_installments", "status"],
    cards: [{ label: "Rows", count: true }, { label: "Outstanding", field: "outstanding_amount" }, { label: "Paid", field: "amount_paid" }],
  },
  FIELD_VISIT_MAP: {
    columns: ["visit_no", "visit_date", "employee_name", "event_type", "captured_at", "latitude", "longitude", "location_validation_status"],
    cards: [{ label: "Points", count: true }],
  },
  PENDING_ACTIVITY: {
    columns: ["activity_date", "employee_no", "employee_name", "department_name", "report_status", "is_workday", "is_holiday", "has_approved_leave", "assigned_task_count", "completed_task_count", "open_task_count"],
    cards: [{ label: "Pending employee-days", count: true }, { label: "Assigned tasks", field: "assigned_task_count" }, { label: "Open tasks", field: "open_task_count" }],
  },
  ATTENDANCE_EXCEPTIONS: {
    columns: ["attendance_date", "employee_number", "employee_name", "exception_type", "status", "message", "resolved_at"],
    cards: [{ label: "Exceptions", count: true }],
  },
  ATTENDANCE_CORRECTIONS: {
    columns: ["attendance_date", "employee_number", "employee_name", "original_status", "status_override", "work_minutes_override", "applied_at"],
    cards: [{ label: "Corrections", count: true }],
  },
}

function readStoredToken(): string {
  if (typeof window === "undefined") return ""
  const direct = window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? ""
  if (direct) return direct
  const authTokensRaw = window.localStorage.getItem(AUTH_STORAGE_KEYS.tokens)
  if (!authTokensRaw) return ""
  try {
    const parsed = JSON.parse(authTokensRaw) as { accessToken?: string; access_token?: string }
    return (parsed.accessToken ?? parsed.access_token ?? "").trim()
  } catch {
    return ""
  }
}

function asRecord(value: unknown): AdminRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as AdminRecord)
    : null
}

function asRecordArray(value: unknown): AdminRecord[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is AdminRecord => Boolean(asRecord(entry)))
    : []
}

function readString(row: AdminRecord | null | undefined, keys: string[], fallback = "") {
  if (!row) return fallback
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "string" && value.trim()) return value.trim()
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
  }
  return fallback
}

function readStringArray(row: AdminRecord | null | undefined, keys: string[]) {
  if (!row) return [] as string[]
  for (const key of keys) {
    const value = row[key]
    if (Array.isArray(value)) {
      return value
        .map((entry) => (typeof entry === "string" ? entry.trim() : String(entry ?? "").trim()))
        .filter(Boolean)
    }
  }
  return []
}

function readNumber(row: AdminRecord | null | undefined, keys: string[]) {
  if (!row) return null
  for (const key of keys) {
    const value = row[key]
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return null
}

function parseCsv(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function formatStatus(value: string | null | undefined) {
  return (value || "unknown")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function dateOnly(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`
}

function setMonthRange(setFrom: (value: string) => void, setTo: (value: string) => void) {
  const now = new Date()
  setFrom(dateOnly(new Date(now.getFullYear(), now.getMonth(), 1)))
  setTo(dateOnly(new Date(now.getFullYear(), now.getMonth() + 1, 0)))
}

function setQuarterRange(setFrom: (value: string) => void, setTo: (value: string) => void) {
  const now = new Date()
  const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3
  setFrom(dateOnly(new Date(now.getFullYear(), quarterStartMonth, 1)))
  setTo(dateOnly(new Date(now.getFullYear(), quarterStartMonth + 3, 0)))
}

function metricValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value.toLocaleString()
  if (typeof value === "string" && value.trim()) return value
  return "—"
}

function numericSum(rows: AdminRecord[], field: string) {
  return rows.reduce((sum, row) => {
    const value = readNumber(row, [field])
    return sum + (value ?? 0)
  }, 0)
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      <span className="font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function Surface({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("border-b border-border/70 px-4 py-5 last:border-b-0 sm:px-6", className)}>
      {children}
    </section>
  )
}

export function ReportsAnalyticsView({ embedded = false, domain = "all" }: { embedded?: boolean; domain?: OperationalReportDomain }) {
  const actor = useDashboardActor()
  const companyPermissions = actor.companyWidePermissionLabels ?? []
  const preferManagementDashboard = hasPermission(companyPermissions, "analytics:dashboards-management") &&
    !hasPermission(companyPermissions, "analytics:dashboards-hr")
  const dashboardKind = preferManagementDashboard || (hasPermission(actor.permissionLabels, "analytics:dashboards-management") &&
    !hasPermission(actor.permissionLabels, "analytics:dashboards-hr")) ? "management" : "hr"
  const canRunStatutory = actor.ready && domain !== "attendance" && hasPermission(companyPermissions, {
    permissions: ["analytics:statutory-reports", "payroll:runs-read"], mode: "all",
  })
  const canExportStatutory = canRunStatutory && hasPermission(companyPermissions, {
    permissions: ["analytics:exports", "payroll:runs-export"], mode: "all",
  })
  const workspaces = reportWorkspaces.filter(([id]) => {
    if (id === "statutory") return canRunStatutory
    if (id === "payroll") return actor.ready && domain !== "attendance" && hasPermission(companyPermissions, {
      permissions: ["analytics:reports", "payroll:runs-read"], mode: "all",
    })
    return domain !== "attendance" || id === "overview" || id === "run"
  })
  const [workspace, setWorkspace] = React.useState<ReportWorkspace>("overview")
  const [token, setToken] = React.useState("")
  const [tokenReady, setTokenReady] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [loadIssues, setLoadIssues] = React.useState<string[]>([])
  const [reloadKey, setReloadKey] = React.useState(0)
  const [catalog, setCatalog] = React.useState<CatalogCategory[]>([])
  const [operationalReports, setOperationalReports] = React.useState<AdminRecord[]>([])
  const [datasets, setDatasets] = React.useState<AdminRecord[]>([])
  const [departments, setDepartments] = React.useState<AdminRecord[]>([])
  const [savedReports, setSavedReports] = React.useState<AdminRecord[]>([])
  const [dashboard, setDashboard] = React.useState<AdminRecord | null>(null)

  const [activeCategory, setActiveCategory] = React.useState("Available reports")
  const [catalogQuery, setCatalogQuery] = React.useState("")
  const [datasetCode, setDatasetCode] = React.useState("")
  const [dimensions, setDimensions] = React.useState("")
  const [measures, setMeasures] = React.useState("")
  const [fromDate, setFromDate] = React.useState("")
  const [toDate, setToDate] = React.useState("")
  const [payrollFinancialYear, setPayrollFinancialYear] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState("")
  const [payrollCurrency, setPayrollCurrency] = React.useState("")
  const [reportName, setReportName] = React.useState("")
  const [visibility, setVisibility] = React.useState<"PRIVATE" | "DEPARTMENT" | "SHARED" | "ADMIN_ONLY">("PRIVATE")
  const [departmentScopeId, setDepartmentScopeId] = React.useState("")
  const [editingSavedId, setEditingSavedId] = React.useState("")
  const [outputFormat, setOutputFormat] = React.useState<"CSV" | "XLSX" | "PDF">("XLSX")
  const [selectedOperationalCode, setSelectedOperationalCode] = React.useState("")
  const isPayrollRegister = selectedOperationalCode === "PAYROLL_REGISTER"
  const canExportOperational = actor.ready && (isPayrollRegister
    ? hasPermission(companyPermissions, {
        permissions: ["analytics:reports", "analytics:exports", "payroll:runs-read", "payroll:runs-export"],
        mode: "all",
      })
    : hasPermission(actor.permissionLabels, { permissions: ["analytics:reports", "analytics:exports"], mode: "all" }))
  const invalidPayrollYear = isPayrollRegister && !fromDate && !toDate && !!payrollFinancialYear &&
    (!/^\d{4}$/.test(payrollFinancialYear) || Number(payrollFinancialYear) < 1900 || Number(payrollFinancialYear) > 9998)
  const [previewRows, setPreviewRows] = React.useState<AdminRecord[]>([])
  const [previewMeta, setPreviewMeta] = React.useState<AdminRecord | null>(null)
  const [running, setRunning] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  const [deletingSavedId, setDeletingSavedId] = React.useState("")

  function changeWorkspace(next: ReportWorkspace) {
    if (next === workspace) return
    setPreviewRows([])
    setPreviewMeta(null)
    setWorkspace(next)
  }

  React.useEffect(() => {
    setActiveCategory("Available reports")
    setCatalogQuery("")
    setPreviewRows([])
    setPreviewMeta(null)
    if (domain === "attendance" && (workspace === "build" || workspace === "saved" || workspace === "statutory")) {
      setWorkspace("overview")
    }
  // The domain switch changes the report set but keeps the loaded API data.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain])

  React.useEffect(() => {
    setToken(readStoredToken())
    setTokenReady(true)
  }, [])

  React.useEffect(() => {
    if (!tokenReady) return
    if (!token) {
      setLoading(false)
      return
    }
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const [
          catalogResult,
          operationalResult,
          datasetResult,
          departmentResult,
          savedResult,
          dashboardResult,
        ] =
          await Promise.allSettled([
            getAnalyticsReportCatalog(token),
            listOperationalAnalyticsReports(token),
            listAnalyticsDatasets(token),
            listDepartments(token, { limit: 200 }, { cacheTtlMs: 60_000, dedupe: true }),
            listSavedAnalyticsReports(token),
            getAnalyticsDashboard(token, dashboardKind),
          ])
        if (cancelled) return

        const sources = [
          ["report catalog", catalogResult],
          ["operational reports", operationalResult],
          ["data sources", datasetResult],
          ["departments", departmentResult],
          ["saved reports", savedResult],
          ["dashboard summary", dashboardResult],
        ] as const
        setLoadIssues(
          sources
            .filter(([, result]) => result.status === "rejected")
            .map(([label]) => label),
        )

        if (catalogResult.status === "fulfilled") {
          const categories = asRecordArray(asRecord(catalogResult.value)?.categories)
            .map((category) => ({
              name: readString(category, ["name"]),
              reports: asRecordArray(category.reports).map((report) => ({
                code: readString(report, ["code"]),
                name: readString(report, ["name"]),
                data_source: readString(report, ["data_source"]) || null,
                required_permissions: readStringArray(report, ["required_permissions"]),
                implementation_status: readString(report, ["implementation_status"]),
                exports: readStringArray(report, ["exports"]),
              })),
            }))
            .filter((category) => category.name)
          setCatalog(categories)
        } else {
          setCatalog([])
        }
        if (operationalResult.status === "fulfilled") {
          const rows = operationalResult.value || []
          setOperationalReports(rows)
        } else {
          setOperationalReports([])
          setSelectedOperationalCode("")
        }
        if (datasetResult.status === "fulfilled") {
          const seenDatasetCodes = new Set<string>()
          const rows = (datasetResult.value || []).filter((row) => {
            const code = readString(row, ["code", "datasetCode"])
            if (!code) return false
            if (seenDatasetCodes.has(code)) return false
            seenDatasetCodes.add(code)
            return true
          })
          setDatasets(rows)
          const firstCode = readString(rows[0], ["code", "datasetCode"])
          if (firstCode) {
            setDatasetCode(firstCode)
            setDimensions(readStringArray(rows[0], ["allowedDimensions", "allowed_dimensions"]).slice(0, 2).join(", "))
            setMeasures(readStringArray(rows[0], ["allowedMeasures", "allowed_measures"]).slice(0, 2).join(", "))
          }
        } else {
          setDatasets([])
          setDatasetCode("")
        }
        if (savedResult.status === "fulfilled") {
          setSavedReports(savedResult.value || [])
        } else {
          setSavedReports([])
        }
        if (departmentResult.status === "fulfilled") {
          setDepartments(asRecordArray(asRecord(departmentResult.value)?.data))
        } else {
          setDepartments([])
        }
        if (dashboardResult.status === "fulfilled") {
          setDashboard(asRecord(dashboardResult.value))
        } else {
          setDashboard(null)
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to load reports")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [dashboardKind, reloadKey, token, tokenReady])

  const selectedDataset = React.useMemo(
    () => datasets.find((row) => readString(row, ["code", "datasetCode"]) === datasetCode) ?? null,
    [datasetCode, datasets],
  )
  const dimensionOptions = readStringArray(selectedDataset, ["allowedDimensions", "allowed_dimensions"])
  const measureOptions = readStringArray(selectedDataset, ["allowedMeasures", "allowed_measures"])
  const availableOperationalReports = React.useMemo(() => operationalReports.filter((report) => {
    if (!reportBelongsToDomain(readString(report, ["category"]), domain)) return false
    const permissions = readStringArray(report, ["required_permissions"])
    return permissions.length === 0 || hasPermission(actor.permissionLabels, { permissions, mode: "any" })
  }), [operationalReports, actor.permissionLabels, domain])
  const accessibleCatalog = React.useMemo(() => catalog.map((category) => ({
    ...category,
    reports: category.reports.filter((report) =>
      reportBelongsToDomain(category.name, domain) && (
        availableOperationalReports.some((operational) => readString(operational, ["code"]) === report.code) ||
        !report.required_permissions?.length ||
        hasPermission(actor.permissionLabels, { permissions: report.required_permissions, mode: "any" })
      ),
    ),
  })).filter((category) => category.reports.length > 0 && category.name !== "Dashboard"), [catalog, actor.permissionLabels, availableOperationalReports, domain])
  const selectedCategory = accessibleCatalog.find((category) => category.name === activeCategory)
  const visibleCatalogReports = activeCategory === "Available reports"
    ? availableOperationalReports.map((report) => ({
        code: readString(report, ["code"]),
        name: readString(report, ["name", "code"]),
        data_source: readString(report, ["data_source"]) || null,
        implementation_status: readString(report, ["implementation_status"]),
      }))
    : selectedCategory?.reports ?? []
  const matchingCatalogReports = visibleCatalogReports.filter((report) =>
    `${report.name} ${report.code} ${report.data_source ?? ""}`.toLowerCase().includes(catalogQuery.trim().toLowerCase()),
  )
  React.useEffect(() => {
    if (loading) return
    if (availableOperationalReports.some((report) => readString(report, ["code"]) === selectedOperationalCode)) return
    setSelectedOperationalCode(readString(availableOperationalReports[0], ["code"]))
  }, [availableOperationalReports, loading, selectedOperationalCode])
  const selectedOperationalReport = React.useMemo(
    () => availableOperationalReports.find((row) => readString(row, ["code"]) === selectedOperationalCode) ?? null,
    [availableOperationalReports, selectedOperationalCode],
  )
  const reportUi = REPORT_UI[selectedOperationalCode] ?? null
  const mapPoints = React.useMemo(
    () =>
      previewRows
        .map((row) => ({
          latitude: readNumber(row, ["latitude", "lat"]),
          longitude: readNumber(row, ["longitude", "lng", "lon"]),
          label: readString(row, ["employee_name", "employeeName", "visit_no", "visitNo"], "Visit"),
          status: readString(row, ["visit_status", "status", "location_validation_status"]),
        }))
        .filter((point): point is { latitude: number; longitude: number; label: string; status: string } =>
          point.latitude !== null && point.longitude !== null,
        )
        .slice(0, 80),
    [previewRows],
  )
  const previewColumns = React.useMemo(() => {
    if (workspace === "run" && reportUi?.columns.length) return reportUi.columns
    const keys = new Set<string>()
    previewRows.slice(0, 20).forEach((row) => Object.keys(row).forEach((key) => keys.add(key)))
    return Array.from(keys).slice(0, 10)
  }, [previewRows, reportUi, workspace])
  const summaryCards = React.useMemo(
    () =>
      ((workspace === "run" ? reportUi?.cards : null) ?? [{ label: "Rows", count: true }]).map((card) => ({
        label: card.label,
        value: card.count
          ? previewRows.length
          : card.field
            ? numericSum(previewRows, card.field)
            : 0,
      })),
    [previewRows, reportUi, workspace],
  )

  function payload() {
    return {
      dataset_code: datasetCode,
      dimensions: parseCsv(dimensions),
      measures: parseCsv(measures),
      date_from: fromDate || undefined,
      date_to: toDate || undefined,
      ...(datasetCode === "PAYROLL_RESULTS" && { filters: payrollCurrency.trim() ? { currency: payrollCurrency.trim().toUpperCase() } : {} }),
      limit: 1000,
      purpose: "Reports & Analytics",
    }
  }

  function operationalParams(): Record<string, string | number | undefined> {
    return {
      date_from: fromDate || undefined,
      date_to: toDate || undefined,
      payroll_financial_year: isPayrollRegister && !fromDate && !toDate && payrollFinancialYear
        ? Number(payrollFinancialYear) : undefined,
      status: isPayrollRegister ? undefined : statusFilter || undefined,
      output_format: outputFormat,
      limit: 1000,
    }
  }

  async function runOperational() {
    if (!selectedOperationalCode) {
      toast.error("Choose an operational report first.")
      return
    }
    setRunning(true)
    setPreviewRows([])
    setPreviewMeta(null)
    try {
      const result = await runOperationalAnalyticsReport(token, selectedOperationalCode, operationalParams())
      const record = asRecord(result)
      const rows = asRecordArray(record?.rows)
      setPreviewRows(rows)
      setPreviewMeta(record)
      toast.success(`Operational report ready (${rows.length} rows)`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Operational report failed")
    } finally {
      setRunning(false)
    }
  }

  async function exportOperational() {
    if (!canExportOperational) return
    if (!selectedOperationalCode) {
      toast.error("Choose an operational report first.")
      return
    }
    setExporting(true)
    try {
      const file = await downloadOperationalAnalyticsReport(token, selectedOperationalCode, operationalParams())
      downloadBlob(file.blob, file.filename)
      toast.success(`${outputFormat} operational export generated`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Operational export failed")
    } finally {
      setExporting(false)
    }
  }

  async function runPreview() {
    if (!datasetCode || !dimensions.trim() || !measures.trim()) {
      toast.error("Choose a data source, at least one group by column, and at least one measure.")
      return
    }
    setRunning(true)
    setPreviewRows([])
    setPreviewMeta(null)
    try {
      const result = await runAnalyticsCustomReport(token, payload())
      const record = asRecord(result)
      const rows = asRecordArray(record?.rows)
      setPreviewRows(rows)
      setPreviewMeta(record)
      toast.success(`Report preview ready (${rows.length} rows)`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Report preview failed")
    } finally {
      setRunning(false)
    }
  }

  async function saveCurrentReport() {
    if (!reportName.trim()) {
      toast.error("Enter a report name before saving.")
      return
    }
    setSaving(true)
    try {
      const selection = payload()
      const body = {
        dataset_code: selection.dataset_code, dimensions: selection.dimensions, measures: selection.measures,
        date_from: selection.date_from, date_to: selection.date_to, filters: selection.filters,
        name: reportName.trim(),
        visibility,
        department_scope_id:
          visibility === "DEPARTMENT" && departmentScopeId
            ? Number(departmentScopeId)
            : undefined,
      }
      const saved = editingSavedId
        ? await updateSavedAnalyticsReport(token, editingSavedId, body)
        : await saveAnalyticsReport(token, body)
      setSavedReports((current) =>
        editingSavedId
          ? current.map((report) => (readString(report, ["id"]) === editingSavedId ? (saved as AdminRecord) : report))
          : [saved as AdminRecord, ...current],
      )
      setEditingSavedId("")
      toast.success(editingSavedId ? "Saved report updated" : "Report configuration saved")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save report")
    } finally {
      setSaving(false)
    }
  }

  async function exportCurrentReport() {
    setExporting(true)
    try {
      const exportJob = (await exportAnalyticsReport(token, {
        ...payload(),
        output_format: outputFormat,
      })) as AdminRecord
      const id = readString(exportJob, ["id"])
      if (id) {
        const file = await downloadAnalyticsExport(token, id)
        downloadBlob(file.blob, file.filename)
      }
      toast.success(`${outputFormat} export generated`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed")
    } finally {
      setExporting(false)
    }
  }

  async function runSaved(row: AdminRecord) {
    const id = readString(row, ["id"])
    if (!id) return
    setRunning(true)
    setPreviewRows([])
    setPreviewMeta(null)
    try {
      const result = await runSavedAnalyticsReport(token, id, {
        date_from: fromDate || undefined,
        date_to: toDate || undefined,
      })
      const record = asRecord(result)
      setPreviewRows(asRecordArray(record?.rows))
      setPreviewMeta(record)
      setDatasetCode(readString(row, ["datasetCode", "dataset_code"]))
      const filters = asRecord(row.filters)
      setPayrollCurrency(readString(filters, ["currency"]))
      if (!fromDate) setFromDate(readString(filters, ["date_from"]))
      if (!toDate) setToDate(readString(filters, ["date_to"]))
      setDimensions(readStringArray(row, ["selectedDimensions", "selected_dimensions"]).join(", "))
      setMeasures(readStringArray(row, ["selectedMeasures", "selected_measures"]).join(", "))
      setReportName(readString(row, ["name"], ""))
      const nextVisibility = readString(row, ["visibility"], "PRIVATE")
      if (
        nextVisibility === "PRIVATE" ||
        nextVisibility === "DEPARTMENT" ||
        nextVisibility === "SHARED" ||
        nextVisibility === "ADMIN_ONLY"
      ) {
        setVisibility(nextVisibility)
      }
      setDepartmentScopeId(readString(row, ["departmentScopeId", "department_scope_id"]))
      setEditingSavedId(id)
      toast.success("Saved report preview ready")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Saved report failed")
    } finally {
      setRunning(false)
    }
  }

  async function deleteSaved(row: AdminRecord) {
    const id = readString(row, ["id"])
    if (!id) return
    setDeletingSavedId(id)
    try {
      await deleteSavedAnalyticsReport(token, id)
      setSavedReports((current) => current.filter((report) => readString(report, ["id"]) !== id))
      toast.success("Saved report deleted")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete saved report")
    } finally {
      setDeletingSavedId("")
    }
  }

  const workforce = asRecord(dashboard?.workforce)
  const attendance = asRecord(dashboard?.attendance)
  const leave = asRecord(dashboard?.leave)
  const payroll = asRecord(dashboard?.payroll)
  const payrollSummaryPeriod = asRecord(payroll?.period)
  const payrollTotals = asRecordArray(payroll?.totals_by_currency)
  const payrollPreviewPeriod = asRecord(previewMeta?.payroll_period)

  if (tokenReady && !token) {
    const notice = <p className="border border-border bg-card px-4 py-6 text-sm text-muted-foreground sm:px-6">Your report session is unavailable. Sign in again to load the reports you can access.</p>
    return embedded ? notice : (
      <PageShell surface="plain">
        <PageShellHeader icon={BarChart3Icon} title="Reports & Analytics" description="Operational reports" />
        {notice}
      </PageShell>
    )
  }

  const content = (
    <>
      {loadIssues.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-destructive/5 px-4 py-3 text-sm sm:px-6" role="status">
          <div>
            <p className="font-semibold">Some report sources are unavailable</p>
            <p className="text-xs text-muted-foreground">
              Could not load {loadIssues.join(", ")}. This can be caused by missing permissions or a temporary API failure.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((value) => value + 1)}>
            Retry
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Operational report workspaces">
          {workspaces.map(([id, label, Icon]) => (
            <button
              key={id}
              id={`operational-workspace-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={workspace === id}
              aria-controls="operational-workspace-panel"
              tabIndex={workspace === id ? 0 : -1}
              onClick={() => changeWorkspace(id)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
                event.preventDefault()
                const tabIds = workspaces.map(([tabId]) => tabId)
                const next = tabIds[(tabIds.indexOf(id) + (event.key === "ArrowRight" ? 1 : tabIds.length - 1)) % tabIds.length]
                changeWorkspace(next)
                document.getElementById(`operational-workspace-tab-${next}`)?.focus()
              }}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                workspace === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />{label}
              {id === "saved" && savedReports.length > 0 ? <span className="text-xs tabular-nums">{savedReports.length}</span> : null}
            </button>
          ))}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => setReloadKey((value) => value + 1)} disabled={loading}>
          Refresh data
        </Button>
      </div>

      <div role="tabpanel" id="operational-workspace-panel" aria-labelledby={`operational-workspace-tab-${workspace}`}>
      {workspace === "overview" ? <Surface>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">At a glance</h2>
            <p className="text-sm text-muted-foreground">Current figures from the reports dashboard.</p>
          </div>
          {loading ? <span className="text-xs text-muted-foreground">Loading summary…</span> : null}
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-4">
          {(domain === "attendance" ? [
            ["Recorded employee days", attendance?.days],
            ["Late arrivals", attendance?.late_days],
            ["Missing punches", attendance?.missing_punch_days],
          ] : [
            ["Total employees", workforce?.period_end_headcount ?? workforce?.active_headcount],
            ["New employees", workforce?.joiners],
            ["Approved leave days", leave?.approved_days],
          ]).map(([label, value]) => (
            <div key={String(label)} className="min-w-0 border-l-2 border-primary/30 py-1 pl-3">
              <p className="text-xs text-muted-foreground">{String(label)}</p>
              <p className="mt-1 truncate text-2xl font-semibold tabular-nums" title={String(metricValue(value))}>{metricValue(value)}</p>
            </div>
          ))}
        </div>
        {!loading && !dashboard ? <p className="mt-4 text-sm text-muted-foreground">The dashboard summary is unavailable. You can still run reports from the available sources.</p> : null}
      </Surface> : null}

      {workspace === "overview" && domain !== "attendance" && payroll && payrollSummaryPeriod ? <Surface>
        <h2 className="text-lg font-semibold">Payroll financial year</h2>
        <p className="text-sm text-muted-foreground">
          {readString(payrollSummaryPeriod, ["dateFrom"])} to {readString(payrollSummaryPeriod, ["dateTo"])}
          {` · ${metricValue(payroll.locked_runs)} locked payroll runs`}
        </p>
        {payrollTotals.length ? (
          <div className="mt-4 overflow-x-auto rounded-md border border-border">
            <StandardTable className="min-w-full text-sm">
              <StandardTableHeader>
                <StandardTableRow>
                  {["Currency", "Gross pay", "Deductions", "Net pay", "Employer cost"].map((heading) => (
                    <StandardTableHead key={heading}>{heading}</StandardTableHead>
                  ))}
                </StandardTableRow>
              </StandardTableHeader>
              <StandardTableBody>
                {payrollTotals.map((total) => (
                  <StandardTableRow key={readString(total, ["currency"])}>
                    {["currency", "gross_pay", "deductions", "net_pay", "employer_cost"].map((field) => (
                      <StandardTableCell key={field} className="tabular-nums">{metricValue(total[field])}</StandardTableCell>
                    ))}
                  </StandardTableRow>
                ))}
              </StandardTableBody>
            </StandardTable>
          </div>
        ) : <p className="mt-3 text-sm text-muted-foreground">No locked payroll runs in this financial year.</p>}
      </Surface> : null}

      {workspace === "overview" ? <Surface>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{domain === "attendance" ? "Attendance reports" : "Other report catalog"}</h2>
            <p className="text-sm text-muted-foreground">Open an authorized report or explore reports by category.</p>
          </div>
          <div className="w-full sm:w-64">
            <Input type="search" value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} placeholder="Search reports" aria-label="Search reports" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {[{ name: "Available reports", reports: [] }, ...accessibleCatalog].map((category) => (
            <button
              key={category.name}
              type="button"
              className={cn(
                "border-b-2 px-3 py-1.5 text-sm font-medium",
                activeCategory === category.name
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setActiveCategory(category.name)}
            >
              {category.name}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Showing {matchingCatalogReports.length} of {visibleCatalogReports.length} reports</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {matchingCatalogReports.map((report) => {
            const runnable = availableOperationalReports.some((row) => readString(row, ["code"]) === report.code)
            const buildable = datasets.some((row) => readString(row, ["code", "datasetCode"]) === report.data_source)
            return (
              <div key={report.code} className="flex min-h-28 min-w-0 flex-col justify-between gap-3 border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-medium leading-snug">{report.name}</h3>
                    <p className="mt-1 break-all text-xs text-muted-foreground">{report.data_source || report.code}</p>
                  </div>
                  <span className="shrink-0 bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground" title={formatStatus(report.implementation_status)}>
                    {runnable ? "Ready" : buildable ? "Builder" : "Catalog"}
                  </span>
                </div>
                {runnable || buildable ? (
                  <button
                    type="button"
                    className="self-start text-xs font-semibold text-primary hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    onClick={() => {
                      if (runnable) {
                        setSelectedOperationalCode(report.code)
                        changeWorkspace("run")
                      } else if (buildable) {
                        const dataset = datasets.find((row) => readString(row, ["code", "datasetCode"]) === report.data_source)
                        setDatasetCode(report.data_source ?? "")
                        setDimensions(readStringArray(dataset, ["allowedDimensions", "allowed_dimensions"]).slice(0, 2).join(", "))
                        setMeasures(readStringArray(dataset, ["allowedMeasures", "allowed_measures"]).slice(0, 2).join(", "))
                        changeWorkspace("build")
                      }
                    }}
                  >
                    {runnable ? "Open runner →" : "Open builder →"}
                  </button>
                ) : <span className="text-xs text-muted-foreground">No runner available</span>}
              </div>
            )
          })}
          {!loading && matchingCatalogReports.length === 0 ? (
            <p className="text-sm text-muted-foreground">{catalogQuery ? "No reports match your search." : "No reports are available in this category."}</p>
          ) : null}
        </div>
      </Surface> : null}

      {workspace === "run" ? <Surface>
        <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheetIcon aria-hidden className="size-5 shrink-0 text-primary" />
              <div>
                <h2 className="text-lg font-semibold">{domain === "attendance" ? "Attendance report runner" : "Report runner"}</h2>
                <p className="text-sm text-muted-foreground">
                  {domain === "attendance"
                    ? "Run attendance, exception and correction reports from live records."
                    : "Run HR, leave, payroll, loan, document and field visit reports from source modules."}
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Report">
                <Select
                  value={selectedOperationalCode || "none"}
                  onValueChange={(value) => {
                    if (value && value !== "none") {
                      if (value === "PAYROLL_REGISTER" && !isPayrollRegister) {
                        setFromDate("")
                        setToDate("")
                      }
                      setSelectedOperationalCode(value)
                      setPreviewRows([])
                      setPreviewMeta(null)
                    }
                  }}
                  disabled={loading}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select report" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Select report</SelectItem>
                    {availableOperationalReports.map((report) => {
                      const code = readString(report, ["code"])
                      return (
                        <SelectItem key={code} value={code}>
                          {readString(report, ["name"], code)}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Export format">
                <Select
                  value={outputFormat}
                  onValueChange={(value) => {
                    if (value === "CSV" || value === "XLSX" || value === "PDF") setOutputFormat(value)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="XLSX">Excel (.xlsx)</SelectItem>
                    <SelectItem value="CSV">CSV (.csv)</SelectItem>
                    <SelectItem value="PDF">PDF (.pdf)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="From">
                <DatePickerPresets value={fromDate} onChange={setFromDate} placeholder="Start date" />
              </Field>
              <Field label="To">
                <DatePickerPresets value={toDate} onChange={setToDate} placeholder="End date" />
              </Field>
              {isPayrollRegister ? <Field label="Financial year start year">
                <Input
                  aria-label="Financial year start year"
                  type="number"
                  min={1900}
                  max={9998}
                  value={payrollFinancialYear}
                  onChange={(event) => setPayrollFinancialYear(event.target.value)}
                  disabled={!!fromDate || !!toDate}
                  aria-invalid={invalidPayrollYear}
                  placeholder="Current financial year"
                />
                {invalidPayrollYear ? <span className="text-xs text-destructive">Enter a year from 1900 to 9998.</span> : null}
              </Field> : <Field label="Status">
                <Input value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} placeholder="Optional status" />
              </Field>}
            </div>
            {isPayrollRegister ? <p className="mt-3 text-xs text-muted-foreground">
              The register uses the company financial year by default and includes locked runs by payroll period start. Scheduled tax year uses the calendar year of the scheduled payment date.
            </p> : null}

            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                onClick={() => setMonthRange(setFromDate, setToDate)}
              >
                This month
              </button>
              {isPayrollRegister ? <button
                type="button"
                className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                onClick={() => {
                  setFromDate("")
                  setToDate("")
                  setPayrollFinancialYear("")
                }}
              >
                This financial year
              </button> : <button
                type="button"
                className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                onClick={() => setQuarterRange(setFromDate, setToDate)}
              >
                This quarter
              </button>}
              <button
                type="button"
                className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                onClick={() => {
                  setFromDate("")
                  setToDate("")
                  setStatusFilter("")
                  setPayrollFinancialYear("")
                }}
              >
                Clear filters
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" onClick={() => void runOperational()} disabled={running || loading || !selectedOperationalCode || invalidPayrollYear}>
                {running ? <FluentLoadingIndicator data-icon="inline-start" className="animate-spin" /> : <PlayIcon data-icon="inline-start" />}
                Run report
              </Button>
              {canExportOperational ? <Button type="button" variant="outline" onClick={() => void exportOperational()} disabled={exporting || loading || !selectedOperationalCode || invalidPayrollYear}>
                {exporting ? <FluentLoadingIndicator data-icon="inline-start" className="animate-spin" /> : <DownloadIcon data-icon="inline-start" />}
                Export {outputFormat}
              </Button> : null}
            </div>
          </div>

          <div className="self-start border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Selected report</p>
                <h3 className="mt-1 text-base font-semibold">
                  {readString(selectedOperationalReport, ["name"], "No operational report selected")}
                </h3>
              </div>
              <FileSpreadsheetIcon aria-hidden className="size-5 shrink-0 text-primary" />
            </div>
            {selectedOperationalReport ? (
              <dl className="mt-4 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">Category</dt><dd className="mt-1">{readString(selectedOperationalReport, ["category"], "—")}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Code</dt><dd className="mt-1 break-all font-mono text-xs">{selectedOperationalCode}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Sensitivity</dt><dd className="mt-1">{formatStatus(readString(selectedOperationalReport, ["sensitivity"]))}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Availability</dt><dd className="mt-1">{formatStatus(readString(selectedOperationalReport, ["implementation_status"]))}</dd></div>
              </dl>
            ) : <p className="mt-3 text-sm text-muted-foreground">Choose a report to see its details and run it with your filters.</p>}
          </div>
        </div>
      </Surface> : null}

      {workspace === "payroll" && workspaces.some(([id]) => id === "payroll") && token ? <Surface>
        <PayrollReportWorkspace key={token} token={token} />
      </Surface> : null}
      {workspace === "statutory" && canRunStatutory ? <Surface>
        <StatutoryFilingView key={token} token={token} canExport={canExportStatutory} canConfigure={hasPermission(companyPermissions, "payroll:config")} canRecordReceipt={hasPermission(companyPermissions, "payroll:payments-confirm")} />
      </Surface> : null}

      {workspace === "build" ? <Surface>
        <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3Icon aria-hidden className="size-5 shrink-0 text-primary" />
              <div>
                <h2 className="text-lg font-semibold">Custom report builder</h2>
                <p className="text-sm text-muted-foreground">
                  Preview and export governed datasets with backend tenant and permission checks.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Data source">
                <Select
                  value={datasetCode || "none"}
                  onValueChange={(value) => {
                    const nextValue = value ?? ""
                    if (nextValue === "none") return
                    const dataset = datasets.find((row) => readString(row, ["code", "datasetCode"]) === nextValue)
                    setDatasetCode(nextValue)
                    setPreviewRows([])
                    setPreviewMeta(null)
                    setDimensions(readStringArray(dataset, ["allowedDimensions", "allowed_dimensions"]).slice(0, 2).join(", "))
                    setMeasures(readStringArray(dataset, ["allowedMeasures", "allowed_measures"]).slice(0, 2).join(", "))
                  }}
                  disabled={loading}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select data source" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Select data source</SelectItem>
                    {datasets.map((dataset, index) => {
                      const code = readString(dataset, ["code", "datasetCode"])
                      return (
                        <SelectItem key={`dataset-${code}-${index}`} value={code}>
                          {readString(dataset, ["name"], code)}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Export format">
                <Select
                  value={outputFormat}
                  onValueChange={(value) => {
                    if (value === "CSV" || value === "XLSX" || value === "PDF") setOutputFormat(value)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="XLSX">Excel (.xlsx)</SelectItem>
                    <SelectItem value="CSV">CSV (.csv)</SelectItem>
                    <SelectItem value="PDF">PDF (.pdf)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Group by columns">
                <Input value={dimensions} onChange={(event) => setDimensions(event.target.value)} />
              </Field>
              <Field label="Measures">
                <Input value={measures} onChange={(event) => setMeasures(event.target.value)} />
              </Field>
              {datasetCode === "PAYROLL_RESULTS" ? <Field label="Payroll currency">
                <Input value={payrollCurrency} maxLength={3} placeholder="All currencies" onChange={(event) => setPayrollCurrency(event.target.value)} />
              </Field> : null}
              <Field label="From">
                <DatePickerPresets value={fromDate} onChange={setFromDate} placeholder="Start date" />
              </Field>
              <Field label="To">
                <DatePickerPresets value={toDate} onChange={setToDate} placeholder="End date" />
              </Field>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {dimensionOptions.slice(0, 10).map((option) => (
                <button
                  key={`dim-${option}`}
                  type="button"
                  className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
                  onClick={() => setDimensions((current) => parseCsv(current).includes(option) ? current : [current, option].filter(Boolean).join(", "))}
                >
                  {option}
                </button>
              ))}
              {measureOptions.slice(0, 8).map((option) => (
                <button
                  key={`measure-${option}`}
                  type="button"
                  className="rounded border border-primary/25 px-2 py-1 text-xs text-primary hover:bg-primary/10"
                  onClick={() => setMeasures((current) => parseCsv(current).includes(option) ? current : [current, option].filter(Boolean).join(", "))}
                >
                  {option}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void runPreview()} disabled={running || loading}>
                {running ? <FluentLoadingIndicator data-icon="inline-start" className="animate-spin" /> : <PlayIcon data-icon="inline-start" />}
                Preview
              </Button>
              <Button type="button" variant="outline" onClick={() => void exportCurrentReport()} disabled={exporting || loading}>
                {exporting ? <FluentLoadingIndicator data-icon="inline-start" className="animate-spin" /> : <DownloadIcon data-icon="inline-start" />}
                Export {outputFormat}
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-md border border-border bg-card p-3">
              <h3 className="text-sm font-semibold">Save configuration</h3>
              <div className="mt-3 grid gap-3">
                <Field label="Report name">
                  <Input value={reportName} onChange={(event) => setReportName(event.target.value)} placeholder="Finance headcount summary" />
                </Field>
                <Field label="Visibility">
                  <Select
                    value={visibility}
                    onValueChange={(value) => {
                      if (
                        value === "PRIVATE" ||
                        value === "DEPARTMENT" ||
                        value === "SHARED" ||
                        value === "ADMIN_ONLY"
                      ) {
                        setVisibility(value)
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PRIVATE">Private</SelectItem>
                      <SelectItem value="DEPARTMENT">Department</SelectItem>
                      <SelectItem value="SHARED">Shared</SelectItem>
                      <SelectItem value="ADMIN_ONLY">Admin only</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                {visibility === "DEPARTMENT" ? (
                  <Field label="Department scope">
                    <Select
                      value={departmentScopeId || "own"}
                      onValueChange={(value) => setDepartmentScopeId(!value || value === "own" ? "" : value)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Own department" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="own">Own department</SelectItem>
                        {departments.map((department) => {
                          const id = readString(department, ["id"])
                          return (
                            <SelectItem key={id} value={id}>
                              {readString(department, ["name"], id)}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : null}
                <Button type="button" variant="outline" onClick={() => void saveCurrentReport()} disabled={saving}>
                  {saving ? <FluentLoadingIndicator data-icon="inline-start" className="animate-spin" /> : <SaveIcon data-icon="inline-start" />}
                  {editingSavedId ? "Update report" : "Save report"}
                </Button>
                {editingSavedId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setEditingSavedId("")
                      setReportName("")
                      setVisibility("PRIVATE")
                      setDepartmentScopeId("")
                    }}
                  >
                    Cancel edit
                  </Button>
                ) : null}
              </div>
            </div>

          </div>
        </div>
      </Surface> : null}

      {workspace === "saved" ? <Surface>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Saved reports</h2>
            <p className="text-sm text-muted-foreground">Run a saved configuration or manage reports you created.</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => changeWorkspace("build")}>Build a report</Button>
        </div>
        {savedReports.length === 0 ? (
          <div className="border border-dashed border-border px-4 py-8 text-center">
            <BookmarkIcon aria-hidden className="mx-auto mb-2 size-6 text-primary" />
            <p className="font-medium">No saved reports yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Build and save a report to run it again later.</p>
          </div>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {savedReports.map((report) => {
              const id = readString(report, ["id"])
              return (
                <div key={id} className="flex min-w-0 items-center gap-3 border border-border bg-card p-3">
                  <button type="button" className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-primary" onClick={() => void runSaved(report)}>
                    <p className="truncate text-sm font-semibold">{readString(report, ["name"], "Saved report")}</p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {readString(report, ["datasetCode", "dataset_code"])} · {formatStatus(readString(report, ["visibility"]))}
                    </p>
                    <span className="mt-2 inline-block text-xs font-medium text-primary">Run report →</span>
                  </button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => void deleteSaved(report)} disabled={deletingSavedId === id} aria-label={`Delete ${readString(report, ["name"], "saved report")}`}>
                    {deletingSavedId === id ? <FluentLoadingIndicator className="size-4 animate-spin" /> : <Trash2Icon className="size-4" />}
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </Surface> : null}

      {workspace !== "overview" && workspace !== "statutory" ? <Surface>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Preview</h2>
            <p className="text-sm text-muted-foreground">
              {previewMeta
                ? `${workspace === "run" ? readString(selectedOperationalReport, ["name"], selectedOperationalCode) : readString(previewMeta, ["dataset_code", "datasetCode"], datasetCode)} · ${previewRows.length} rows`
                : "Run a report to preview results."}
            </p>
          </div>
        </div>
        {payrollPreviewPeriod ? <p className="mt-2 text-sm text-muted-foreground">
          {payrollPreviewPeriod.basis === "FINANCIAL_YEAR" ? "Financial year" : "Selected period"}{" "}
          {readString(payrollPreviewPeriod, ["dateFrom"])} to {readString(payrollPreviewPeriod, ["dateTo"])}
        </p> : null}
        {previewMeta ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {summaryCards.map((card) => (
              <div key={card.label} className="rounded-md border border-border bg-card px-3 py-3">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{metricValue(card.value)}</p>
              </div>
            ))}
          </div>
        ) : null}
        {mapPoints.length > 0 ? (
          <div className="mt-4 rounded-md border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Map view</h3>
                <p className="text-xs text-muted-foreground">{mapPoints.length} coordinate points in the current preview</p>
              </div>
            </div>
            <div className="relative mt-3 h-72 overflow-hidden rounded border border-border bg-[linear-gradient(0deg,hsl(var(--muted))_1px,transparent_1px),linear-gradient(90deg,hsl(var(--muted))_1px,transparent_1px)] bg-[size:40px_40px]">
              {mapPoints.map((point, index) => {
                const x = ((point.longitude + 180) / 360) * 100
                const y = ((90 - point.latitude) / 180) * 100
                return (
                  <span
                    key={`${point.latitude}-${point.longitude}-${index}`}
                    title={`${point.label}: ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`}
                    className="absolute size-3 rounded-full border-2 border-background bg-primary shadow-sm"
                    style={{
                      left: `calc(${Math.max(1, Math.min(99, x))}% - 6px)`,
                      top: `calc(${Math.max(1, Math.min(99, y))}% - 6px)`,
                    }}
                  />
                )
              })}
            </div>
          </div>
        ) : null}
        <div className="mt-4 overflow-x-auto rounded-md border border-border">
          <StandardTable className="min-w-full text-sm">
            <StandardTableHeader className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <StandardTableRow>
                {(previewColumns.length ? previewColumns : ["No preview"]).map((column) => (
                  <StandardTableHead key={column} className="px-3 py-2 font-medium">
                    {column.replace(/_/g, " ")}
                  </StandardTableHead>
                ))}
              </StandardTableRow>
            </StandardTableHeader>
            <StandardTableBody className="divide-y divide-border">
              {previewRows.length > 0 ? (
                previewRows.slice(0, 20).map((row, index) => (
                  <StandardTableRow key={`preview-${index}`}>
                    {previewColumns.map((column) => (
                      <StandardTableCell key={`${index}-${column}`} className="px-3 py-2 text-xs">
                        {typeof row[column] === "object" && row[column] !== null
                          ? JSON.stringify(row[column])
                          : String(row[column] ?? "-")}
                      </StandardTableCell>
                    ))}
                  </StandardTableRow>
                ))
              ) : (
                <StandardTableRow>
                  <StandardTableCell className="px-3 py-6 text-sm text-muted-foreground">
                    {running
                      ? "Running report…"
                      : previewMeta
                        ? "This report returned no rows for the selected filters."
                        : loading
                      ? "Loading report data and checking access…"
                      : loadIssues.length
                        ? "A preview is unavailable because one or more report sources could not be loaded."
                        : "No report preview yet. Choose a report and run it to see results."}
                  </StandardTableCell>
                </StandardTableRow>
              )}
            </StandardTableBody>
          </StandardTable>
        </div>
      </Surface> : null}
      </div>
    </>
  )

  if (embedded) return <div className="min-w-0 text-foreground">{content}</div>

  return (
    <PageShell surface="plain" className="overflow-hidden">
      <PageShellHeader
        icon={BarChart3Icon}
        title="Operational reports from live HRMS data"
        description="Reports & Analytics"
        actions={
          <>
            <Button variant="outline" size="sm" className="p-0">
              <Link className="inline-flex h-full items-center gap-2 px-3" href="/dashboard/operations/scheduled-reporting">
                <FileSpreadsheetIcon data-icon="inline-start" />
                Scheduled reports
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              Print
            </Button>
          </>
        }
      />
      {content}
    </PageShell>
  )
}

export default ReportsAnalyticsView
