"use client"

import {
  CheckmarkCircle20Filled,
  ChevronRight20Regular,
  ErrorCircle20Regular,
  Warning20Regular,
} from "@fluentui/react-icons"

import { ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { Button } from "@/components/ui/button"
import { IconBadge } from "@/components/ui/icon-badge"
import type { PayrollSetupStatus, SetupStepKey, SetupStepStatus } from "@/lib/payroll-setup-api"

import { formatDate, humanize, type StepProps } from "./payroll-setup-kit"

const STEP_ORDER: SetupStepKey[] = [
  "general",
  "calendars",
  "statutory",
  "components",
  "grades",
  "structures",
  "policies",
  "accounting",
]

function summaryText(summary: Record<string, unknown>) {
  return Object.entries(summary)
    .filter(([, value]) => value !== null && value !== undefined && value !== "" && typeof value !== "object")
    .map(([key, value]) => {
      const shown =
        typeof value === "boolean"
          ? value ? "Yes" : "No"
          : typeof value === "string" && /^[A-Z][A-Z0-9_]*$/.test(value)
            ? humanize(value)
            : String(value)
      return `${humanize(key)}: ${shown}`
    })
    .join(" · ")
}

function StepCard({ index, step, onOpen }: { index: number; step: SetupStepStatus; onOpen: () => void }) {
  const tone = step.issues.length ? "danger" : step.warnings.length ? "warning" : "success"
  const summary = summaryText(step.summary ?? {})
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-start">
      <IconBadge size="md" tone={tone}>
        {step.issues.length ? <ErrorCircle20Regular /> : step.warnings.length ? <Warning20Regular /> : <CheckmarkCircle20Filled />}
      </IconBadge>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-foreground">
          {index}. {step.title}
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {step.issues.length ? `${step.issues.length} to fix` : step.warnings.length ? "Complete with warnings" : "Complete"}
          </span>
        </h3>
        {summary ? <p className="mt-1 text-xs text-muted-foreground">{summary}</p> : null}
        {step.issues.length ? (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-rose-700 dark:text-rose-300">
            {step.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}
        {step.warnings.length ? (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-amber-700 dark:text-amber-300">
            {step.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <Button variant="outline" size="sm" onClick={onOpen} className="shrink-0 self-start">
        Open
        <ChevronRight20Regular aria-hidden="true" />
      </Button>
    </li>
  )
}

/** Checklist of the eight steps with what still blocks employee enrollment. */
export function OverviewStep({
  status,
  openStep,
}: StepProps & { status: PayrollSetupStatus | null; openStep: (id: SetupStepKey) => void }) {
  if (!status) return <ProfileLoadingState label="Loading setup checklist…" rows={4} />

  const steps = STEP_ORDER.map((key) => status.steps.find((step) => step.key === key)).filter(
    (step): step is SetupStepStatus => Boolean(step),
  )

  return (
    <div className="flex flex-col gap-4">
      {status.complete ? (
        <ProfileNotice tone="info">
          Company payroll configuration is complete for {formatDate(status.target_date)}.
        </ProfileNotice>
      ) : (
        <ProfileNotice>
          Finish every step before enrolling employees. Seeded statutory rates and salary structures are working
          examples: verify the rates with the relevant authority and approve them before production use.
        </ProfileNotice>
      )}
      <ol className="flex flex-col gap-3" aria-label="Payroll setup checklist">
        {steps.map((step, index) => (
          <StepCard key={step.key} index={index + 1} step={step} onOpen={() => openStep(step.key)} />
        ))}
      </ol>
    </div>
  )
}
