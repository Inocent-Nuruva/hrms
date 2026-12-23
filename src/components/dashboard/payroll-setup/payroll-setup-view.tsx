"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  ArrowClockwise20Regular,
  ClipboardTaskListLtr20Regular,
  Settings20Regular,
} from "@fluentui/react-icons"

import { PageShell, PageShellBody, PageShellHeader, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { ProfileErrorState, ProfileInfoCard, ProfileLoadingState } from "@/components/dashboard/employee-profile/profile-kit"
import { Button } from "@/components/ui/button"
import { DateInput } from "@/components/ui/date-input"
import { FormField } from "@/components/ui/form-field"
import { PAYE_SETUP_PATH, PAYROLL_SETUP_PATH, PENSION_SETUP_PATH } from "@/lib/dashboard-nav"
import { payrollSetupApi, type PayrollSetupStatus, type SetupStepKey } from "@/lib/payroll-setup-api"

import { AccountingStep } from "./accounting-step"
import { ArrearsPolicyStep } from "./arrears-policy-step"
import { CalendarsStep } from "./calendars-step"
import { ComponentsStep } from "./components-step"
import { GeneralStep } from "./general-step"
import { GradesStep } from "./grades-step"
import { OverviewStep, SETUP_STEP_DETAILS } from "./overview-step"
import { PoliciesStep } from "./policies-step"
import { SetupEmptyState, usePayrollSetupPermissions, useSetupData, type StepProps } from "./payroll-setup-kit"
import { StatutoryStep } from "./statutory-step"
import { StructuresStep } from "./structures-step"
import { PayslipIssuanceWorkspace } from "./payslip-issuance-workspace"

export type SetupTabId = "overview" | "arrears" | "paye" | "pension" | SetupStepKey

type StepDefinition = {
  id: SetupTabId
  label: string
  render: (props: StepProps & { status: PayrollSetupStatus | null; openStep: (id: SetupTabId) => void }) => React.ReactNode
}

/** Configuration steps and shortcuts into their settings. */
export const SETUP_STEPS: StepDefinition[] = [
  { id: "overview", label: "Overview", render: (props) => <OverviewStep {...props} /> },
  { id: "general", label: "1. General", render: (props) => <GeneralStep {...props} /> },
  { id: "calendars", label: "2. Calendars", render: (props) => <CalendarsStep {...props} /> },
  { id: "statutory", label: "3. Statutory", render: (props) => <StatutoryStep {...props} /> },
  { id: "paye", label: "PAYE", render: (props) => <StatutoryStep {...props} schemeType="INCOME_TAX" /> },
  { id: "pension", label: "Pension", render: (props) => <StatutoryStep {...props} schemeType="PENSION" /> },
  { id: "components", label: "4. Components", render: (props) => <ComponentsStep {...props} /> },
  { id: "grades", label: "5. Grades", render: (props) => <GradesStep {...props} /> },
  { id: "structures", label: "6. Structures", render: (props) => <StructuresStep {...props} /> },
  { id: "policies", label: "7. Policies", render: (props) => <PoliciesStep {...props} /> },
  { id: "accounting", label: "8. Accounting & approvals", render: (props) => <AccountingStep {...props} /> },
  { id: "arrears", label: "Arrears & recovery", render: () => <ArrearsPolicyStep /> },
]

const STEP_IDS = new Set<SetupTabId>(SETUP_STEPS.map((step) => step.id))

function isTabId(value: string | null): value is SetupTabId {
  return value !== null && STEP_IDS.has(value as SetupTabId)
}

/**
 * Payroll → Setup: the one-time company payroll configuration (phase 1 of
 * the payroll rebuild). Each step is a tab; `?step=` keeps the open step in
 * the URL so links from other pages land on the right one.
 */
export function PayrollSetupView() {
  const permissions = usePayrollSetupPermissions()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const requested = searchParams?.get("step") ?? null
  const active: SetupTabId = pathname === PAYE_SETUP_PATH
    ? "paye"
    : pathname === PENSION_SETUP_PATH
      ? "pension"
      : isTabId(requested) && (requested !== "arrears" || permissions.canWrite) ? requested : "overview"

  const [targetDate, setTargetDate] = React.useState("")
  const [payslipsOpen, setPayslipsOpen] = React.useState(false)
  const statusQuery = useSetupData(
    (token) => payrollSetupApi.status(token, targetDate),
    permissions.ready && permissions.canRead,
    targetDate,
  )

  const openStep = React.useCallback(
    (id: SetupTabId) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "")
      if (id === "overview" || id === "paye" || id === "pension") params.delete("step")
      else params.set("step", id)
      const query = params.toString()
      const destination = id === "paye" ? PAYE_SETUP_PATH : id === "pension" ? PENSION_SETUP_PATH : PAYROLL_SETUP_PATH
      router.replace(`${destination}${query ? `?${query}` : ""}`, { scroll: false })
    },
    [router, searchParams],
  )

  const status = targetDate && statusQuery.data?.target_date !== targetDate ? null : statusQuery.data
  const incomplete = new Map(status?.steps.map((step) => [step.key, !step.complete]) ?? [])
  const tabs: PageShellTab<SetupTabId>[] = SETUP_STEPS.filter((step) => step.id !== "arrears" || permissions.canWrite).map((step) => ({
    id: step.id,
    label: step.label,
    icon: step.id === "overview" || step.id === "arrears"
      ? ClipboardTaskListLtr20Regular
      : SETUP_STEP_DETAILS[step.id === "paye" || step.id === "pension" ? "statutory" : step.id].icon,
    count: step.id !== "overview" && incomplete.get(step.id as SetupStepKey)
      ? (status?.steps.find((item) => item.key === step.id)?.issues.length ?? 0)
      : undefined,
  }))

  if (!permissions.ready) {
    return (
      <PageShell>
        <PageShellBody>
          <ProfileLoadingState label="Loading payroll setup…" />
        </PageShellBody>
      </PageShell>
    )
  }

  if (!permissions.canRead) {
    return (
      <PageShell>
        <PageShellBody>
          <SetupEmptyState
            icon={<Settings20Regular />}
            title="You do not have access to payroll setup"
            description="Ask an administrator for the payroll configuration permission."
          />
        </PageShellBody>
      </PageShell>
    )
  }

  const total = Object.keys(SETUP_STEP_DETAILS).length
  const completed = status?.completed_steps ?? 0
  const step = SETUP_STEPS.find((item) => item.id === active) ?? SETUP_STEPS[0]

  return (
    <PageShell>
      <PageShellHeader
        withTabs
        icon={Settings20Regular}
        title="Payroll setup"
        description="Company payroll configuration, done once before employees are enrolled: settings, calendar, statutory schemes, salary components, grades, structures, policies, accounting and approvals."
        stats={[
          {
            label: "Steps complete",
            value: status ? `${completed}/${total}` : "—",
            tone: status?.complete ? "success" : completed ? "warning" : "default",
          },
        ]}
        actions={<>
          {permissions.canWrite && <Button variant="outline" size="sm" onClick={() => setPayslipsOpen(true)}>Payslip issuance</Button>}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void statusQuery.reload()}
            disabled={statusQuery.loading}
            aria-label="Refresh setup status"
          >
            <ArrowClockwise20Regular aria-hidden="true" />
            Refresh
          </Button>
        </>}
      />
      {payslipsOpen && <PayslipIssuanceWorkspace onClose={() => setPayslipsOpen(false)} />}
      <PageShellTabs
        tabs={tabs}
        active={active}
        onChange={openStep}
        ariaLabel="Payroll setup steps"
        idPrefix="payroll-setup"
      />
      <PageShellBody idPrefix="payroll-setup" tabId={active} className={active === "overview" ? "space-y-4" : undefined}>
        {active === "overview" ? (
          <ProfileInfoCard title="Payroll readiness">
            <div className="max-w-xs">
              <FormField label="Payroll date" hint="Check setup for a date in the intended payroll period.">
                <DateInput value={targetDate || statusQuery.data?.target_date || ""} onValueChange={setTargetDate} />
              </FormField>
            </div>
          </ProfileInfoCard>
        ) : null}
        {active !== "overview" && status?.steps.find((item) => item.key === active) ? (() => {
          const current = status.steps.find((item) => item.key === active)!
          return current.issues.length || current.warnings.length ? (
            <ProfileInfoCard title="Setup requirements">
              <div className="space-y-2 text-sm">
                {current.issues.length ? <div><p className="font-medium text-rose-700">Required before proceeding</p><ul className="list-disc pl-5">{current.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div> : null}
                {current.warnings.length ? <div><p className="font-medium text-amber-800">Warnings</p><ul className="list-disc pl-5">{current.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div> : null}
              </div>
            </ProfileInfoCard>
          ) : null
        })() : null}
        {statusQuery.error && active === "overview" ? (
          <ProfileErrorState message={statusQuery.error} onRetry={() => void statusQuery.reload()} />
        ) : (
          <React.Fragment key={active}>
            {step.render({
              permissions: {
                ...permissions,
                allowSelfApproval:
                  permissions.allowSelfApproval ||
                  statusQuery.data?.steps.find((item) => item.key === "general")?.summary?.allow_self_approval === true,
              },
              onChanged: () => void statusQuery.reload(),
              status,
              openStep,
            })}
          </React.Fragment>
        )}
      </PageShellBody>
    </PageShell>
  )
}
