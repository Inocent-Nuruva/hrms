"use client"

import * as React from "react"
import { ArrowDownload16Regular, CheckmarkCircle16Regular, Money20Regular } from "@fluentui/react-icons"

import {
  ProfileErrorState,
  ProfileInfoCard,
  ProfileLoadingState,
  RecordStatusTag,
  StepTimeline,
} from "@/components/dashboard/employee-profile/profile-kit"
import { DetailGrid } from "@/components/dashboard/payroll-setup/payroll-setup-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"

import { PayrollAdjustmentScheduleEditor } from "../payroll-adjustment-schedule-editor"
import {
  ARREARS_PATH,
  DECISION_LABELS,
  arrearsDecisions,
  arrearsStatusLabel,
  arrearsStatusTone,
  formatArrearsAmount,
  sourceLabel,
  type Arrears,
  type AuditEvent,
  type Decision,
} from "./arrears-kit"

function eventTitle(action: string) {
  const text = (action.split(".").at(-1) ?? action).replaceAll("_", " ").toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** One line of a small money list (settlement history, schedule). */
function MoneyLine({ label, value, tag }: { label: React.ReactNode; value: string; tag?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm first:pt-0 last:pb-0">
      <span className="min-w-0 text-foreground">{label}</span>
      <span className="flex items-center gap-2">
        <span className="tabular-nums">{value}</span>
        {tag}
      </span>
    </li>
  )
}

export function ArrearsDetailsDrawer({
  row, own, can, membershipId, busy, error, events, onClose, onDecide, onDownloadEvidence, onVerifyEvidence, onScheduleSaved,
}: {
  row: Arrears
  own: boolean
  can: (permission: string) => boolean
  membershipId: number | null
  busy: boolean
  error: string
  events: { data: AuditEvent[] | null; loading: boolean; error: string | null }
  onClose: () => void
  onDecide: (action: Decision, row: Arrears) => void
  onDownloadEvidence: (row: Arrears) => void
  onVerifyEvidence: (row: Arrears) => void
  onScheduleSaved: () => void
}) {
  const money = (value: string) => formatArrearsAmount(row.currency, value)
  const decisions = own ? [] : arrearsDecisions(row, can, membershipId)
  const canEditSchedule = can("payroll:arrears-approve") && membershipId !== row.prepared_by &&
    row.status === "APPROVED" && row.posted !== row.amount
  const canVerify = !!row.evidence && can("payroll:arrears-approve") && row.status === "SUBMITTED" &&
    !row.evidence.is_verified && membershipId !== row.prepared_by && membershipId !== row.evidence.uploaded_by

  return (
    <AppDrawer
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      busy={busy}
      icon={<Money20Regular />}
      title={row.component_name}
      description={own ? row.source_reference : `${row.employee_name} · ${row.source_reference}`}
      headerAside={<RecordStatusTag status={row.status} label={arrearsStatusLabel(row)} tone={arrearsStatusTone(row)} />}
      footer={decisions.length ? (
        <>
          {decisions.map((action) => (
            <Button key={action} variant={action === "APPROVE" || action === "SUBMIT" ? "default" : "outline"}
              disabled={busy} onClick={() => onDecide(action, row)}>
              {DECISION_LABELS[action]}
            </Button>
          ))}
        </>
      ) : undefined}
    >
      <div className="flex flex-col gap-4">
        {error ? <ProfileErrorState message={error} /> : null}

        <ProfileInfoCard title="Amounts">
          <DetailGrid items={[
            { label: "Original period", value: row.original_period },
            { label: "Starting payroll period", value: row.scheduled_period },
            { label: "Source", value: sourceLabel(row.source_module) },
            { label: "Status", value: arrearsStatusLabel(row) },
            { label: "Original entitlement", value: money(row.original) },
            { label: "Corrected entitlement", value: money(row.corrected) },
            { label: "Previously paid", value: row.previously_paid === null ? "Unconfirmed" : money(row.previously_paid) },
            { label: "Previous adjustments", value: money(row.previously_adjusted) },
            { label: "Arrears", value: money(row.amount) },
            { label: "Allocated", value: money(row.posted) },
            { label: "Settled", value: money(row.settled) },
            { label: "Outstanding", value: <span className="font-semibold">{money(row.outstanding)}</span> },
          ]} />
          {row.reason ? <p className="mt-4 border-t border-border pt-3 text-sm text-foreground">{row.reason}</p> : null}
        </ProfileInfoCard>

        {!own && row.evidence ? (
          <ProfileInfoCard title="Supporting evidence">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{row.evidence.title}</p>
                <div className="mt-1">
                  <RecordStatusTag status={row.evidence.is_verified ? "VERIFIED" : "PENDING"}
                    label={row.evidence.is_verified ? "Verified" : "Not verified"} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => onDownloadEvidence(row)}>
                  <ArrowDownload16Regular aria-hidden="true" />Download
                </Button>
                {canVerify ? (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => onVerifyEvidence(row)}>
                    <CheckmarkCircle16Regular aria-hidden="true" />Verify
                  </Button>
                ) : null}
              </div>
            </div>
          </ProfileInfoCard>
        ) : null}

        <ProfileInfoCard title="Settlement history">
          {row.history.length ? (
            <ul className="divide-y divide-border">
              {row.history.map((item) => (
                <MoneyLine key={`${item.period_id}:${item.run_id ?? ""}:${item.settlement_id ?? ""}`}
                  label={item.settlement_reference ?? item.period}
                  value={money(item.amount)}
                  tag={<RecordStatusTag status={item.paid ? "COMPLETED" : "POSTED"} label={item.paid ? "Settled" : "Posted"}
                    tone={item.paid ? "success" : "primary"} />} />
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No payroll allocations yet.</p>}
        </ProfileInfoCard>

        {row.schedule?.length || canEditSchedule ? (
          <ProfileInfoCard title="Settlement schedule">
            {row.schedule?.length ? (
              <ul className="divide-y divide-border">
                {row.schedule.map((item) => <MoneyLine key={item.period_id} label={item.period} value={money(item.amount)} />)}
              </ul>
            ) : null}
            {canEditSchedule ? (
              <div className={row.schedule?.length ? "mt-3 border-t border-border pt-3" : undefined}>
                <PayrollAdjustmentScheduleEditor key={row.id} record={row} casesPath={ARREARS_PATH} currency={row.currency}
                  onSaved={onScheduleSaved} />
              </div>
            ) : null}
          </ProfileInfoCard>
        ) : null}

        {!own ? (
          <ProfileInfoCard title="Approval history">
            {events.error ? <ProfileErrorState message={events.error} /> : null}
            {events.loading && !events.data ? <ProfileLoadingState label="Loading approval history…" rows={2} /> : null}
            {events.data && !events.data.length ? <p className="text-sm text-muted-foreground">No decisions recorded yet.</p> : null}
            {events.data?.length ? (
              <StepTimeline ariaLabel="Approval history" steps={events.data.map((event) => ({
                key: String(event.id),
                title: eventTitle(event.action),
                description: event.summary?.reason,
                meta: new Date(event.createdAt).toLocaleDateString("en-TZ"),
                state: /reject|cancel/i.test(event.action) ? "stopped" : "done",
              }))} />
            ) : null}
          </ProfileInfoCard>
        ) : null}
      </div>
    </AppDrawer>
  )
}
