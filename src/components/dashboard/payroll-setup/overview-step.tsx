"use client"

import * as React from "react"
import { Tab, TabList } from "@fluentui/react-components"
import {
  ChevronRight16Regular,
  Grid20Regular,
  TableSimple20Regular,
  TextBulletListLtr20Regular,
} from "@fluentui/react-icons"

import { ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import {
  ProfileRecordLayout,
  ProfileSectionHeader,
  RecordActionButton,
  RecordFieldGrid,
  RecordTag,
  type ProfileRecordDisplay,
  type ProfileRecordView,
  type RecordFieldEntry,
} from "@/components/dashboard/employee-profile/profile-record-views"
import { readStorage, subscribeStorage, writeStorageBatch } from "@/lib/local-storage-store"
import type { PayrollSetupStatus, SetupStepKey, SetupStepStatus } from "@/lib/payroll-setup-api"

import { SetupTable, formatDate, humanize, type SetupColumn, type StepProps } from "./payroll-setup-kit"

const CHECKLIST_TITLE = "Payroll setup checklist"
const VIEW_STORAGE_KEY = "hrms.payrollSetup.overviewView"
type OverviewView = ProfileRecordView | "table"

function isOverviewView(value: unknown): value is OverviewView {
  return value === "cards" || value === "list" || value === "table"
}

function readOverviewView(): OverviewView {
  const saved = readStorage(VIEW_STORAGE_KEY)
  return isOverviewView(saved) ? saved : "cards"
}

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

function summaryFields(summary: SetupStepStatus["summary"]): RecordFieldEntry[] {
  const fields: RecordFieldEntry[] = []
  for (const [key, value] of Object.entries(summary)) {
    if (typeof value === "boolean") {
      fields.push({ label: humanize(key), value: value ? "Yes" : "No" })
    } else if (typeof value === "number" || (typeof value === "string" && value !== "")) {
      const text = String(value)
      fields.push({ label: humanize(key), value: /^[A-Z][A-Z0-9_]*$/.test(text) ? humanize(text) : text })
    }
  }
  return fields
}

function StepMessages({ issues, warnings }: Pick<SetupStepStatus, "issues" | "warnings">) {
  return (
    <div className="mt-2 space-y-2 break-words text-xs">
      {issues.length ? (
        <ul aria-label="Issues" className="list-disc space-y-0.5 pl-4 text-rose-700 dark:text-rose-300">
          {issues.map((issue) => <li key={issue}>{issue}</li>)}
        </ul>
      ) : null}
      {warnings.length ? (
        <ul aria-label="Warnings" className="list-disc space-y-0.5 pl-4 text-amber-800 dark:text-amber-300">
          {warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}
    </div>
  )
}

const TABLE_COLUMNS: SetupColumn<ProfileRecordDisplay>[] = [
  {
    key: "step", header: "Step", className: "w-[24%] !whitespace-normal !align-top !py-2.5",
    cell: (record) => <span className="font-semibold">{record.heading}</span>,
  },
  { key: "status", header: "Status", className: "w-44 !whitespace-normal !align-top !py-2.5", cell: (record) => record.badges },
  {
    key: "details", header: "Details", className: "!whitespace-normal !align-top !py-2.5",
    cell: (record) => (
      <>
        {record.fields.length ? <RecordFieldGrid fields={record.fields} /> : null}
        {record.extra}
      </>
    ),
  },
  { key: "action", header: "Action", className: "w-20 !text-right !align-top !py-2.5", cell: (record) => record.actions },
]

/** Checklist of the eight steps with what still blocks employee enrollment. */
export function OverviewStep({
  status,
  openStep,
}: StepProps & { status: PayrollSetupStatus | null; openStep: (id: SetupStepKey) => void }) {
  const savedView = React.useSyncExternalStore(subscribeStorage, readOverviewView, () => "cards" as const)
  const [temporaryView, setTemporaryView] = React.useState<OverviewView>()
  const view = temporaryView ?? savedView

  if (!status) return <ProfileLoadingState label="Loading setup checklist…" rows={4} />

  const steps = STEP_ORDER.map((key) => status.steps.find((step) => step.key === key)).filter(
    (step): step is SetupStepStatus => Boolean(step),
  )
  const records: ProfileRecordDisplay[] = steps.map((step, index) => ({
    key: step.key,
    heading: `${index + 1}. ${step.title}`,
    badges: step.issues.length ? (
      <RecordTag tone="danger">{step.issues.length} to fix</RecordTag>
    ) : step.warnings.length ? (
      <RecordTag tone="warning">Complete with warnings</RecordTag>
    ) : (
      <RecordTag tone="success">Complete</RecordTag>
    ),
    fields: summaryFields(step.summary),
    extra: step.issues.length || step.warnings.length ? <StepMessages issues={step.issues} warnings={step.warnings} /> : undefined,
    actions: (
      <RecordActionButton
        label="Open"
        ariaLabel={`Open ${step.title}`}
        icon={<ChevronRight16Regular aria-hidden="true" />}
        onClick={() => openStep(step.key)}
      />
    ),
  }))

  const changeView = (next: OverviewView) => {
    try {
      writeStorageBatch({ [VIEW_STORAGE_KEY]: next })
      setTemporaryView(undefined)
    } catch {
      setTemporaryView(next)
    }
  }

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
      <section className="min-w-0">
        <ProfileSectionHeader
          title={CHECKLIST_TITLE}
          actions={
            <TabList size="small" aria-label={`${CHECKLIST_TITLE} view`} selectedValue={view} onTabSelect={(_event, data) => {
              if (isOverviewView(data.value)) changeView(data.value)
            }}>
              <Tab value="cards" aria-label="Grid view" title="Grid view" icon={<Grid20Regular aria-hidden="true" />} />
              <Tab value="list" aria-label="List view" title="List view" icon={<TextBulletListLtr20Regular aria-hidden="true" />} />
              <Tab value="table" aria-label="Table view" title="Table view" icon={<TableSimple20Regular aria-hidden="true" />} />
            </TabList>
          }
        />
        {view === "table" ? (
          <SetupTable
            rows={records}
            columns={TABLE_COLUMNS}
            rowKey={(record) => record.key}
            ariaLabel={CHECKLIST_TITLE}
            tableClassName="!min-w-[36rem]"
          />
        ) : (
          <ProfileRecordLayout title={CHECKLIST_TITLE} view={view} records={records} showAllFields />
        )}
      </section>
    </div>
  )
}
