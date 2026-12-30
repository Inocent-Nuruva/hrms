"use client"

import * as React from "react"
import { Button, Field, Input, Textarea } from "@fluentui/react-components"
import { Add20Regular, Lightbulb20Regular, Settings20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { adminRequest, listEmployees } from "@/lib/admin-api"
import type { KpiDefinition, KpiPeriod } from "@/lib/kpi-api"
import { scorecardApi, type ScorecardTemplate } from "@/lib/scorecard-api"
import { KpiFluentSelect } from "./kpi-fluent-fields"
import { KpiFeedback } from "./kpi-page-elements"
import { KpiSearchSelect } from "./kpi-search-select"
import { HrEvidenceProvider } from "../hr-evidence-provider"

type Suggestion = {
  employeeId: number
  status: string
  reason?: string
  source?: {
    definitionId: number
    weight: string
    responsibility: string
    deliverable: string
    target: Record<string, unknown>
    replacesAssignmentId?: number
  }
}
type InputLine = { responsibility: string; deliverable: string; target: string; trainingProgramCode?: string;
  sourceType?: string; providerCode?: string; metricCode?: string }
type MovementReview = {
  movementId: number | null
  sourceId: number
  sourceType: "MOVEMENT" | "HIRE" | "PROBATION" | "POSITION" | "MAPPING" | "PERIOD" | "OBJECTIVE"
  employeeId: number | null
  employeeName: string
  effectiveOn: string
  mappingId: number | null
}
const root = "/api/hr/kpi"

export function PositionKpiSuggestions({
  token,
  canConfigure,
  periods,
  definitions,
  onSubmitted,
}: {
  token: string
  canConfigure: boolean
  periods: KpiPeriod[]
  definitions: KpiDefinition[]
  onSubmitted: () => void
}) {
  const [panel, setPanel] = React.useState<
    "generate" | "mapping" | "initiative" | null
  >(null)
  const [templates, setTemplates] = React.useState<ScorecardTemplate[]>([])
  const [templateId, setTemplateId] = React.useState("")
  const [positionId, setPositionId] = React.useState("")
  const [jobPurpose, setJobPurpose] = React.useState("")
  const [effectiveFrom, setEffectiveFrom] = React.useState("")
  const [periodId, setPeriodId] = React.useState("")
  const [replacementReason, setReplacementReason] = React.useState("")
  const [employee, setEmployee] = React.useState("")
  const [employees, setEmployees] = React.useState<number[]>([])
  const [lines, setLines] = React.useState<Record<number, InputLine>>({})
  const [rows, setRows] = React.useState<Suggestion[]>([])
  const [error, setError] = React.useState("")
  const [notice, setNotice] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [reviews, setReviews] = React.useState<MovementReview[]>([])
  const [initiative, setInitiative] = React.useState({
    type: "project",
    code: "",
    name: "",
    description: "",
    startDate: "",
    endDate: "",
  })
  const template = templates.find(({ id }) => id === Number(templateId))
  const name = (id: number) =>
    definitions.find((item) => item.id === id)?.currentVersion?.name ??
    `KPI #${id}`
  const loadEmployees = React.useCallback(
    async (search: string) =>
      (await listEmployees(token, { search, limit: 20 })).rows.map((row) => ({
        id: Number(row.id),
        label: `${row.first_name} ${row.last_name} · ${row.employee_no ?? row.id}`,
      })),
    [token],
  )
  function open(mode: "generate" | "mapping" | "initiative") {
    setError("")
    setNotice("")
    setPanel(mode)
    if (mode === "mapping")
      void scorecardApi
        .templates(token)
        .then((rows) =>
          setTemplates(rows.filter(({ status }) => status === "published")),
        )
        .catch((cause: Error) => setError(cause.message))
    if (mode === "generate")
      void adminRequest<MovementReview[]>(
        `${root}/position-suggestions/movements`,
        { token, dedupe: false },
      )
        .then(setReviews)
        .catch((cause: Error) => setError(cause.message))
  }
  const update = (id: number, field: keyof InputLine, value: string) =>
    setLines((current) => ({
      ...current,
      [id]: {
        ...(current[id] ?? { responsibility: "", deliverable: "", target: "" }),
        [field]: value,
      },
    }))
  async function save(submit = false) {
    setBusy(true)
    setError("")
    try {
      if (panel === "initiative") {
        await adminRequest(`${root}/initiatives`, {
          token,
          method: "POST",
          body: { ...initiative, endDate: initiative.endDate || undefined },
        })
        setNotice("Initiative available for KPI assignment.")
        setPanel(null)
        setInitiative({
          type: "project",
          code: "",
          name: "",
          description: "",
          startDate: "",
          endDate: "",
        })
      } else if (panel === "mapping") {
        const responsibilities = template!.items.map(({ definitionId }) => {
          const line = lines[definitionId]
          const version = definitions.find(
            ({ id }) => id === definitionId,
          )?.currentVersion
          let target: Record<string, unknown>
          if (version?.direction === "range") {
            const [min, max] = line.target.split(",").map(Number)
            target = { min, max }
          } else if (version?.measurementType === "binary") {
            if (!["true", "false"].includes(line.target.trim().toLowerCase()))
              throw new Error("Enter true or false for a Yes/No KPI.")
            target = { value: line.target.trim().toLowerCase() === "true" }
          } else if (
            ["qualitative", "milestone"].includes(
              version?.measurementType ?? "",
            )
          ) {
            target = { description: line.target }
          } else target = { value: Number(line.target) }
          return {
            definitionId,
            responsibility: line.responsibility,
            deliverable: line.deliverable,
            target,
            trainingProgramCode: line.sourceType === "TRAINING" ? line.trainingProgramCode?.trim().toUpperCase() : undefined,
            operationalSource: line.sourceType === "ATTENDANCE_HOURS" ? { type: line.sourceType } :
              line.sourceType === "EXTERNAL_DAILY_METRIC" ? { type: line.sourceType,
                providerCode: line.providerCode?.trim().toUpperCase(), metricCode: line.metricCode?.trim().toUpperCase() } : undefined,
          }
        })
        await adminRequest(`${root}/position-mappings`, {
          token,
          method: "POST",
          body: {
            positionId: Number(positionId),
            templateId: Number(templateId),
            effectiveFrom,
            jobPurpose,
            responsibilities,
          },
        })
        setNotice("Position mapping published.")
        setPanel(null)
      } else {
        const response = await adminRequest<Suggestion[]>(
          `${root}/position-suggestions${submit ? "" : "/preview"}`,
          {
            token,
            method: "POST",
            body: { periodId: Number(periodId), employeeIds: employees, replacementReason: replacementReason.trim() || undefined },
            dedupe: false,
          },
        )
        setRows(response)
        if (submit) {
          setNotice("New suggestions were sent for independent review.")
          onSubmitted()
        }
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "KPI setup could not be saved.",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button appearance="secondary" icon={<Lightbulb20Regular aria-hidden="true" />} onClick={() => open("generate")}>
          Suggest KPIs from positions
        </Button>
        {canConfigure && (
          <Button appearance="secondary" icon={<Settings20Regular aria-hidden="true" />} onClick={() => open("mapping")}>
            Configure position mapping
          </Button>
        )}
        {canConfigure && (
          <Button appearance="secondary" icon={<Add20Regular aria-hidden="true" />} onClick={() => open("initiative")}>
            Add project or objective
          </Button>
        )}
      </div>
      {canConfigure && <HrEvidenceProvider token={token} purpose="KPI" />}
      {!panel && notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
      <AppDrawer
        open={panel !== null}
        title={
          panel === "mapping"
            ? "Position KPI mapping"
            : panel === "initiative"
              ? "Project or strategic objective"
              : "Suggest KPIs from positions"
        }
        size="lg"
        busy={busy}
        onOpenChange={(visible) => {
          if (!visible) setPanel(null)
        }}
      >
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
          {notice && <KpiFeedback intent="success">{notice}</KpiFeedback>}
          {panel === "initiative" && (
            <>
              <label className="text-sm">
                Initiative type
                <KpiFluentSelect
                  value={initiative.type}
                  onChange={(event) =>
                    setInitiative({ ...initiative, type: event.target.value })
                  }
                >
                  <option value="project">Project</option>
                  <option value="objective">Strategic objective</option>
                </KpiFluentSelect>
              </label>
              <Field label="Reference code" required>
                <Input
                  value={initiative.code}
                  onChange={(_, data) =>
                    setInitiative({
                      ...initiative,
                      code: data.value.toUpperCase(),
                    })
                  }
                />
              </Field>
              <Field label="Name" required>
                <Input
                  value={initiative.name}
                  onChange={(_, data) =>
                    setInitiative({ ...initiative, name: data.value })
                  }
                />
              </Field>
              <Field label="Description" required>
                <Textarea
                  value={initiative.description}
                  onChange={(_, data) =>
                    setInitiative({ ...initiative, description: data.value })
                  }
                />
              </Field>
              <Field label="Start date" required>
                <Input
                  type="date"
                  value={initiative.startDate}
                  onChange={(_, data) =>
                    setInitiative({ ...initiative, startDate: data.value })
                  }
                />
              </Field>
              <Field label="End date">
                <Input
                  type="date"
                  value={initiative.endDate}
                  onChange={(_, data) =>
                    setInitiative({ ...initiative, endDate: data.value })
                  }
                />
              </Field>
            </>
          )}
          {panel === "mapping" && (
            <>
              <Field label="Position ID" required>
                <Input
                  type="number"
                  min={1}
                  value={positionId}
                  onChange={(_, data) => setPositionId(data.value)}
                />
              </Field>
              <Field label="Effective from" required>
                <Input
                  type="date"
                  value={effectiveFrom}
                  onChange={(_, data) => setEffectiveFrom(data.value)}
                />
              </Field>
              <Field label="Job purpose" required>
                <Textarea
                  value={jobPurpose}
                  onChange={(_, data) => setJobPurpose(data.value)}
                />
              </Field>
              <label className="text-sm">
                Published scorecard template
                <KpiFluentSelect
                  required
                  value={templateId}
                  onChange={(event) => {
                    setTemplateId(event.target.value)
                    setLines({})
                  }}
                >
                  <option value="">Select template</option>
                  {templates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </KpiFluentSelect>
              </label>
              {template?.items.map(({ definitionId, weight }) => (
                <fieldset
                  key={definitionId}
                  className="grid gap-2 rounded border p-3"
                >
                  <legend className="text-sm font-medium">
                    {name(definitionId)} · {weight}%
                  </legend>
                  <Field label="Job responsibility" required>
                    <Input
                      value={lines[definitionId]?.responsibility ?? ""}
                      onChange={(_, data) =>
                        update(definitionId, "responsibility", data.value)
                      }
                    />
                  </Field>
                  <Field label="Expected deliverable" required>
                    <Input
                      value={lines[definitionId]?.deliverable ?? ""}
                      onChange={(_, data) =>
                        update(definitionId, "deliverable", data.value)
                      }
                    />
                  </Field>
                  <Field
                    label="Target"
                    hint="For a range, enter minimum and maximum separated by a comma."
                    required
                  >
                    <Input
                      value={lines[definitionId]?.target ?? ""}
                      onChange={(_, data) =>
                        update(definitionId, "target", data.value)
                      }
                    />
                  </Field>
                  {definitions.find((item) => item.id === definitionId)?.currentVersion?.measurementType === "numeric" && <>
                    <Field label="Verified KPI source">
                      <select className="rounded border bg-background p-2" value={lines[definitionId]?.sourceType ?? ""}
                        onChange={(event) => update(definitionId, "sourceType", event.target.value)}>
                        <option value="">Manual evidence</option>
                        <option value="TRAINING">Verified training completions</option>
                        <option value="ATTENDANCE_HOURS">Locked attendance hours</option>
                        <option value="EXTERNAL_DAILY_METRIC">Signed daily provider metric</option>
                      </select>
                    </Field>
                    {lines[definitionId]?.sourceType === "TRAINING" && <Field label="Training program code" required>
                      <Input value={lines[definitionId]?.trainingProgramCode ?? ""} required
                        onChange={(_, data) => update(definitionId, "trainingProgramCode", data.value)} />
                    </Field>}
                    {lines[definitionId]?.sourceType === "EXTERNAL_DAILY_METRIC" && <>
                      <Field label="Provider code" required>
                        <Input value={lines[definitionId]?.providerCode ?? ""} required
                          onChange={(_, data) => update(definitionId, "providerCode", data.value)} />
                      </Field>
                      <Field label="Daily metric code" required>
                        <Input value={lines[definitionId]?.metricCode ?? ""} required
                          onChange={(_, data) => update(definitionId, "metricCode", data.value)} />
                      </Field>
                    </>}
                  </>}
                </fieldset>
              ))}
            </>
          )}
          {panel === "generate" && (
            <>
              {reviews.length > 0 && (
                <details>
                  <summary>Recent changes to review</summary>
                  <ul className="divide-y">
                    {reviews.map((review) => (
                      <li
                        key={[review.sourceType, review.sourceId, review.employeeId, review.effectiveOn].join(":")}
                        className="flex flex-wrap items-center gap-2 py-2 text-sm"
                      >
                        <span>
                          {review.employeeName} · {review.effectiveOn}
                          {" · " + ({
                            MOVEMENT: "Employee movement", HIRE: "Hire",
                            PROBATION: "Probation confirmation", POSITION: "Position change",
                            MAPPING: "Position mapping", PERIOD: "Reporting period", OBJECTIVE: "Strategic objective",
                          }[review.sourceType] ?? "Employee movement")}
                          {review.employeeId && !review.mappingId ? " · Position mapping required" : ""}
                        </span>
                        {review.employeeId !== null && (
                        <Button
                          type="button"
                          size="small"
                          disabled={employees.includes(review.employeeId)}
                          onClick={() => {
                            if (review.employeeId !== null) setEmployees([...employees, review.employeeId])
                            setRows([])
                          }}
                        >
                          Add to review
                        </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <label className="text-sm">
                Reporting period
                <KpiFluentSelect
                  required
                  value={periodId}
                  onChange={(event) => {
                    setPeriodId(event.target.value)
                    setRows([])
                  }}
                >
                  <option value="">Select period</option>
                  {periods.map((period) => (
                    <option key={period.id} value={period.id}>
                      {period.label}
                    </option>
                  ))}
                </KpiFluentSelect>
              </label>
              <KpiSearchSelect
                label="Employee"
                value={employee}
                onChange={setEmployee}
                load={loadEmployees}
                fluentDropdown
              />
              <Button
                type="button"
                className="justify-self-start"
                disabled={!employee || employees.includes(Number(employee))}
                onClick={() => {
                  setEmployees([...employees, Number(employee)])
                  setRows([])
                }}
              >
                Add employee
              </Button>
              <ul>
                {employees.map((id) => (
                  <li key={id}>
                    Employee #{id}{" "}
                    <Button
                      type="button"
                      appearance="subtle"
                      onClick={() => {
                        setEmployees(employees.filter((value) => value !== id))
                        setRows([])
                      }}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
              <Field label="Reason for proposing replacements" hint="Leave blank to suggest only new assignments. Existing KPIs stay active until a replacement is approved.">
                <Textarea value={replacementReason} maxLength={2000} onChange={(_, data) => {
                  setReplacementReason(data.value)
                  setRows([])
                }} />
              </Field>
              {rows.length > 0 && (
                <ul className="divide-y border-y">
                  {rows.map((row) => (
                    <li
                      className="py-2 text-sm"
                      key={`${row.employeeId}-${row.source?.definitionId ?? "none"}`}
                    >
                      <strong>Employee #{row.employeeId}</strong> ·{" "}
                      {row.status.toLowerCase().replaceAll("_", " ")}
                      {row.reason ? <p>{row.reason}</p> : null}
                      {row.source && (
                        <p>
                          {name(row.source.definitionId)} ·{" "}
                          {row.source.responsibility} · {row.source.deliverable}
                          {row.source.replacesAssignmentId && " · Replaces KPI assignment #" + row.source.replacesAssignmentId}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <div className="flex gap-2">
            <Button
              type="submit"
              appearance="primary"
              disabled={
                busy ||
                (panel === "mapping" && !template) ||
                (panel === "generate" && (!employees.length || !periodId))
              }
            >
              {panel === "mapping"
                ? "Save mapping"
                : panel === "initiative"
                  ? "Save initiative"
                  : "Preview suggestions"}
            </Button>
            {panel === "generate" &&
              rows.some(({ status }) => status === "SUGGESTED" || status === "REPLACEMENT_SUGGESTED") && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void save(true)}
                >
                  Submit for approval
                </Button>
              )}
          </div>
        </form>
      </AppDrawer>
    </>
  )
}
