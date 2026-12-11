"use client"

import * as React from "react"
import { ManagementReportPreview } from "./management-report-preview"
import {
  Button,
  Field,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Textarea,
} from "@fluentui/react-components"
import { Ribbon24Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest, downloadAdminBlob, listEmployees } from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readKpiToken, readKpiWorkspace } from "@/lib/kpi-session"
import { KpiFeedback, KpiPage } from "./kpi/kpi-page-elements"
import { KpiFluentSelect } from "./kpi/kpi-fluent-fields"
import { KpiSearchSelect } from "./kpi/kpi-search-select"

const root = "/api/hr/engagement"
const kinds = {
  RECOGNITION: "Recognition",
  AWARD: "Awards",
  REWARD: "Rewards",
} as const
type Kind = keyof typeof kinds
type Category = {
  id: number
  code: string
  kind: Kind
  name: string
  policy: { rewardMode?: string; componentCode?: string }
}
type Campaign = {
  id: number
  title: string
  categoryId: number
  criteria: Array<{ label: string; weight: number }>
}
type Budget = {
  id: number
  title: string
  currency: string
  limit?: string
  committed?: string
}
type Recipient = {
  id?: number
  employeeId?: number
  employeeName: string
  amount?: string
  acknowledgedAt?: string
  paymentStatus?: string
  confirmedReference?: string
  recoveredAmount?: string
  recoveryAuthorized?: string
  recoveryStatus?: string
  paymentException?: "OPEN" | "RESOLVED"
}
type Case = {
  id: number
  status: string
  title: string
  kind: Kind
  effectiveDate: string
  version: number
  categoryId?: number
  requestedBy?: number
  campaignId?: number
  reason?: string
  evidenceReference?: string
  publicMessage?: string
  announceOn?: string | null
  recipients: Recipient[]
  handoff?: { status: string; message: string | null }
}
type Panel =
  | "nomination"
  | "policy"
  | "campaign"
  | "budget"
  | "schedule"
  | "review"
  | "recovery"
  | "payment-exception"
  | null

function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Dar_es_Salaam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

export function EngagementWorkspace({
  personal = false,
}: {
  personal?: boolean
}) {
  const actor = useDashboardActor()
  const token = actor.ready ? readKpiToken() : ""
  const can = (permission: string) =>
    canPerformPermission(actor.permissionLabels, `engagement:${permission}`)
  const manage = !personal && (can("read") || can("finance") || can("schedule"))
  const [kind, setKind] = React.useState<Kind>("RECOGNITION")
  const [cases, setCases] = React.useState<Case[]>([])
  const [categories, setCategories] = React.useState<Category[]>([])
  const [campaigns, setCampaigns] = React.useState<Campaign[]>([])
  const [budgets, setBudgets] = React.useState<Budget[]>([])
  const [selection, setSelection] = React.useState<number[]>([])
  const [employee, setEmployee] = React.useState("")
  const [recipients, setRecipients] = React.useState<
    Array<{ id: number; amount: string }>
  >([])
  const [panel, setPanel] = React.useState<Panel>(null)
  const [selectedCase, setSelectedCase] = React.useState<Case | null>(null)
  const [form, setForm] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [page, setPage] = React.useState(1)
  const [total, setTotal] = React.useState(0)
  const [summary, setSummary] = React.useState<Array<{ status: string; count: number }>>([])
  const [filters, setFilters] = React.useState<Record<string, string>>({})
  const query = new URLSearchParams({ ...filters, ...(manage ? { kind } : {}), page: String(page) }).toString()
  const [viewer, setViewer] = React.useState<{
    employeeId: number | null
    companyMembershipId: number | null
  }>({ employeeId: null, companyMembershipId: null })
  const nominate = can("nominate")
  const finance = can("finance")
  const configure = can("configure")
  const load = React.useCallback(async (signal?: AbortSignal) => {
    if (!token) return
    const requests = await readKpiWorkspace(token, () => Promise.all([
      adminRequest<{ rows: Case[]; total: number; viewer: typeof viewer; summary?: typeof summary }>(
        `${root}/${manage ? "cases" : "my-cases"}?${query}`,
        { token, dedupe: false, signal },
      ),
      manage || nominate
        ? adminRequest<Category[]>(`${root}/categories`, {
            token,
            dedupe: false,
            signal,
          })
        : Promise.resolve([]),
      nominate || configure
        ? adminRequest<Campaign[]>(`${root}/campaigns`, {
            token,
            dedupe: false,
            signal,
          })
        : Promise.resolve([]),
      finance || nominate
        ? adminRequest<Budget[]>(
            `${root}/${finance ? "budgets" : "budget-options"}`,
            { token, dedupe: false, signal },
          )
        : Promise.resolve([]),
    ]), signal)
    setCases(requests[0].rows)
    setTotal(requests[0].total)
    setSummary(requests[0].summary ?? [])
    setViewer(requests[0].viewer)
    setCategories(requests[1])
    setCampaigns(requests[2])
    setBudgets(requests[3])
  }, [token, manage, query, nominate, finance, configure])
  React.useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch((cause: Error) => {
      if (!controller.signal.aborted && cause.name !== "AbortError") setError(cause.message)
    })
    return () => controller.abort()
  }, [load])

  const loadPeople = React.useCallback(
    async (search: string) => {
      const result = await listEmployees(token, { search, limit: 20 })
      return result.rows.map((row) => ({
        id: Number(row.id),
        label: `${row.first_name ?? ""} ${row.last_name ?? ""} · ${row.employee_no ?? row.id}`,
      }))
    },
    [token],
  )

  const request = (path: string, body: unknown) =>
    adminRequest(`${root}/${path}`, {
      token,
      method: "POST",
      body,
      dedupe: false,
    })
  const start = (name: Panel, row?: Case) => {
    setForm({
      effective_date: today(),
      visibility: "PRIVATE",
      reward_mode: "CASH",
      currency: "TZS",
    })
    setRecipients([])
    setEmployee("")
    setSelectedCase(row ?? null)
    setError("")
    setPanel(name)
  }
  async function run(task: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError("")
    try {
      await task()
      await load()
      setNotice(message)
      setPanel(null)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save the engagement record.",
      )
    } finally {
      setBusy(false)
    }
  }
  async function downloadFile(path: string, name: string) {
    try {
      const { blob, filename } = await downloadAdminBlob(
        `${root}/${path}`,
        token,
        name,
      )
      const href = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = href
      anchor.download = filename
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Download failed.")
    }
  }
  const set = (key: string, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))
  const field = (
    key: string,
    label: string,
    type: React.ComponentProps<typeof Input>["type"] = "text",
    required = true,
  ) => (
    <Field label={label} required={required}>
      <Input
        type={type}
        value={form[key] ?? ""}
        onChange={(_, data) => set(key, data.value)}
      />
    </Field>
  )
  const choice = (
    key: string,
    label: string,
    options: Array<{ value: string; label: string }>,
  ) => (
    <Field label={label} required>
      <KpiFluentSelect
        aria-label={label}
        value={form[key] ?? ""}
        onChange={(event) => set(key, event.target.value)}
      >
        <option value="">Select</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </KpiFluentSelect>
    </Field>
  )
  const chooseRows = (
    key: string,
    label: string,
    rows: Array<{ id: number; title: string }>,
  ) =>
    choice(
      key,
      label,
      rows.map((row) => ({ value: String(row.id), label: row.title })),
    )
  const categoryOptions = categories
    .filter((row) => row.kind === kind)
    .map(({ id, name }) => ({ id, title: name }))
  const selectedCampaign = campaigns.find(
    (campaign) => campaign.id === selectedCase?.campaignId,
  )
  const action = (row: Case, decision: string) =>
    run(
      () =>
        request(`cases/${row.id}/decisions`, {
          action: decision,
          version: row.version,
        }),
      "Case updated.",
    )
  const titles = {
    nomination: "New nomination",
    policy: "New policy version",
    campaign: "New award campaign",
    budget: "New reward budget",
    schedule: "Schedule payroll rewards",
    review: "Record a decision",
    recovery: "Link payroll recovery",
    "payment-exception": "Record payment exception",
  }

  function save() {
    if (panel === "nomination")
      return run(
        () =>
          request("cases", {
            kind,
            category_id: Number(form.category_id),
            title: form.title,
            reason: form.reason,
            visibility: form.visibility,
            effective_date: form.effective_date,
            evidence_reference: form.evidence_reference || undefined,
            campaign_id:
              kind === "AWARD" ? Number(form.campaign_id) : undefined,
            budget_id: kind === "REWARD" ? Number(form.budget_id) : undefined,
            evaluation_id: form.evaluation_id
              ? Number(form.evaluation_id)
              : undefined,
            related_case_id: form.related_case_id
              ? Number(form.related_case_id)
              : undefined,
            recipients: recipients.map(({ id, amount }) => ({
              employee_id: id,
              ...(kind === "REWARD" && { amount }),
            })),
          }),
        "Nomination draft created.",
      )
    if (panel === "policy")
      return run(
        () =>
          request("categories", {
            kind,
            code: (form.code ?? "").toUpperCase(),
            name: form.name,
            effective_from: form.effective_date,
            description: form.description ?? "",
            minimum_service_years: form.minimum_service_years
              ? Number(form.minimum_service_years)
              : undefined,
            minimum_award_score: form.minimum_award_score
              ? Number(form.minimum_award_score)
              : undefined,
            certificate_text: form.certificate_text || undefined,
            ...(kind === "REWARD" && {
              currency: form.currency,
              reward_mode: form.reward_mode,
              component_code: form.component_code || undefined,
              minimum_value: form.minimum_value || undefined,
              maximum_value: form.maximum_value || undefined,
              non_payroll_authority: form.non_payroll_authority || undefined,
              carry_forward_days: form.carry_forward_days ? Number(form.carry_forward_days) : undefined,
              automatic_payroll_calendar_id: form.automatic_payroll_calendar_id ? Number(form.automatic_payroll_calendar_id) : undefined,
            }),
          }),
        "Policy version saved.",
      )
    if (panel === "campaign")
      return run(
        () =>
          request("campaigns", {
            category_id: Number(form.category_id),
            title: form.title,
            opens_on: form.opens_on,
            closes_on: form.closes_on,
            panel_ids: (form.panel_ids ?? "")
              .split(",")
              .filter(Boolean)
              .map(Number),
            criteria: (form.criteria ?? "")
              .split("\n")
              .filter(Boolean)
              .map((line) => {
                const [label, weight] = line.split(":")
                return { label: label.trim(), weight: Number(weight) }
              }),
          }),
        "Campaign created.",
      )
    if (panel === "budget")
      return run(
        () =>
          request("budgets", {
            title: form.title,
            starts_on: form.starts_on,
            ends_on: form.ends_on,
            currency: form.currency,
            limit: form.limit,
          }),
        "Reward budget created.",
      )
    if (panel === "schedule")
      return run(async () => {
        await request("rewards/schedule", {
          period_id: Number(form.period_id),
          case_ids: selection,
          carry_forward: form.carry_forward === "yes",
        })
        setSelection([])
      }, "Rewards staged for payroll input approval.")
    if (panel === "recovery" && selectedCase)
      return run(
        () =>
          request(`rewards/${selectedCase.id}/recoveries`, {
            recipient_id: Number(form.recipient_id),
            deduction_id: Number(form.deduction_id),
            reason: form.comment,
            calculation_error_reference: form.calculation_error_reference,
          }),
        "Payroll recovery linked.",
      )
    if (panel === "payment-exception" && selectedCase)
      return run(
        () => request(`rewards/${selectedCase.id}/payment-exceptions`, {
          recipient_id: Number(form.recipient_id),
          action: form.action,
          reason: form.comment,
          evidence_reference: form.evidence_reference,
        }),
        "Payment exception recorded.",
      )
    if (panel === "review" && selectedCase)
      return run(
        () =>
          request(`cases/${selectedCase.id}/decisions`, {
            action: form.action,
            version: selectedCase.version,
            comment: form.comment || undefined,
            scores:
              form.action === "REVIEW" && selectedCampaign
                ? selectedCampaign.criteria.map((_, index) =>
                    Number(form[`score-${index}`]),
                  )
                : undefined,
            delivery_reference: form.delivery_reference || undefined,
            announce_on: form.action === "PUBLISH" ? form.announce_on || undefined : undefined,
          }),
        "Decision recorded.",
      )
  }

  if (!actor.ready) return <p className="p-6">Loading engagement records…</p>
  if (!manage && !can("own"))
    return <p className="p-6">Engagement access is required.</p>
  const displayed = manage ? cases : cases.filter((row) => row.kind === kind)
  return (
    <KpiPage
      personal={personal}
      icon={Ribbon24Regular}
      title={personal ? "My recognition and rewards" : "Employee engagement"}
    >
      {notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
      {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
      <div className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(kinds) as Kind[]).map((value) => (
          <Button
            key={value}
            appearance={kind === value ? "primary" : "secondary"}
            onClick={() => {
              setKind(value)
              setPage(1)
              setSelection([])
            }}
          >
            {kinds[value]}
          </Button>
        ))}
        {nominate && (
          <Button onClick={() => start("nomination")}>New nomination</Button>
        )}
        {manage && configure && (
          <Button onClick={() => start("policy")}>New policy version</Button>
        )}
        {manage && configure && kind === "AWARD" && (
          <Button onClick={() => start("campaign")}>New award campaign</Button>
        )}
        {manage && finance && kind === "REWARD" && (
          <Button onClick={() => start("budget")}>New budget</Button>
        )}
        {manage && can("schedule") && kind === "REWARD" && (
          <Button
            disabled={!selection.length}
            onClick={() => start("schedule")}
          >
            Schedule selected
          </Button>
        )}
        {manage &&
          can("export") &&
          ["csv", "xlsx", "pdf"].map((format) => (
            <Button
              key={format}
              onClick={() =>
                void downloadFile(
                  `reports/${format}?${query}`,
                  `engagement-register.${format}`,
                )
              }
            >
              Export {format.toUpperCase()}
            </Button>
          ))}
        {kind === "REWARD" &&
          finance &&
          can("reward-export") &&
          ["csv", "xlsx", "pdf"].map((format) => (
            <Button
              key={format}
              onClick={() =>
                void downloadFile(
                  `rewards/reconciliation/${format}?${query}`,
                  `reward-reconciliation.${format}`,
                )
              }
            >
              Reconciliation {format.toUpperCase()}
            </Button>
          ))}
      </div>
      {manage && kind !== "REWARD" && can("export") && <ManagementReportPreview token={token} query={query} options={[
        { value: "trend", label: "Recognition and award trends", endpoint: root + "/reports" },
      ]} />}
      {manage && kind === "REWARD" && finance && can("reward-export") && <ManagementReportPreview token={token} query={query} options={[
        { value: "department", label: "Reward expenditure by department", endpoint: root + "/rewards/reconciliation" },
      ]} />}
      <details className="mb-4 rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">Filter cases</summary>
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault()
          const values = new FormData(event.currentTarget)
          setFilters(Object.fromEntries([...values.entries()].filter(([, value]) => value).map(([name, value]) => [name, String(value)])))
          setPage(1)
          setSelection([])
        }} onReset={() => { setFilters({}); setPage(1); setSelection([]) }}>
          <Field label="Effective from"><Input name="from" type="date" /></Field>
          <Field label="Effective to"><Input name="to" type="date" /></Field>
          <Field label="Status">
            <select name="status" className="rounded border bg-background p-2">
              <option value="">All statuses</option>
              {["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED", "REJECTED", "SCHEDULED", "DELIVERED", "CANCELLED"].map((status) =>
                <option key={status} value={status}>{status[0] + status.slice(1).toLowerCase()}</option>)}
            </select>
          </Field>
          {manage && <>
            <Field label="Employee ID"><Input name="employeeId" type="number" min={1} /></Field>
            <Field label="Department ID"><Input name="departmentId" type="number" min={1} /></Field>
            <Field label="Current branch ID"><Input name="branchId" type="number" min={1} /></Field>
          </>}
          <Button type="submit">Apply</Button>
          <Button type="reset" appearance="subtle">Clear</Button>
        </form>
      </details>
      {manage && summary.length > 0 && (
        <dl className="mb-4 flex flex-wrap gap-3" aria-label="Case totals by status">
          {summary.map(({ status, count }) => <div key={status} className="rounded-lg border px-4 py-2">
            <dt className="text-sm capitalize text-muted-foreground">{status.toLowerCase()}</dt>
            <dd className="font-semibold tabular-nums">{count}</dd>
          </div>)}
        </dl>
      )}
      {kind === "REWARD" && finance && budgets.length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {budgets.map((budget) => (
            <section
              key={budget.id}
              className="rounded-lg border border-border p-4"
            >
              <h2 className="font-medium">{budget.title}</h2>
              <p className="text-sm text-muted-foreground">
                {budget.currency} {budget.committed} committed of {budget.limit}
              </p>
            </section>
          ))}
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table aria-label="Engagement cases" size="small">
          <TableHeader>
            <TableRow>
              {["Reference", "Case", "Recipients", "Status", "Actions"].map(
                (label) => (
                  <TableHeaderCell key={label}>{label}</TableHeaderCell>
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayed.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  {manage &&
                    can("schedule") &&
                    row.kind === "REWARD" &&
                    (row.status === "APPROVED" || (row.status === "SCHEDULED" &&
                      row.recipients.every(({ paymentStatus }) => ["DRAFT", "APPROVED"].includes(paymentStatus ?? "")))) && (
                      <input
                        type="checkbox"
                        aria-label={`Select ENG-${row.id}`}
                        checked={selection.includes(row.id)}
                        onChange={(event) =>
                          setSelection((ids) =>
                            event.target.checked
                              ? [...ids, row.id]
                              : ids.filter((id) => id !== row.id),
                          )
                        }
                      />
                    )}{" "}
                  ENG-{row.id}
                </TableCell>
                <TableCell>
                  <span className="block font-medium">{row.title}</span>
                  {row.handoff && <p className="text-sm">
                    Payroll handoff {row.handoff.status.toLowerCase()}{row.handoff.message && " · " + row.handoff.message}
                  </p>}
                  <span className="block text-sm text-muted-foreground">
                    {row.status === "PUBLISHED" ? row.publicMessage ?? row.effectiveDate : row.reason ?? row.effectiveDate}
                  </span>
                  {row.announceOn ? <p className="text-sm">Announcement scheduled for {row.announceOn}</p> : null}
                </TableCell>
                <TableCell>
                  {row.recipients.map((item, index) => (
                    <span key={item.employeeId ?? index} className="block">
                      {item.employeeName}
                      {item.amount ? ` · ${item.amount}` : ""}
                      {item.paymentStatus
                        ? ` · ${item.paymentStatus.toLowerCase().replaceAll("_", " ")}`
                        : ""}
                      {item.recoveredAmount
                        ? ` · ${item.recoveredAmount} recovered`
                        : ""}
                      {item.paymentException ? ` · exception ${item.paymentException.toLowerCase()}` : ""}
                    </span>
                  ))}
                </TableCell>
                <TableCell>{row.status.toLowerCase()}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-2">
                    {nominate &&
                      row.status === "DRAFT" &&
                      row.requestedBy === viewer.companyMembershipId && (
                        <Button
                          size="small"
                          disabled={busy}
                          onClick={() => void action(row, "SUBMIT")}
                        >
                          Submit
                        </Button>
                      )}
                    {manage &&
                      (can("review") ||
                        can("approve") ||
                        can("publish") ||
                        finance) &&
                      !["DRAFT", "CANCELLED", "REJECTED", "DELIVERED"].includes(
                        row.status,
                      ) && (
                        <Button
                          size="small"
                          onClick={() => start("review", row)}
                        >
                          Review case
                        </Button>
                      )}
                    {manage &&
                      can("schedule") &&
                      row.status === "SCHEDULED" &&
                      row.recipients.every(
                        (recipient) => recipient.paymentStatus === "CANCELLED",
                      ) && (
                        <Button
                          size="small"
                          onClick={() =>
                            void run(
                              () => request(`rewards/${row.id}/release`, {}),
                              "Reward returned for scheduling.",
                            )
                          }
                        >
                          Release cancelled input
                        </Button>
                      )}
                    {manage &&
                      finance &&
                      canPerformPermission(
                        actor.permissionLabels,
                        "payroll:deductions-read",
                      ) &&
                      row.recipients.some(
                        ({ paymentStatus }) => paymentStatus === "PAID",
                      ) && (
                        <Button
                          size="small"
                          onClick={() => start("recovery", row)}
                        >
                          Link recovery
                        </Button>
                      )}
                    {manage && finance && row.recipients.some((item) =>
                      (item.paymentStatus === "FAILED" && item.paymentException !== "OPEN") ||
                      (item.paymentStatus === "PAID" && item.paymentException === "OPEN")) && (
                      <Button size="small" onClick={() => start("payment-exception", row)}>
                        Payment exception
                      </Button>
                    )}
                    {!manage &&
                      [
                        "APPROVED",
                        "PUBLISHED",
                        "SCHEDULED",
                        "DELIVERED",
                      ].includes(row.status) &&
                      row.recipients.some(
                        (person) =>
                          person.employeeId === viewer.employeeId &&
                          !person.acknowledgedAt,
                      ) && (
                        <Button
                          size="small"
                          onClick={() => void action(row, "ACKNOWLEDGE")}
                        >
                          Acknowledge
                        </Button>
                      )}
                    {row.kind !== "REWARD" &&
                      ["APPROVED", "PUBLISHED"].includes(row.status) &&
                      (manage ||
                        row.recipients.some(
                          (person) => person.employeeId === viewer.employeeId,
                        )) && (
                        <Button
                          size="small"
                          onClick={() =>
                            void downloadFile(
                              `cases/${row.id}/certificate.pdf`,
                              `ENG-${row.id}.pdf`,
                            )
                          }
                        >
                          Certificate
                        </Button>
                      )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!displayed.length && (
          <p className="p-4 text-sm text-muted-foreground">
            No matching cases.
          </p>
        )}
      </div>
      {total > 50 && (
        <div className="mt-3 flex items-center gap-2">
          <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>Page {page}</span>
          <Button
            disabled={page * 50 >= total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
      <AppDrawer
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) setPanel(null)
        }}
        title={panel ? titles[panel] : "Engagement"}
        size="lg"
        busy={busy}
      >
        <form
          className="grid gap-4 p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
          {panel === "nomination" && (
            <>
              {field("title", "Title")}
              {chooseRows("category_id", "Category", categoryOptions)}
              {kind === "AWARD" &&
                chooseRows(
                  "campaign_id",
                  "Campaign",
                  campaigns.filter(
                    ({ categoryId }) => categoryId === Number(form.category_id),
                  ),
                )}
              {kind === "REWARD" &&
                chooseRows("budget_id", "Reward budget", budgets)}
              <Field label="Reason" required>
                <Textarea
                  value={form.reason ?? ""}
                  onChange={(_, data) => set("reason", data.value)}
                />
              </Field>
              {field("evidence_reference", "Evidence reference", "text", false)}
              {field("effective_date", "Effective date", "date")}
              {kind !== "REWARD" &&
                choice("visibility", "Publication audience", [
                  { value: "PRIVATE", label: "Private" },
                  { value: "DEPARTMENT", label: "Department" },
                  { value: "COMPANY", label: "Company" },
                ])}
              {field(
                "related_case_id",
                "Related engagement reference",
                "number",
                false,
              )}
              {field(
                "evaluation_id",
                "Finalized evaluation ID",
                "number",
                false,
              )}
              {manage ? (
                <div className="space-y-2">
                  <KpiSearchSelect
                    label="Recipient"
                    value={employee}
                    onChange={setEmployee}
                    load={loadPeople}
                    fluentDropdown
                  />
                  <Button
                    type="button"
                    disabled={
                      !employee ||
                      recipients.some(({ id }) => id === Number(employee))
                    }
                    onClick={() =>
                      setRecipients([
                        ...recipients,
                        { id: Number(employee), amount: "" },
                      ])
                    }
                  >
                    Add recipient
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  disabled={!viewer.employeeId || recipients.length > 0}
                  onClick={() =>
                    setRecipients([{ id: viewer.employeeId!, amount: "" }])
                  }
                >
                  Add myself
                </Button>
              )}
              {recipients.map((item) => (
                <div key={item.id} className="flex items-end gap-2">
                  <span>Employee #{item.id}</span>
                  {kind === "REWARD" && (
                    <Field label="Value" required>
                      <Input
                        inputMode="decimal"
                        value={item.amount}
                        onChange={(_, data) =>
                          setRecipients(
                            recipients.map((row) =>
                              row.id === item.id
                                ? { ...row, amount: data.value }
                                : row,
                            ),
                          )
                        }
                      />
                    </Field>
                  )}
                  <Button
                    type="button"
                    onClick={() =>
                      setRecipients(
                        recipients.filter((row) => row.id !== item.id),
                      )
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </>
          )}
          {panel === "policy" && (
            <>
              {field("code", "Policy code")}
              {field("name", "Policy name")}
              {field("effective_date", "Effective from", "date")}
              {field("description", "Policy description", "text", false)}
              {field(
                "minimum_service_years",
                "Minimum service years",
                "number",
                false,
              )}
              {kind === "AWARD" &&
                field(
                  "minimum_award_score",
                  "Minimum committee score (%)",
                  "number",
                  false,
                )}
              {kind === "REWARD" ? (
                <>
                  {choice("reward_mode", "Reward treatment", [
                    { value: "CASH", label: "Cash" },
                    { value: "NON_CASH", label: "Noncash" },
                  ])}
                  {field("currency", "Currency")}
                  {field(
                    "component_code",
                    "Payroll earning component code",
                    "text",
                    form.reward_mode === "CASH",
                  )}
                  {form.reward_mode === "NON_CASH" &&
                    !form.component_code &&
                    field(
                      "non_payroll_authority",
                      "Approved statutory basis for non-payroll delivery",
                    )}
                  {field("minimum_value", "Minimum value", "text", false)}
                  {field("maximum_value", "Maximum value", "text", false)}
                  {form.component_code && field("carry_forward_days", "Maximum payroll carry-forward days", "number", false)}
                  {form.component_code && can("schedule") && canPerformPermission(actor.permissionLabels, "payroll:inputs") &&
                    field("automatic_payroll_calendar_id", "Payroll calendar ID for automatic handoff under your membership", "number", false)}
                </>
              ) : (
                field("certificate_text", "Certificate wording", "text", false)
              )}
            </>
          )}
          {panel === "campaign" && (
            <>
              {chooseRows("category_id", "Category", categoryOptions)}
              {field("title", "Campaign title")}
              {field("opens_on", "Nominations open", "date")}
              {field("closes_on", "Nominations close", "date")}
              {field("panel_ids", "Committee membership IDs, comma separated")}
              <Field label="Criterion and weight per line (Label:50)" required>
                <Textarea
                  value={form.criteria ?? ""}
                  onChange={(_, data) => set("criteria", data.value)}
                />
              </Field>
            </>
          )}
          {panel === "budget" && (
            <>
              {field("title", "Budget title")}
              {field("starts_on", "Starts on", "date")}
              {field("ends_on", "Ends on", "date")}
              {field("currency", "Currency")}
              {field("limit", "Approved limit")}
            </>
          )}
          {panel === "schedule" && (
            <>
              {field("period_id", "Original payroll period ID", "number")}
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.carry_forward === "yes"}
                  onChange={(event) => set("carry_forward", event.target.checked ? "yes" : "")} />
                Use the next eligible period if the cutoff has passed
              </label>
              <p>{selection.length} rewards selected.</p>
            </>
          )}
          {panel === "recovery" && selectedCase && (
            <>
              {choice(
                "recipient_id",
                "Paid recipient",
                selectedCase.recipients
                  .filter(
                    ({ id, paymentStatus }) => id && paymentStatus === "PAID",
                  )
                  .map(({ id, employeeName }) => ({
                    value: String(id),
                    label: employeeName,
                  })),
              )}
              {field("deduction_id", "Approved payroll deduction ID", "number")}
              {field("calculation_error_reference", "Calculation-error reference on the approved deduction")}
              {field("comment", "Reason")}
            </>
          )}
          {panel === "payment-exception" && selectedCase && (
            <>
              {choice("action", "Action", [
                { value: "OPEN", label: "Open for failed payment" },
                { value: "RESOLVE", label: "Close after payment confirmation" },
              ])}
              {choice("recipient_id", "Recipient", selectedCase.recipients
                .filter((item) => form.action === "OPEN"
                  ? item.paymentStatus === "FAILED" && item.paymentException !== "OPEN"
                  : form.action === "RESOLVE" && item.paymentStatus === "PAID" && item.paymentException === "OPEN")
                .map((item) => ({ value: String(item.id), label: item.employeeName })))}
              {field("evidence_reference", "Payroll or payment evidence reference")}
              {field("comment", "Reason")}
            </>
          )}
          {panel === "review" && selectedCase && (
            <>
              {choice("action", "Decision", [
                ...(can("review") && selectedCase.status === "SUBMITTED"
                  ? [{ value: "REVIEW", label: "Record review" }]
                  : []),
                ...((selectedCase.kind === "REWARD"
                  ? finance
                  : can("approve")) && selectedCase.status === "REVIEWED"
                  ? [{ value: "APPROVE", label: "Approve" }]
                  : []),
                ...(can("review") &&
                ["SUBMITTED", "REVIEWED"].includes(selectedCase.status)
                  ? [{ value: "REJECT", label: "Reject" }]
                  : []),
                ...(can("publish") &&
                selectedCase.kind !== "REWARD" &&
                selectedCase.status === "APPROVED"
                  ? [{ value: "PUBLISH", label: "Publish" }]
                  : []),
                ...(finance &&
                selectedCase.kind === "REWARD" &&
                ["APPROVED", "SCHEDULED"].includes(selectedCase.status)
                  ? [{ value: "DELIVER", label: "Record noncash delivery" }]
                  : []),
                ...((selectedCase.kind === "REWARD"
                  ? finance
                  : can("approve")) &&
                ["SUBMITTED", "REVIEWED", "APPROVED", "PUBLISHED"].includes(
                  selectedCase.status,
                )
                  ? [{ value: "CANCEL", label: "Cancel" }]
                  : []),
              ])}
              <Field
                label={
                  form.action === "PUBLISH"
                    ? "Published announcement"
                    : "Decision comment"
                }
              >
                <Textarea
                  value={form.comment ?? ""}
                  onChange={(_, data) => set("comment", data.value)}
                />
              </Field>
              {form.action === "PUBLISH" && field("announce_on", "Announcement date (optional)", "date")}
              {form.action === "REVIEW" &&
                selectedCampaign?.criteria.map((criterion, index) => (
                  <React.Fragment key={criterion.label}>
                    {field(
                      `score-${index}`,
                      `${criterion.label} out of 100`,
                      "number",
                    )}
                  </React.Fragment>
                ))}
              {form.action === "DELIVER" &&
                field("delivery_reference", "Delivery evidence reference")}
            </>
          )}
          <div>
            <Button
              type="submit"
              appearance="primary"
              disabled={busy || (panel === "nomination" && !recipients.length)}
            >
              Save
            </Button>
          </div>
        </form>
      </AppDrawer>
    </KpiPage>
  )
}
