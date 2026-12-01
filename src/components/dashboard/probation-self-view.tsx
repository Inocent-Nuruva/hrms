"use client"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import { Textarea } from "@/components/ui/textarea"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import {
  ArrowClockwise16Regular,
  CalendarLtr16Regular,
  DocumentBulletList16Regular,
  Gavel16Regular,
  PersonClock20Regular,
} from "@fluentui/react-icons"
import { toast } from "@/components/ui/fluent-toast-store"

import {
  CycleRail,
  DetailField,
  ScoreRing,
  StatusChip,
  TalentDoodleSprites,
  TimelineRail,
  asRecord,
  asRecordArray,
  formatDate,
  optionLabel,
  prettify,
  primaryButtonClass,
  readNumber,
  readString,
  rowId,
  textareaClass,
} from "@/components/dashboard/talent-visuals"
import { probationCriteriaFromCase, resolveMyProbationCase } from "@/components/dashboard/probation-case"
import {
  getMyProbation,
  submitMyProbationSelfAssessment,
  type AdminRecord,
} from "@/lib/admin-api"
import { forgetForbiddenRoute } from "@/lib/forbidden-routes"
import { useLeaveIfForbidden } from "@/hooks/use-forbidden-route-guard"
import { readStoredSessionTokens } from "@/lib/session-client"
import { SelfServicePage, SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import { ProfileErrorState, ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"

function readStoredToken() {
  return readStoredSessionTokens().accessToken.trim()
}

export function ProbationSelfView() {
  const leaveIfForbidden = useLeaveIfForbidden()
  const [record, setRecord] = React.useState<AdminRecord | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [comment, setComment] = React.useState("")
  const [ratings, setRatings] = React.useState<Array<{ code: string; name: string; maximumRating: number; required: boolean; rating: string; comment: string }>>([])
  const [objectives, setObjectives] = React.useState<Array<{ id: string; title: string; percent: string; comment: string }>>([])
  const [saving, setSaving] = React.useState(false)

  const load = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 12000)
    try {
      const payload = await getMyProbation(token, controller.signal)
      const caseRecord = resolveMyProbationCase(payload)
      setRecord(caseRecord)
      setRatings(
        probationCriteriaFromCase(caseRecord).map((item) => ({
          code: readString(item, ["code", "criterion_code", "criterionCode"]),
          name: readString(item, ["name", "title"], readString(item, ["code"])),
          maximumRating: readNumber(item, ["maximumRating", "maximum_rating"]) ?? 5,
          required: item.isRequired !== false && item.is_required !== false,
          rating: "",
          comment: "",
        })),
      )
      setObjectives(
        asRecordArray(caseRecord?.objectives).map((item) => ({
          id: rowId(item),
          title: readString(item, ["title", "name"], `Objective #${rowId(item)}`),
          percent: readString(item, ["employeeCompletionPercent", "employee_completion_percent"], ""),
          comment: readString(item, ["employeeProgressComment", "employee_progress_comment"]),
        })),
      )
    } catch (errorObject) {
      if (leaveIfForbidden(errorObject)) {
        window.clearTimeout(timeout)
        setLoading(false)
        return
      }
      setRecord(null)
      const aborted =
        (errorObject instanceof DOMException && errorObject.name === "AbortError") ||
        (errorObject instanceof Error && errorObject.name === "AbortError")
      setError(
        aborted
          ? "The probation service took too long to respond. Refresh to try again."
          : errorObject instanceof Error
            ? errorObject.message
            : "Could not load your probation.",
      )
    } finally {
      window.clearTimeout(timeout)
      setLoading(false)
    }
  }, [leaveIfForbidden])

  React.useEffect(() => {
    forgetForbiddenRoute("/dashboard/me/probation")
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const score = readNumber(record, [
    "managerScore",
    "manager_score",
    "minimumConfirmationScore",
    "minimum_confirmation_score",
  ])
  const caseId = rowId(record)
  const caseStatus = readString(record, ["status"]).toUpperCase()
  const cycles = asRecordArray(record?.reviewCycles)
  const currentCycleNumber = readNumber(record, ["currentCycleNumber", "current_cycle_number"])
  const currentCycle =
    cycles.find((cycle) => readNumber(cycle, ["cycleNumber", "cycle_number"]) === currentCycleNumber) ??
    cycles[0] ??
    null
  const assessmentSubmittedAt = currentCycle?.selfAssessmentSubmittedAt ?? currentCycle?.self_assessment_submitted_at
  const assessmentRequired = currentCycle?.selfAssessmentRequired ?? currentCycle?.self_assessment_required
  const assessmentOpen =
    caseStatus === "SELF_ASSESSMENT_PENDING" && assessmentRequired !== false && !assessmentSubmittedAt
  const cycleStepStatus =
    ["DRAFT", "OBJECTIVES_PENDING", "ACTIVE", "EXTENDED"].includes(caseStatus)
      ? "ACTIVE"
      : ["NOT_CONFIRMED", "TERMINATION_RECOMMENDED", "CANCELLED"].includes(caseStatus)
        ? "HR_REVIEW_PENDING"
        : caseStatus

  async function onSubmit() {
    const token = readStoredToken()
    if (!token || !caseId) return
    if (!assessmentOpen) return
    if (!comment.trim()) {
      toast.error("Add an overall comment before submitting.")
      return
    }
    const incompleteRating = ratings.find((item) => item.required && item.rating.trim() === "")
    if (incompleteRating) {
      toast.error(`Add a rating for ${incompleteRating.name}.`)
      return
    }
    const invalidRating = ratings.find((item) => {
      const rating = Number(item.rating)
      return !Number.isFinite(rating) || rating < 0 || rating > item.maximumRating
    })
    if (invalidRating) {
      toast.error(`${invalidRating.name} must be rated from 0 to ${invalidRating.maximumRating}.`)
      return
    }
    const invalidProgress = objectives.find((item) => {
      if (!item.percent.trim()) return false
      const percent = Number(item.percent)
      return !Number.isFinite(percent) || percent < 0 || percent > 100
    })
    if (invalidProgress) {
      toast.error(`${invalidProgress.title} progress must be between 0 and 100%.`)
      return
    }
    setSaving(true)
    try {
      await submitMyProbationSelfAssessment(token, caseId, {
        overall_comment: comment.trim(),
        ratings: ratings
          .filter((item) => item.code && item.rating.trim())
          .map((item) => ({
            criterion_code: item.code,
            rating: Number(item.rating),
            comment: item.comment || undefined,
          })),
        objectives: objectives
          .filter((item) => item.id && item.percent)
          .map((item) => ({
            objective_id: Number(item.id),
            completion_percent: Number(item.percent),
            comment: item.comment || undefined,
          })),
      })
      toast.success("Self-assessment submitted.")
      await load()
    } catch (errorObject) {
      toast.error(errorObject instanceof Error ? errorObject.message : "Could not submit the assessment.")
    } finally {
      setSaving(false)
    }
  }

  const policyLabel = record
    ? optionLabel(asRecord(record.policy)) === "—"
      ? readString(record, ["policy_name", "policyName"], "—")
      : optionLabel(asRecord(record.policy))
    : "—"

  return (
    <SelfServicePage
      icon={PersonClock20Regular}
      title={record ? "Your confirmation path" : "No active probation"}
      description={
        record
          ? "See where you sit in the cycle, update objectives, and send your self-assessment."
          : "If HR opens a probation case for you, it will appear here with the review timeline."
      }
      badges={record ? <StatusChip value={readString(record, ["status"], "OPEN")} /> : null}
      actions={
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? <FluentLoadingIndicator className="size-4 animate-spin" /> : <ArrowClockwise16Regular />}
          Refresh
        </button>
      }
      facts={
        record && !loading
          ? [
              {
                icon: <CalendarLtr16Regular />,
                label: "Due",
                value: formatDate(record.currentDueDate ?? record.current_due_date),
                hint: `Cycle ${readString(record, ["currentCycleNumber", "current_cycle_number"], "1")}`,
              },
              { icon: <DocumentBulletList16Regular />, label: "Policy", value: policyLabel },
              {
                icon: <Gavel16Regular />,
                label: "Decision",
                value: prettify(readString(record, ["finalDecision", "final_decision"], "Pending")),
              },
            ]
          : undefined
      }
    >
      <TalentDoodleSprites />
      <SelfServiceStack>
      {error ? <ProfileErrorState message={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <ProfileLoadingState label="Loading your probation record..." />
      ) : record ? (
        <>
          <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="rounded-xl border border-border bg-card p-4">
              <ScoreRing value={score} label="Latest score" />
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">Timeline</h2>
              <div className="mt-4">
                <TimelineRail
                  items={[
                    {
                      label: "Started",
                      value: formatDate(record.currentStartDate ?? record.current_start_date ?? record.originalStartDate),
                    },
                    {
                      label: "Self-assessment",
                      value: formatDate(currentCycle?.selfAssessmentSubmittedAt ?? currentCycle?.self_assessment_submitted_at) === "—"
                        ? "Not submitted"
                        : formatDate(currentCycle?.selfAssessmentSubmittedAt ?? currentCycle?.self_assessment_submitted_at),
                    },
                    {
                      label: "Due",
                      value: formatDate(record.currentDueDate ?? record.current_due_date),
                    },
                  ]}
                />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">Cycle</h2>
              <div className="mt-4">
                <CycleRail
                  steps={["ACTIVE", "SELF_ASSESSMENT_PENDING", "MANAGER_REVIEW_PENDING", "HR_REVIEW_PENDING", "CONFIRMED"]}
                  current={cycleStepStatus || "ACTIVE"}
                />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <DetailField label="Case" value={readString(record, ["caseNo", "case_no"], `Case #${caseId}`)} />
                <DetailField label="Extensions" value={readString(record, ["extensionCount", "extension_count"], "0")} />
              </div>
            </div>
          </div>

          {assessmentOpen ? <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold">Self-assessment</h2>
                <p className="text-xs text-muted-foreground">
                  Rate required criteria and update objective progress before submitting your assessment.
                </p>
              </div>
              <button type="button" className={primaryButtonClass} onClick={() => void onSubmit()} disabled={saving}>
                {saving ? <FluentLoadingIndicator className="size-4 animate-spin" /> : "Submit assessment"}
              </button>
            </div>
            <div className="mt-4 grid gap-3">
              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">Overall comment</span>
                <Textarea className={textareaClass} value={comment} onChange={(event) => setComment(event.target.value)} />
              </label>
              {ratings.map((item, index) => (
                <div key={`${item.code}-${index}`} className="grid gap-2 rounded-xl bg-muted/40 p-3 md:grid-cols-[minmax(0,1fr)_120px]">
                  <div>
                    <p className="text-sm font-medium">
                      {item.name}{item.required ? <span className="text-rose-600"> *</span> : <span className="ml-1 text-xs text-muted-foreground">Optional</span>}
                    </p>
                    <Input
                      className="mt-2"
                      aria-label={`${item.name} comment`}
                      value={item.comment}
                      placeholder="Comment"
                      onChange={(event) =>
                        setRatings((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, comment: event.target.value } : entry,
                          ),
                        )
                      }
                    />
                  </div>
                  <FormField label="Rating">
                    <Input
                      aria-label={`${item.name} rating`}
                      type="number"
                      min={0}
                      max={item.maximumRating}
                      step="0.1"
                      value={item.rating}
                      onChange={(event) =>
                        setRatings((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, rating: event.target.value } : entry,
                          ),
                        )
                      }
                    />
                  </FormField>
                </div>
              ))}
              {objectives.map((item, index) => (
                <div key={item.id || index} className="grid gap-2 rounded-xl border border-border p-3 md:grid-cols-[minmax(0,1fr)_120px]">
                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <Input
                      className="mt-2"
                      aria-label={`${item.title} progress comment`}
                      value={item.comment}
                      placeholder="Progress comment"
                      onChange={(event) =>
                        setObjectives((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, comment: event.target.value } : entry,
                          ),
                        )
                      }
                    />
                  </div>
                  <FormField label="% complete">
                    <Input
                      aria-label={`${item.title} % complete`}
                      type="number"
                      min={0}
                      max={100}
                      step="1"
                      value={item.percent}
                      onChange={(event) =>
                        setObjectives((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, percent: event.target.value } : entry,
                          ),
                        )
                      }
                    />
                  </FormField>
                </div>
              ))}
            </div>
          </div>
          : assessmentRequired === false ? (
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              This policy does not require an employee self-assessment.
            </div>
          ) : assessmentSubmittedAt ? (
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              Your self-assessment has been submitted and is waiting for the next review stage.
            </div>
          ) : ["CONFIRMED", "NOT_CONFIRMED", "TERMINATION_RECOMMENDED", "CANCELLED"].includes(caseStatus) ? null : (
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              Self-assessment opens when your probation review is due.
            </div>
          )}
        </>
      ) : error ? null : (
        <div className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          There is no probation case assigned to you right now.
        </div>
      )}
      </SelfServiceStack>
    </SelfServicePage>
  )
}
