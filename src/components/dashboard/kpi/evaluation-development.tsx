"use client"

import * as React from "react"
import { Button, Field, Input, Textarea } from "@fluentui/react-components"
import { adminRequest } from "@/lib/admin-api"
import { readKpiToken, readKpiWorkspace } from "@/lib/kpi-session"
import type { Competency, ScalePoint } from "@/lib/evaluation-api"
import { KpiFluentSelect } from "./kpi-fluent-fields"
import { KpiFeedback } from "./kpi-page-elements"
import { KpiSearchSelect, type KpiChoice } from "./kpi-search-select"

const api = "/api/hr/kpi/evaluations"
const actions = {
  REVIEW_MEETING: "Record review meeting",
  CALIBRATION: "Record calibration",
  OPEN_APPEAL: "File appeal",
  RESOLVE_APPEAL: "Resolve appeal",
  PROPOSE_PLAN: "Propose improvement plan",
  APPROVE_PLAN: "Approve improvement plan",
  PLAN_UPDATE: "Record progress",
  CLOSE_PLAN: "Close plan",
  ASSIGN_REVIEWER: "Appoint evaluator",
}
type Action = keyof typeof actions
type RecordItem = {
  id: number
  action: Action | "ADDITIONAL_EVALUATOR"
  createdAt: string
  details: {
    notes?: string
    dueOn?: string
    relatedId?: number
    outcome?: string
    trainingProgramId?: number
    trainingProgramName?: string
    employeeId?: number
    weight?: number
  }
}
type History = {
  role: "employee" | "manager" | "hr"
  canCalibrate: boolean
  currentCalibrationId: number | null
  rows: RecordItem[]
}

export function EvaluationDevelopment({
  id,
  status,
  disputed,
  token,
  competencies,
  scale,
}: {
  id: number
  status: string
  disputed: boolean
  token: string
  competencies: Competency[]
  scale: ScalePoint[]
}) {
  const [history, setHistory] = React.useState<History | null>(null)
  const [action, setAction] = React.useState<Action | "">("")
  const [fields, setFields] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const loadPrograms = React.useCallback(async (search: string): Promise<KpiChoice[]> => {
    const programs = await readKpiWorkspace(token, () => adminRequest<Array<{ id: number; code: string; title: string; revision: number }>>(
      `${api}/${id}/development/programs?search=${encodeURIComponent(search)}`,
      { token, dedupe: false },
    ))
    return programs.map((program) => ({
      id: program.id,
      label: `${program.title} (${program.code} · v${program.revision})`,
    }))
  }, [id, token])
  React.useEffect(() => {
    let active = true
    if (token)
      void readKpiWorkspace(token, () => adminRequest<History>(`${api}/${id}/development`, {
        token,
        dedupe: false,
      }))
        .then((data) => {
          if (active) setHistory(data)
        })
        .catch((reason: Error) => {
          if (active) setError(reason.message)
        })
    return () => {
      active = false
    }
  }, [token, id, status, disputed])
  if (!history)
    return error ? <KpiFeedback intent="error">{error}</KpiFeedback> : null
  const { rows, role, canCalibrate } = history
  const options: Action[] = []
  const openAppeals = rows.filter(
    (item) =>
      item.action === "OPEN_APPEAL" &&
      !rows.some(
        ({ action, details }) =>
          action === "RESOLVE_APPEAL" && details.relatedId === item.id,
      ),
  )
  const pendingPlans = rows.filter(
    (item) =>
      item.action === "PROPOSE_PLAN" &&
      !rows.some(
        ({ action, details }) =>
          action === "APPROVE_PLAN" && details.relatedId === item.id,
      ),
  )
  const activePlans = rows.filter(
    (item) =>
      item.action === "PROPOSE_PLAN" &&
      rows.some(
        ({ action, details }) =>
          action === "APPROVE_PLAN" && details.relatedId === item.id,
      ) &&
      !rows.some(
        ({ action, details }) =>
          action === "CLOSE_PLAN" && details.relatedId === item.id,
      ),
  )
  if (
    role !== "employee" &&
    ["manager_submitted", "hr_reviewed", "approved", "finalized"].includes(
      status,
    )
  )
    options.push("REVIEW_MEETING")
  if (
    canCalibrate &&
    ["manager_submitted", "hr_reviewed", "approved"].includes(status) &&
    !history.currentCalibrationId
  )
    options.push("CALIBRATION")
  if (
    canCalibrate &&
    ["self_draft", "self_submitted", "manager_draft"].includes(status)
  )
    options.push("ASSIGN_REVIEWER")
  if (
    role === "employee" &&
    disputed &&
    !rows.some(({ action }) => action === "OPEN_APPEAL")
  )
    options.push("OPEN_APPEAL")
  if (canCalibrate && openAppeals.length) options.push("RESOLVE_APPEAL")
  if (role !== "employee" && status === "finalized")
    options.push("PROPOSE_PLAN")
  if (canCalibrate && pendingPlans.length) options.push("APPROVE_PLAN")
  if (activePlans.length) options.push("PLAN_UPDATE")
  if (canCalibrate && activePlans.length) options.push("CLOSE_PLAN")
  const targets =
    action === "RESOLVE_APPEAL"
      ? openAppeals
      : action === "APPROVE_PLAN"
        ? pendingPlans
        : ["PLAN_UPDATE", "CLOSE_PLAN"].includes(action)
          ? activePlans
          : []
  const change = (name: string, value: string) =>
    setFields((current) => ({ ...current, [name]: value }))
  async function save() {
    setBusy(true)
    setError("")
    try {
      const adjustedRatings = Object.fromEntries(competencies
        .filter(({ code }) => fields[`rating-${code}`])
        .map(({ code }) => [code, Number(fields[`rating-${code}`])]))
      const body =
        action === "ASSIGN_REVIEWER"
          ? {
              employeeId: Number(fields.employeeId),
              weight: Number(fields.weight),
            }
          : {
              action,
              notes: fields.notes,
              dueOn: fields.dueOn || undefined,
              outcome: fields.outcome || undefined,
              relatedId: fields.relatedId
                ? Number(fields.relatedId)
                : undefined,
              trainingProgramId: fields.programId
                ? Number(fields.programId)
                : undefined,
              adjustedRatings: action === "CALIBRATION" && Object.keys(adjustedRatings).length ? adjustedRatings : undefined,
            }
      const route =
        action === "ASSIGN_REVIEWER" ? "additional-evaluators" : "development"
      setHistory(
        await adminRequest<History>(`${api}/${id}/${route}`, {
          token,
          method: "POST",
          body,
          dedupe: false,
        }),
      )
      setAction("")
      setFields({})
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The record could not be saved.",
      )
    } finally {
      setBusy(false)
    }
  }
  if (!options.length && !rows.length) return null
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="text-lg font-semibold">Review and development</h2>
      {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
      {rows.length > 0 && (
        <ol className="divide-y">
          {rows.map((event) => (
            <li key={event.id} className="py-2 text-sm">
              <p className="font-medium">
                #{event.id}{" "}
                {event.action === "ADDITIONAL_EVALUATOR"
                  ? "Additional evaluator appointed"
                  : actions[event.action]}
              </p>
              {event.details.notes && (
                <p className="whitespace-pre-wrap">{event.details.notes}</p>
              )}
              {event.details.employeeId && (
                <p>
                  Employee #{event.details.employeeId} · {event.details.weight}%
                  of competency assessment
                </p>
              )}
              {event.details.dueOn && <p>Date {event.details.dueOn}</p>}
              {event.details.outcome && (
                <p>
                  Outcome{" "}
                  {event.details.outcome.toLowerCase().replaceAll("_", " ")}
                </p>
              )}
              {event.details.trainingProgramId && (
                <p>
                  Recommended training program: {event.details.trainingProgramName ?? `#${event.details.trainingProgramId}`}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      {options.length > 0 && (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <label className="text-sm">
            Review action
            <KpiFluentSelect
              value={action}
              onChange={(event) => {
                setAction(event.target.value as Action | "")
                setFields({})
              }}
            >
              <option value="">Select an action</option>
              {options.map((option) => (
                <option value={option} key={option}>
                  {actions[option]}
                </option>
              ))}
            </KpiFluentSelect>
          </label>
          {action === "ASSIGN_REVIEWER" ? (
            <>
              <Field label="Evaluator employee ID" required>
                <Input
                  type="number"
                  min={1}
                  value={fields.employeeId ?? ""}
                  onChange={(_, data) => change("employeeId", data.value)}
                />
              </Field>
              <Field label="Competency weight (%)" required>
                <Input
                  type="number"
                  min={0.01}
                  max={99.99}
                  step={0.01}
                  value={fields.weight ?? ""}
                  onChange={(_, data) => change("weight", data.value)}
                />
              </Field>
            </>
          ) : (
            action && (
              <>
                {action === "CALIBRATION" && status !== "approved" && competencies.map(({ code, name }) => (
                  <label className="text-sm" key={code}>{name}
                    <KpiFluentSelect value={fields[`rating-${code}`] ?? ""} onChange={(event) => change(`rating-${code}`, event.target.value)}>
                      <option value="">Keep manager rating</option>
                      {scale.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                    </KpiFluentSelect>
                  </label>
                ))}
                <Field
                  label={
                    action === "PROPOSE_PLAN"
                      ? "Measurable goals and support"
                      : "Details"
                  }
                  required
                >
                  <Textarea
                    value={fields.notes ?? ""}
                    onChange={(_, data) => change("notes", data.value)}
                  />
                </Field>
                {["PROPOSE_PLAN", "REVIEW_MEETING"].includes(action) && (
                  <Field label="Review date" required>
                    <Input
                      type="date"
                      value={fields.dueOn ?? ""}
                      onChange={(_, data) => change("dueOn", data.value)}
                    />
                  </Field>
                )}
                {action === "PROPOSE_PLAN" && (
                  <>
                    <KpiSearchSelect
                      label="Recommended training program"
                      value={fields.programId ?? ""}
                      onChange={(value) => change("programId", value)}
                      load={loadPrograms}
                      emptyLabel="No program selected"
                      fluentDropdown
                    />
                    <p className="text-xs text-muted-foreground">Optional. Once HR approves this plan, its training recommendation appears in Training needs.</p>
                  </>
                )}
                {targets.length > 0 && (
                  <label className="text-sm">
                    Record
                    <KpiFluentSelect
                      required
                      value={fields.relatedId ?? ""}
                      onChange={(event) =>
                        change("relatedId", event.target.value)
                      }
                    >
                      <option value="">Select a record</option>
                      {targets.map((target) => (
                        <option key={target.id} value={target.id}>
                          #{target.id} {target.details.notes?.slice(0, 65)}
                        </option>
                      ))}
                    </KpiFluentSelect>
                  </label>
                )}
                {["RESOLVE_APPEAL", "CLOSE_PLAN"].includes(action) && (
                  <label className="text-sm">
                    Decision
                    <KpiFluentSelect
                      required
                      value={fields.outcome ?? ""}
                      onChange={(event) =>
                        change("outcome", event.target.value)
                      }
                    >
                      <option value="">Select a decision</option>
                      {(action === "RESOLVE_APPEAL"
                        ? ["UPHELD", "REVIEW_REQUIRED"]
                        : ["MET", "PARTIALLY_MET", "NOT_MET"]
                      ).map((result) => (
                        <option key={result} value={result}>
                          {result.toLowerCase().replaceAll("_", " ")}
                        </option>
                      ))}
                    </KpiFluentSelect>
                  </label>
                )}
              </>
            )
          )}
          {action && (
            <Button
              type="submit"
              appearance="primary"
              className="justify-self-start"
              disabled={busy}
            >
              Save record
            </Button>
          )}
        </form>
      )}
    </section>
  )
}

type AssessmentTask = {
  evaluationId: number
  employeeName: string
  submitted: boolean
  closed: boolean
  competencies: Array<{ code: string; name: string }>
  scale: Array<{ value: number; label: string }>
}

export function AdditionalEvaluationTasks() {
  const [tasks, setTasks] = React.useState<AssessmentTask[]>([])
  const [ratings, setRatings] = React.useState<
    Record<number, Record<string, number>>
  >({})
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const token = readKpiToken()
  React.useEffect(() => {
    let active = true
    if (token)
      void readKpiWorkspace(token, () => adminRequest<AssessmentTask[]>(`${api}/additional-assessments`, {
        token,
      }))
        .then((rows) => {
          if (active) setTasks(rows)
        })
        .catch((cause: Error) => {
          if (active) setError(cause.message)
        })
    return () => {
      active = false
    }
  }, [token])
  async function submit(id: number) {
    setBusy(true)
    setError("")
    try {
      await adminRequest(`${api}/${id}/additional-assessments`, {
        token,
        method: "POST",
        body: { ratings: ratings[id] },
      })
      setTasks((current) =>
        current.map((row) =>
          row.evaluationId === id ? { ...row, submitted: true } : row,
        ),
      )
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Assessment submission failed.",
      )
    } finally {
      setBusy(false)
    }
  }
  if (!tasks.length && !error) return null
  return (
    <section className="space-y-3 border-b border-border px-4 py-3 sm:px-6">
      <h2 className="text-sm font-semibold">Assigned competency reviews</h2>
      {error && <KpiFeedback intent="error">{error}</KpiFeedback>}
      {tasks.map((task) => (
        <form
          className="grid gap-2 border-t border-border pt-3"
          key={task.evaluationId}
          onSubmit={(event) => {
            event.preventDefault()
            void submit(task.evaluationId)
          }}
        >
          <h3 className="font-medium">{task.employeeName}</h3>
          {task.submitted || task.closed ? (
            <p className="text-sm">
              {task.submitted ? "Assessment submitted" : "Assessment closed"}
            </p>
          ) : (
            <>
              {task.competencies.map(({ code, name }) => (
                <label className="text-sm" key={code}>
                  {name}
                  <KpiFluentSelect
                    required
                    value={ratings[task.evaluationId]?.[code] ?? ""}
                    onChange={(event) => {
                      const value = event.target.value
                      if (value)
                        setRatings((current) => ({
                          ...current,
                          [task.evaluationId]: {
                            ...current[task.evaluationId],
                            [code]: Number(value),
                          },
                        }))
                    }}
                  >
                    <option value="">Select rating</option>
                    {task.scale.map((score) => (
                      <option key={score.value} value={score.value}>
                        {score.label}
                      </option>
                    ))}
                  </KpiFluentSelect>
                </label>
              ))}
              <Button
                type="submit"
                appearance="primary"
                className="justify-self-start"
                disabled={busy}
              >
                Submit assessment
              </Button>
            </>
          )}
        </form>
      ))}
    </section>
  )
}
