"use client"

import * as React from "react"
import { Tab, TabList } from "@fluentui/react-components"
import {
  BuildingBank20Regular,
  CalendarLtr20Regular,
  Calculator20Regular,
  ChevronRight16Regular,
  Gavel20Regular,
  Grid20Regular,
  History20Regular,
  Layer20Regular,
  MoneySettings20Regular,
  Ribbon20Regular,
  Savings20Regular,
  Settings20Regular,
  TableSimple20Regular,
  TextBulletListLtr20Regular,
} from "@fluentui/react-icons"

import { ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import {
  ProfileGroupCard,
  ProfileOverviewGrid,
  ProfileRecordLayout,
  ProfileSectionHeader,
  RecordActionButton,
  RecordFieldGrid,
  RecordTag,
  type ProfileGroupCardSection,
  type ProfileRecordDisplay,
  type ProfileRecordView,
  type RecordFieldEntry,
} from "@/components/dashboard/employee-profile/profile-record-views"
import { adminRequest } from "@/lib/admin-api"
import { readStorage, subscribeStorage, writeStorageBatch } from "@/lib/local-storage-store"
import type { PayrollSetupStatus, SetupStepKey, SetupStepStatus } from "@/lib/payroll-setup-api"

import { SetupTable, formatDate, humanize, useSetupData, type SetupColumn, type StepProps } from "./payroll-setup-kit"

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

export const SETUP_STEP_DETAILS = {
  general: { icon: Settings20Regular, description: "Company and payment settings", metric: "currency", label: "Currency" },
  calendars: { icon: CalendarLtr20Regular, description: "Payroll calendars and periods", metric: "target_period", label: "Period" },
  statutory: { icon: Gavel20Regular, description: "Statutory schemes and rates", metric: "approved_effective", label: "Effective rates" },
  components: { icon: Layer20Regular, description: "Earnings, deductions and contributions", metric: "active", label: "Active" },
  grades: { icon: Ribbon20Regular, description: "Salary grades and pay ranges", metric: "active", label: "Active" },
  structures: { icon: TableSimple20Regular, description: "Salary structures and components", metric: "active", label: "Effective" },
  policies: { icon: MoneySettings20Regular, description: "Payroll calculation rules", metric: "configured", label: "Configured" },
  accounting: { icon: BuildingBank20Regular, description: "Ledger mappings and approval workflow", metric: "mapped_components", label: "Mapped components" },
} satisfies Record<SetupStepKey, { icon: typeof Settings20Regular; description: string; metric: string; label: string }>

const STEP_ORDER = Object.keys(SETUP_STEP_DETAILS) as SetupStepKey[]

/** Setup tabs outside the eight-step checklist: shortcuts, not completion checks. */
type ExtraSetupKey = "paye" | "pension" | "arrears"
type OverviewTarget = SetupStepKey | ExtraSetupKey

type ArrearsPolicy = { effective_from: string; automatic_salary: boolean; automatic_recovery: boolean }

type ExtraCard = {
  key: ExtraSetupKey
  title: string
  description: string
  icon: typeof Settings20Regular
  sections: ProfileGroupCardSection[]
  footer: string
}

/** The arrears policy version in force on the checked payroll date. */
function policyInForce(policies: ArrearsPolicy[] | null, date: string) {
  return (policies ?? [])
    .filter((policy) => policy.effective_from <= date)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0]
}

function extraCards(canConfigure: boolean, policies: ArrearsPolicy[] | null, date: string): ExtraCard[] {
  const cards: ExtraCard[] = [
    {
      key: "paye", title: "PAYE", icon: Calculator20Regular, sections: [],
      description: "Income tax bands, reliefs and rates", footer: "Part of statutory configuration",
    },
    {
      key: "pension", title: "Pension", icon: Savings20Regular, sections: [],
      description: "Pension fund schemes and contribution rates", footer: "Part of statutory configuration",
    },
  ]
  if (!canConfigure) return cards
  const policy = policyInForce(policies, date)
  cards.push({
    key: "arrears", title: "Arrears policy", icon: History20Regular,
    description: "Salary arrears generation and overpayment detection",
    sections: policy ? [
      { key: "generation", label: "Generation", value: policy.automatic_salary ? "On" : "Off" },
      { key: "detection", label: "Overpayment detection", value: policy.automatic_recovery ? "On" : "Off" },
    ] : [],
    footer: policies === null ? "Loading policy…" : policy ? `In force from ${formatDate(policy.effective_from)}` : "No policy in force",
  })
  return cards
}

function cardSections(step: SetupStepStatus): ProfileGroupCardSection[] {
  const { metric, label } = SETUP_STEP_DETAILS[step.key]
  const sections: ProfileGroupCardSection[] = [
    { key: "issues", label: "Issues", count: step.issues.length },
    { key: "warnings", label: "Warnings", count: step.warnings.length },
  ].filter((section) => section.count > 0)
  const selected = step.summary[metric]
  if (typeof selected === "number") sections.push({ key: metric, label, count: selected })
  if (typeof selected === "string" && selected) sections.push({ key: metric, label, value: selected })
  return sections.slice(0, 2)
}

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
  permissions,
}: StepProps & { status: PayrollSetupStatus | null; openStep: (id: OverviewTarget) => void }) {
  const savedView = React.useSyncExternalStore(subscribeStorage, readOverviewView, () => "cards" as const)
  const [temporaryView, setTemporaryView] = React.useState<OverviewView>()
  const view = temporaryView ?? savedView
  // The Arrears policy tab is only shown to payroll:config holders, so its card is too.
  const policies = useSetupData(
    (token) => adminRequest<ArrearsPolicy[]>("/api/payroll/setup/arrears-policies", { token }),
    permissions.canWrite,
  )

  if (!status) return <ProfileLoadingState label="Loading setup checklist…" rows={4} />

  const steps = STEP_ORDER.map((key) => status.steps.find((step) => step.key === key)).filter(
    (step): step is SetupStepStatus => Boolean(step),
  )
  const extras = extraCards(permissions.canWrite, policies.error ? [] : policies.data, status.target_date)
  const extraRecords: ProfileRecordDisplay[] = view === "cards" ? [] : extras.map((card) => ({
    key: card.key,
    heading: card.title,
    badges: <RecordTag>{card.footer}</RecordTag>,
    fields: [
      { label: "Covers", value: card.description },
      ...card.sections.map((section) => ({ label: section.label, value: section.value ?? String(section.count ?? "") })),
    ],
    actions: (
      <RecordActionButton
        label="Open"
        ariaLabel={`Open ${card.title}`}
        icon={<ChevronRight16Regular aria-hidden="true" />}
        onClick={() => openStep(card.key)}
      />
    ),
  }))
  const records: ProfileRecordDisplay[] = view === "cards" ? [] : steps.map((step, index) => ({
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
      {steps.filter((step) => step.issues.length || step.warnings.length).length ? (
        <section aria-label="Payroll setup requirements" className="space-y-3 rounded-lg border p-4">
          <h2 className="text-sm font-semibold">What needs attention</h2>
          {steps.filter((step) => step.issues.length || step.warnings.length).map((step) => (
            <div key={step.key} className="border-t pt-3 first:border-t-0">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">{step.title}</h3>
                <RecordActionButton label="Open" ariaLabel={`Open ${step.title}`} icon={<ChevronRight16Regular aria-hidden="true" />} onClick={() => openStep(step.key)} />
              </div>
              <StepMessages issues={step.issues} warnings={step.warnings} />
            </div>
          ))}
        </section>
      ) : null}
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
        {view === "cards" ? (
          <ProfileOverviewGrid label={CHECKLIST_TITLE} equalRows>
            {steps.map((step, index) => (
              <ProfileGroupCard
                key={step.key}
                label={`${index + 1}. ${step.title}`}
                description={SETUP_STEP_DETAILS[step.key].description}
                icon={SETUP_STEP_DETAILS[step.key].icon}
                status={step.issues.length ? "blocked" : step.warnings.length ? "complete-with-warnings" : "complete"}
                sections={cardSections(step)}
                onOpen={() => openStep(step.key)}
              />
            ))}
            {extras.map((card) => (
              <ProfileGroupCard
                key={card.key}
                label={card.title}
                description={card.description}
                icon={card.icon}
                status="summary"
                footerText={card.footer}
                sections={card.sections}
                onOpen={() => openStep(card.key)}
              />
            ))}
          </ProfileOverviewGrid>
        ) : view === "table" ? (
          <SetupTable
            rows={[...records, ...extraRecords]}
            columns={TABLE_COLUMNS}
            rowKey={(record) => record.key}
            ariaLabel={CHECKLIST_TITLE}
            tableClassName="!min-w-[36rem]"
          />
        ) : (
          <ProfileRecordLayout title={CHECKLIST_TITLE} view={view} records={[...records, ...extraRecords]} showAllFields />
        )}
      </section>
    </div>
  )
}
