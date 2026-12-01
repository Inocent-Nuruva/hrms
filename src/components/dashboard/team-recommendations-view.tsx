"use client"

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useForbiddenRouteGuard } from "@/hooks/use-forbidden-route-guard"
import { canAccessDashboardRoute } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"
import {
  decideRecommendation,
  getReviewWorkspace,
  getTeamWorkspace,
  submitRecommendation,
  type Choices,
  type Destination,
  type Recommendation,
  type RecommendationKind,
  type ReviewDecision,
} from "@/lib/team-recommendations"
import { FormField } from "@/components/ui/form-field"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Textarea } from "@/components/ui/textarea"
import { DatePickerPresets } from "@/components/ui/date-picker-presets"
import {
  Add20Regular,
  ArrowClockwise20Regular,
  ArrowUndo16Regular,
  CheckmarkCircle16Regular,
  DismissCircle16Regular,
  Ribbon20Regular,
  Send16Regular,
} from "@fluentui/react-icons"
import { Button as FluentButton } from "@fluentui/react-components"
import { EyeIcon, PencilIcon } from "lucide-react"
import { SelfServicePage, SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import { ProfileSidePanel } from "@/components/dashboard/employee-profile/profile-side-panel"
import {
  RecordActionButton,
  RecordBadges,
  RecordFieldGrid,
  RecordTag,
  type ProfileRecordDisplay,
} from "@/components/dashboard/employee-profile/profile-record-views"
import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  ProfileReadOnlyCollection,
  RecordFilterChips,
  RecordStatusTag,
} from "@/components/dashboard/employee-profile/profile-kit"

const kinds: Record<RecommendationKind, string> = {
  PROMOTION: "Promotion",
  TRANSFER: "Transfer",
  DISCIPLINARY: "Disciplinary",
}
const states: Record<Recommendation["status"], string> = {
  SUBMITTED: "Submitted",
  RETURNED: "Returned",
  APPROVED: "Approved",
  REJECTED: "Rejected",
}
function failure(e: unknown) {
  return e instanceof Error ? e.message : "The request could not be completed."
}

function SubmissionForm({
  choices,
  previous,
  onSaved,
  onCancel,
}: {
  choices: Choices
  previous: Recommendation | null
  onSaved: () => void
  onCancel: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (previous) heading.current?.focus()
  }, [previous])
  const [employee, setEmployee] = useState(
    previous ? String(previous.employee_id) : ""
  )
  const [kind, setKind] = useState<RecommendationKind>(
    previous?.recommendation_type ?? "PROMOTION"
  )
  const [title, setTitle] = useState(
    previous?.proposal.proposed_position_title ?? ""
  )
  const [department, setDepartment] = useState(
    String(previous?.proposal.proposed_department_id ?? "")
  )
  const [branch, setBranch] = useState(
    String(previous?.proposal.proposed_branch_id ?? "")
  )
  const [date, setDate] = useState(previous?.proposed_effective_date ?? "")
  const [rationale, setRationale] = useState(previous?.rationale ?? "")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  async function send(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError("")
    if (!employee) {
      setError("Select a team member.")
      return
    }
    if (rationale.trim().length < 20) {
      setError("Enter at least 20 characters of rationale.")
      return
    }
    const proposal: Destination = {}
    if (kind === "PROMOTION") proposal.proposed_position_title = title.trim()
    if (kind === "TRANSFER") {
      if (!branch && !department) {
        setError("Choose a proposed department or branch.")
        return
      }
      if (branch) proposal.proposed_branch_id = Number(branch)
      if (department) proposal.proposed_department_id = Number(department)
    }
    setBusy(true)
    try {
      await submitRecommendation(readStoredSessionTokens().accessToken, {
        employee_id: Number(employee),
        recommendation_type: kind,
        rationale: rationale.trim(),
        proposal,
        ...(date ? { proposed_effective_date: date } : {}),
        ...(previous ? { revises_id: previous.id } : {}),
      })
      onSaved()
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  const availableDepartments = choices.departments.filter(
    (d) => !branch || d.branch_id == null || String(d.branch_id) === branch
  )
  return (
    <form onSubmit={send} className="space-y-4">
      <h2 ref={heading} tabIndex={-1} className="sr-only">
        {previous
          ? `Revise recommendation #${previous.id}`
          : "New recommendation"}
      </h2>
      {previous?.feedback && (
        <ProfileNotice tone="warning">HR feedback · {previous.feedback}</ProfileNotice>
      )}
      <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <FormField label="Team member" required>
          <FluentSelect
            ariaLabel="Team member"
            className="w-full"
            value={employee}
            onChange={(value) => setEmployee(value)}
            disabled={busy || !!previous}
            placeholder="Select a team member"
            options={[
              { value: "", label: "Select a team member" },
              ...choices.employees.map((x) => ({ value: String(x.id), label: x.name })),
            ]}
          />
        </FormField>
        <FormField label="Recommendation type">
          <FluentSelect
            ariaLabel="Recommendation type"
            className="w-full"
            value={kind}
            onChange={(value) => setKind(value as RecommendationKind)}
            disabled={busy || !!previous}
            options={Object.entries(kinds).map(([k, v]) => ({ value: k, label: v }))}
          />
        </FormField>
        {kind === "PROMOTION" && (
          <FormField label="Proposed position title" required>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={120}
            />
          </FormField>
        )}
        {kind === "TRANSFER" && (
          <>
            <FormField label="Proposed branch">
              <FluentSelect
                ariaLabel="Proposed branch"
                className="w-full"
                value={branch}
                disabled={busy}
                placeholder="Select a branch"
                onChange={(v) => {
                  setBranch(v)
                  const d = choices.departments.find(
                    (x) => String(x.id) === department
                  )
                  if (v && d?.branch_id && String(d.branch_id) !== v)
                    setDepartment("")
                }}
                options={[
                  { value: "", label: "Select a branch" },
                  ...choices.branches.map((x) => ({ value: String(x.id), label: x.name })),
                ]}
              />
            </FormField>
            <FormField label="Proposed department">
              <FluentSelect
                ariaLabel="Proposed department"
                className="w-full"
                value={department}
                disabled={busy}
                placeholder="Select a department"
                onChange={(value) => setDepartment(value)}
                options={[
                  { value: "", label: "Select a department" },
                  ...availableDepartments.map((x) => ({ value: String(x.id), label: x.name })),
                ]}
              />
            </FormField>
          </>
        )}
        <FormField label="Proposed effective date (optional)">
          <DatePickerPresets value={date} onChange={(value) => setDate(value)} />
        </FormField>
        <FormField
          label="Rationale"
          htmlFor="recommendation-rationale"
          required
          className="sm:col-span-2"
        >
          <Textarea
            id="recommendation-rationale"
            formatting={false}
            rows={3}
            minLength={20}
            maxLength={3000}
            required
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
          />
        </FormField>
      </fieldset>
      {error && <ProfileNotice tone="danger">{error}</ProfileNotice>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        <Button type="submit" disabled={busy}>
          {previous ? "Submit revision" : "Submit recommendation"}
        </Button>
        {previous && (
          <Button
            variant="outline"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel revision
          </Button>
        )}
      </div>
    </form>
  )
}

function ReviewForm({
  row,
  onSaved,
}: {
  row: Recommendation
  onSaved: () => void
}) {
  const [comment, setComment] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  async function decide(decision: ReviewDecision) {
    if (busy) return
    const value = comment.trim()
    if ((value || decision !== "APPROVE") && value.length < 5) {
      setError("Enter at least five characters of feedback for the manager.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await decideRecommendation(
        readStoredSessionTokens().accessToken,
        row.id,
        decision,
        value
      )
      onSaved()
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3 border-t border-border pt-4">
      <FormField
        label="Feedback to the manager"
        htmlFor={`manager-feedback-${row.id}`}
      >
        <Textarea
          id={`manager-feedback-${row.id}`}
          formatting={false}
          rows={2}
          maxLength={2000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </FormField>
      <p className="text-sm text-muted-foreground">
        Feedback is required for Return and Reject.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void decide("APPROVE")} disabled={busy}>
          Approve
        </Button>
        <Button
          onClick={() => void decide("RETURN")}
          variant="outline"
          disabled={busy}
        >
          Return
        </Button>
        <Button
          onClick={() => void decide("REJECT")}
          variant="outline"
          disabled={busy}
        >
          Reject
        </Button>
      </div>
      {error && <ProfileNotice tone="danger">{error}</ProfileNotice>}
    </div>
  )
}

function destinationOf(row: Recommendation) {
  return [row.proposal.proposed_position_title, row.proposal.proposed_department_name, row.proposal.proposed_branch_name]
    .filter(Boolean)
    .join(" · ")
}

function recommendationFields(row: Recommendation) {
  return [
    { label: "Type", value: kinds[row.recommendation_type] },
    { label: "Submitted", value: `${row.submitted_at.slice(0, 10)}${row.submitted_by ? ` by ${row.submitted_by}` : ""}` },
    ...(destinationOf(row) ? [{ label: "Proposed destination", value: destinationOf(row) }] : []),
    ...(row.proposed_effective_date ? [{ label: "Proposed effective date", value: row.proposed_effective_date }] : []),
    ...(row.revises_id ? [{ label: "Revision of", value: `#${row.revises_id}` }] : []),
    { label: "Rationale", value: row.rationale },
    ...(row.feedback ? [{ label: "HR feedback", value: row.feedback }] : []),
  ]
}

type StatusFilter = "" | Recommendation["status"]

type PanelState =
  | { mode: "new" }
  | { mode: "revise"; row: Recommendation }
  | { mode: "view"; row: Recommendation }
  | { mode: "review"; row: Recommendation }
  | null

export function TeamRecommendationsView({
  review = false,
}: {
  review?: boolean
}) {
  const actor = useDashboardActor()
  const route = review
    ? "/dashboard/to-do/recommendations"
    : "/dashboard/me/team/recommendations"
  const allowed =
    actor.ready &&
    actor.scope === "company" &&
    canAccessDashboardRoute(route, actor.permissionLabels, actor.accessMode)
  useForbiddenRouteGuard(allowed)
  const [rows, setRows] = useState<Recommendation[] | null>(null)
  const [choices, setChoices] = useState<Choices | null>(null)
  const [panel, setPanel] = useState<PanelState>(null)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [status, setStatus] = useState<StatusFilter>("")
  useEffect(() => {
    if (!allowed) return
    let active = true
    const token = readStoredSessionTokens().accessToken
    const load = review
      ? getReviewWorkspace(token).then((rows) => ({ rows, choices: null }))
      : getTeamWorkspace(token)
    load
      .then((result) => {
        if (active) {
          setRows(result.rows)
          setChoices(result.choices)
        }
      })
      .catch((e) => {
        if (active) setError(failure(e))
      })
    return () => {
      active = false
    }
  }, [allowed, review, revision])
  function refresh(message = "") {
    setError("")
    setRows(null)
    setChoices(null)
    setNotice(message)
    setPanel(null)
    setRevision((n) => n + 1)
  }
  if (!allowed) return null
  const revised = new Set(rows?.map((row) => row.revises_id))
  const list = rows ?? []
  const count = (value: Recommendation["status"]) => list.filter((row) => row.status === value).length
  const visible = status ? list.filter((row) => row.status === status) : list
  const canSubmit = Boolean(choices?.employees.length)
  const canRevise = (row: Recommendation) =>
    !review && row.status === "RETURNED" && !revised.has(row.id) && Boolean(choices?.employees.some((e) => e.id === row.employee_id))

  const records: ProfileRecordDisplay[] = visible.map((row) => ({
    key: `recommendation-${row.id}`,
    heading: `${row.employee ?? "Employee"} · ${kinds[row.recommendation_type]}`,
    searchText: [row.employee, kinds[row.recommendation_type], row.rationale, destinationOf(row)].join(" "),
    badges: (
      <RecordBadges inline>
        <RecordStatusTag status={row.status} label={states[row.status]} />
        <RecordTag>#{row.id}</RecordTag>
        {revised.has(row.id) ? <RecordTag>Revised</RecordTag> : null}
      </RecordBadges>
    ),
    fields: recommendationFields(row).filter((entry) => entry.label !== "Rationale" && entry.label !== "HR feedback"),
    extra: row.feedback ? <p className="mt-1 line-clamp-2 text-xs text-amber-700 dark:text-amber-300">HR feedback · {row.feedback}</p> : null,
    actions: (
      <span className="inline-flex flex-wrap items-center gap-0.5">
        <RecordActionButton label="View" icon={<EyeIcon className="size-3.5" />} onClick={() => setPanel({ mode: "view", row })} iconOnly />
        {review ? (
          <RecordActionButton label="Review" icon={<CheckmarkCircle16Regular />} onClick={() => setPanel({ mode: "review", row })} />
        ) : canRevise(row) ? (
          <RecordActionButton label="Revise" icon={<PencilIcon className="size-3.5" />} onClick={() => setPanel({ mode: "revise", row })} />
        ) : null}
      </span>
    ),
  }))

  const panelRow = panel && panel.mode !== "new" ? panel.row : null
  const panelTitle =
    panel?.mode === "new"
      ? "New recommendation"
      : panel?.mode === "revise"
        ? `Revise recommendation #${panel.row.id}`
        : panel?.mode === "review"
          ? `Review recommendation #${panel.row.id}`
          : panelRow
            ? `Recommendation #${panelRow.id}`
            : ""

  return (
    <SelfServicePage
      icon={Ribbon20Regular}
      title={review ? "Review recommendations" : "My team recommendations"}
      description="Recommend team members for promotion, transfer or disciplinary action. HR records a decision here; changes to employment records go through the relevant HR workflow."
      actions={
        <>
          <FluentButton appearance="secondary" icon={<ArrowClockwise20Regular />} onClick={() => refresh()}>
            Refresh
          </FluentButton>
          {!review && canSubmit ? (
            <FluentButton appearance="primary" icon={<Add20Regular />} onClick={() => setPanel({ mode: "new" })}>
              New recommendation
            </FluentButton>
          ) : null}
        </>
      }
      facts={
        rows
          ? [
              { icon: <Send16Regular />, label: review ? "Awaiting review" : "Awaiting HR", value: String(count("SUBMITTED")), hint: `${list.length} in total` },
              { icon: <ArrowUndo16Regular />, label: "Returned", value: String(count("RETURNED")), hint: review ? "Sent back to managers" : "Revise and resubmit" },
              { icon: <CheckmarkCircle16Regular />, label: "Approved", value: String(count("APPROVED")), hint: null },
              { icon: <DismissCircle16Regular />, label: "Rejected", value: String(count("REJECTED")), hint: null },
            ]
          : undefined
      }
    >
      <SelfServiceStack>
        {notice ? <ProfileNotice tone="info">{notice}</ProfileNotice> : null}
        {error ? <ProfileErrorState message={error} onRetry={() => refresh()} /> : null}
        {!review && choices && !choices.employees.length ? (
          <ProfileNotice tone="warning">No active reporting employees are available for a recommendation.</ProfileNotice>
        ) : null}
        {!error && !rows ? <ProfileLoadingState label="Loading recommendations…" /> : null}
        {rows ? (
          <ProfileReadOnlyCollection
            title={review ? "Awaiting HR review" : "My submissions"}
            description={`${list.length} recommendation${list.length === 1 ? "" : "s"}`}
            emptyMessage={
              list.length
                ? "No recommendations match this filter."
                : review
                  ? "No recommendations await your review."
                  : "You have no recommendations for your current team."
            }
            records={records}
            toolbar={
              list.length ? (
                <RecordFilterChips<StatusFilter>
                  ariaLabel="Filter by status"
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: "", label: "All", count: list.length },
                    ...(Object.keys(states) as Array<Recommendation["status"]>).map((value) => ({
                      value,
                      label: states[value],
                      count: count(value),
                    })),
                  ]}
                />
              ) : null
            }
          />
        ) : null}
      </SelfServiceStack>

      <ProfileSidePanel
        open={panel !== null}
        onOpenChange={(open) => (!open ? setPanel(null) : undefined)}
        title={panelTitle}
        description={
          panel?.mode === "new" || panel?.mode === "revise"
            ? "HR reviews every recommendation before anything changes."
            : panelRow
              ? `${panelRow.employee ?? "Employee"} · ${states[panelRow.status]}`
              : undefined
        }
      >
        {panel && (panel.mode === "new" || panel.mode === "revise") && choices ? (
          <SubmissionForm
            key={panel.mode === "revise" ? panel.row.id : "new"}
            choices={choices}
            previous={panel.mode === "revise" ? panel.row : null}
            onCancel={() => setPanel(null)}
            onSaved={() => refresh("Recommendation submitted to HR.")}
          />
        ) : null}
        {panelRow && (panel?.mode === "view" || panel?.mode === "review") ? (
          <div className="flex flex-col gap-4">
            <RecordBadges inline>
              <RecordStatusTag status={panelRow.status} label={states[panelRow.status]} />
            </RecordBadges>
            <RecordFieldGrid fields={recommendationFields(panelRow)} columns={1} />
            {panel?.mode === "review" ? (
              <ReviewForm row={panelRow} onSaved={() => refresh("Decision recorded.")} />
            ) : canRevise(panelRow) ? (
              <div className="flex justify-end border-t border-border pt-3">
                <Button variant="outline" onClick={() => setPanel({ mode: "revise", row: panelRow })}>
                  Revise recommendation
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </ProfileSidePanel>
    </SelfServicePage>
  )
}
