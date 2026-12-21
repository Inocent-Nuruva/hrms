"use client"

import * as React from "react"
import {
  Add20Regular,
  ArrowDown20Regular,
  ArrowUp20Regular,
  BuildingBank20Regular,
  Delete20Regular,
  People20Regular,
  Save20Regular,
} from "@fluentui/react-icons"

import { ProfileErrorState, ProfileLoadingState, ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { PayrollLedgerWorkspace } from "./payroll-ledger-workspace"
import {
  GL_ACCOUNT_TYPES,
  payrollSetupApi,
  type AccountingMapping,
  type ApprovalWorkflow,
  type ApproverOptions,
  type GlAccount,
  type SalaryComponent,
} from "@/lib/payroll-setup-api"

import {
  FormGrid,
  SelectField,
  SetupStatusTag,
  SetupTable,
  StepSection,
  ToggleRow,
  hasErrors,
  humanize,
  toOptions,
  useSetupAction,
  useSetupData,
  type FieldErrors,
  type StepProps,
} from "./payroll-setup-kit"

/* ---------- GL accounts ---------- */

type AccountForm = { code: string; name: string; account_type: string; is_active: boolean }

function AccountEditor({
  account,
  open,
  onClose,
  onSaved,
}: {
  account: GlAccount | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const initial = React.useMemo<AccountForm>(
    () =>
      account
        ? { code: account.code, name: account.name, account_type: account.accountType, is_active: account.status === "ACTIVE" }
        : { code: "", name: "", account_type: "EXPENSE", is_active: true },
    [account],
  )
  const [form, setForm] = React.useState(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const action = useSetupAction()

  React.useEffect(() => {
    if (open) {
      setForm(initial)
      setShowErrors(false)
    }
  }, [initial, open])

  const errors: FieldErrors = {
    code: /^[A-Z0-9][A-Z0-9_-]*$/.test(form.code.trim().toUpperCase()) ? undefined : "Use capital letters, digits, _ or -.",
    name: form.name.trim().length >= 2 ? undefined : "Enter the account name.",
  }
  const set = <K extends keyof AccountForm>(key: K, value: AccountForm[K]) => setForm((current) => ({ ...current, [key]: value }))

  const save = async () => {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const body = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      account_type: form.account_type,
      is_active: form.is_active,
    }
    const saved = await action.run(
      "save",
      (token) =>
        account
          ? payrollSetupApi.updateGlAccount(token, account.id, { ...body, expected_version: account.version })
          : payrollSetupApi.createGlAccount(token, body),
      { success: "GL account saved" },
    )
    if (saved) onSaved()
  }

  return (
    <AppDrawer
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      size="sm"
      title={account ? `Edit ${account.code}` : "New GL account"}
      description="Use the account codes from the company chart of accounts."
      icon={<BuildingBank20Regular />}
      busy={action.busy !== null}
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={action.busy !== null}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={action.busy !== null}>
            {action.isBusy("save") ? "Saving…" : "Save account"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <FormField label="Account code" required error={showErrors ? errors.code : undefined}>
          <Input value={form.code} maxLength={40} onChange={(event) => set("code", event.target.value)} />
        </FormField>
        <FormField label="Account name" required error={showErrors ? errors.name : undefined}>
          <Input value={form.name} maxLength={150} onChange={(event) => set("name", event.target.value)} />
        </FormField>
        <SelectField
          label="Account type"
          required
          value={form.account_type}
          onChange={(value) => set("account_type", value)}
          options={toOptions(GL_ACCOUNT_TYPES)}
        />
        <ToggleRow
          label="Active"
          description="An account used by a mapping cannot be deactivated."
          checked={form.is_active}
          onChange={(value) => set("is_active", value)}
        />
      </div>
    </AppDrawer>
  )
}

/* ---------- Posting mappings ---------- */

type MappingRow = {
  key: string
  label: string
  detail: string
  componentCode: string | null
  postingEvent: AccountingMapping["postingEvent"]
  mapping: AccountingMapping | null
}

function MappingEditor({
  row,
  accounts,
  onClose,
  onSaved,
}: {
  row: MappingRow
  accounts: GlAccount[]
  onClose: () => void
  onSaved: () => void
}) {
  const initial = {
    debit: row.mapping?.debitAccount.code ?? "",
    credit: row.mapping?.creditAccount.code ?? "",
  }
  const [form, setForm] = React.useState(initial)
  const [showErrors, setShowErrors] = React.useState(false)
  const action = useSetupAction()
  const options = accounts
    .filter((account) => account.status === "ACTIVE")
    .map((account) => ({ value: account.code, label: `${account.code} · ${account.name}` }))

  const errors: FieldErrors = {
    debit: form.debit ? undefined : "Choose the debit account.",
    credit: !form.credit ? "Choose the credit account." : form.credit === form.debit ? "Debit and credit must differ." : undefined,
  }

  const save = async () => {
    setShowErrors(true)
    if (hasErrors(errors)) return
    const saved = await action.run(
      "save",
      (token) =>
        payrollSetupApi.saveMappings(token, [
          {
            posting_event: row.postingEvent,
            component_code: row.componentCode,
            debit_account_code: form.debit,
            credit_account_code: form.credit,
          },
        ]),
      { success: "Mapping saved" },
    )
    if (saved) onSaved()
  }

  const remove = async () => {
    if (!row.mapping) return
    if (!(await fluentConfirm(`Remove the GL mapping for ${row.label}?`, { title: "Remove mapping", confirmLabel: "Remove" }))) return
    const mapping = row.mapping
    const removed = await action.run("remove", (token) => payrollSetupApi.deleteMapping(token, mapping.id).then(() => true), {
      success: "Mapping removed",
    })
    if (removed) onSaved()
  }

  return (
    <AppDrawer
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      size="sm"
      title={`GL posting: ${row.label}`}
      description={row.detail}
      icon={<BuildingBank20Regular />}
      busy={action.busy !== null}
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      footer={
        <div className="flex justify-between gap-2">
          <div>
            {row.mapping ? (
              <Button variant="outline" onClick={() => void remove()} disabled={action.busy !== null}>
                <Delete20Regular aria-hidden="true" />
                Remove
              </Button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={action.busy !== null}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={action.busy !== null}>
              {action.isBusy("save") ? "Saving…" : "Save mapping"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <SelectField
          label="Debit account"
          required
          value={form.debit}
          onChange={(value) => setForm((current) => ({ ...current, debit: value }))}
          options={options}
          error={showErrors ? errors.debit : undefined}
        />
        <SelectField
          label="Credit account"
          required
          value={form.credit}
          onChange={(value) => setForm((current) => ({ ...current, credit: value }))}
          options={options}
          error={showErrors ? errors.credit : undefined}
        />
      </div>
    </AppDrawer>
  )
}

function mappingRows(components: SalaryComponent[], mappings: AccountingMapping[]): MappingRow[] {
  const byComponent = new Map(mappings.filter((item) => item.componentId).map((item) => [item.componentId, item]))
  const rows: MappingRow[] = components
    .filter((component) => component.status === "ACTIVE")
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((component) => ({
      key: `component-${component.id}`,
      label: `${component.code} · ${component.name}`,
      detail: humanize(component.category),
      componentCode: component.code,
      postingEvent: "COMPONENT",
      mapping: byComponent.get(component.id) ?? null,
    }))
  rows.push({
    key: "net-salary",
    label: "Net salary payment",
    detail: "Paying net salaries to employees' banks.",
    componentCode: null,
    postingEvent: "NET_SALARY_PAYMENT",
    mapping: mappings.find((item) => item.postingEvent === "NET_SALARY_PAYMENT") ?? null,
  })
  rows.push({
    key: "recovery-receipt", label: "Direct recovery receipt", detail: "Debit cash or bank and credit the employee receivable.",
    componentCode: null, postingEvent: "RECOVERY_RECEIPT",
    mapping: mappings.find((item) => item.postingEvent === "RECOVERY_RECEIPT") ?? null,
  })
  return rows
}

/* ---------- Enrollment approval workflow ---------- */

type LevelForm = {
  key: string
  name: string
  responsibility: string
  approver_type: "ROLE" | "USER"
  role_id: string
  company_user_id: string
}

let levelSeq = 0
const newLevelKey = () => `level-${++levelSeq}`

const DEFAULT_LEVEL_NAMES = ["HR Officer", "HR Manager", "Finance Manager", "Final Authorized Approver"]

function toLevelForms(workflow: ApprovalWorkflow | null): LevelForm[] {
  return [...(workflow?.levels ?? [])]
    .sort((a, b) => a.level_order - b.level_order)
    .map((level) => ({
      key: newLevelKey(),
      name: level.name,
      responsibility: level.responsibility ?? "",
      approver_type: level.approver_type,
      role_id: level.role_id ? String(level.role_id) : "",
      company_user_id: level.company_user_id ? String(level.company_user_id) : "",
    }))
}

function WorkflowEditor({
  workflow,
  options,
  canWrite,
  onSaved,
  workflowType = "EMPLOYEE_ENROLLMENT",
  defaultName = "Salary enrollment approval",
}: {
  workflow: ApprovalWorkflow | null
  options: ApproverOptions
  canWrite: boolean
  onSaved: () => void
  workflowType?: "EMPLOYEE_ENROLLMENT" | "ARREARS" | "RECOVERY"
  defaultName?: string
}) {
  const [name, setName] = React.useState(workflow?.name ?? defaultName)
  const [active, setActive] = React.useState(workflow?.isActive ?? false)
  const [levels, setLevels] = React.useState<LevelForm[]>(() => toLevelForms(workflow))
  const [showErrors, setShowErrors] = React.useState(false)
  const action = useSetupAction()

  const roleOptions = options.roles.map((role) => ({ value: String(role.id), label: role.display_name || humanize(role.name) }))
  const userOptions = options.users.map((user) => ({ value: String(user.id), label: user.email ? `${user.name} · ${user.email}` : user.name }))

  const levelError = (level: LevelForm) =>
    !level.name.trim()
      ? "Name the level."
      : level.approver_type === "ROLE" && !level.role_id
        ? "Choose a role."
        : level.approver_type === "USER" && !level.company_user_id
          ? "Choose a user."
          : undefined
  const invalid = levels.some((level) => levelError(level)) || (active && levels.length === 0)

  const update = (key: string, patch: Partial<LevelForm>) =>
    setLevels((current) => current.map((level) => (level.key === key ? { ...level, ...patch } : level)))
  const move = (index: number, delta: number) =>
    setLevels((current) => {
      const next = [...current]
      const [item] = next.splice(index, 1)
      next.splice(index + delta, 0, item)
      return next
    })

  const save = async () => {
    setShowErrors(true)
    if (invalid) return
    const saved = await action.run(
      "save",
      (token) =>
        payrollSetupApi.saveWorkflow(token, workflowType, {
          expected_version: workflow?.version,
          name: name.trim(),
          is_active: active,
          levels: levels.map((level) => ({
            name: level.name.trim(),
            responsibility: level.responsibility.trim() || null,
            approver_type: level.approver_type,
            role_id: level.approver_type === "ROLE" ? Number(level.role_id) : null,
            company_user_id: level.approver_type === "USER" ? Number(level.company_user_id) : null,
          })),
        }),
      { success: "Approval workflow saved" },
    )
    if (saved) onSaved()
  }

  const readOnly = !canWrite

  return (
    <div className="flex flex-col gap-4">
      <FormGrid>
        <FormField label="Workflow name" required>
          <Input value={name} disabled={readOnly} maxLength={150} onChange={(event) => setName(event.target.value)} />
        </FormField>
        <ToggleRow
          label="Workflow active"
          description={workflowType === "EMPLOYEE_ENROLLMENT" ? "Submitted salary enrollments pass these levels in order."
            : "Newly submitted cases pass these levels in order."}
          checked={active}
          disabled={readOnly}
          onChange={setActive}
        />
      </FormGrid>

      {showErrors && active && levels.length === 0 ? (
        <ProfileNotice tone="danger">An active workflow needs at least one approval level.</ProfileNotice>
      ) : null}

      <ol className="flex flex-col gap-3" aria-label="Approval levels">
        {levels.map((level, index) => {
          const error = showErrors ? levelError(level) : undefined
          return (
            <li key={level.key} className="rounded-lg border border-border p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Level {index + 1}</span>
                {readOnly ? null : (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label="Move level up" disabled={index === 0} onClick={() => move(index, -1)}>
                      <ArrowUp20Regular aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Move level down"
                      disabled={index === levels.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown20Regular aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove level ${index + 1}`}
                      onClick={() => setLevels((current) => current.filter((item) => item.key !== level.key))}
                    >
                      <Delete20Regular aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
              <FormGrid>
                <FormField label="Level name" required error={error === "Name the level." ? error : undefined}>
                  <Input value={level.name} disabled={readOnly} maxLength={150} onChange={(event) => update(level.key, { name: event.target.value })} />
                </FormField>
                <FormField label="Responsibility" hint="What this approver checks.">
                  <Input
                    value={level.responsibility}
                    disabled={readOnly}
                    maxLength={500}
                    onChange={(event) => update(level.key, { responsibility: event.target.value })}
                  />
                </FormField>
                <SelectField
                  label="Approver"
                  value={level.approver_type}
                  onChange={(value) => update(level.key, { approver_type: value === "USER" ? "USER" : "ROLE" })}
                  options={[
                    { value: "ROLE", label: "Anyone with a role" },
                    { value: "USER", label: "A named user" },
                  ]}
                  disabled={readOnly}
                />
                {level.approver_type === "ROLE" ? (
                  <SelectField
                    label="Role"
                    required
                    value={level.role_id}
                    onChange={(value) => update(level.key, { role_id: value })}
                    options={roleOptions}
                    disabled={readOnly}
                    error={error === "Choose a role." ? error : undefined}
                  />
                ) : (
                  <SelectField
                    label="User"
                    required
                    value={level.company_user_id}
                    onChange={(value) => update(level.key, { company_user_id: value })}
                    options={userOptions}
                    disabled={readOnly}
                    error={error === "Choose a user." ? error : undefined}
                  />
                )}
              </FormGrid>
            </li>
          )
        })}
      </ol>

      {readOnly ? null : (
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="outline"
            onClick={() =>
              setLevels((current) => [
                ...current,
                {
                  key: newLevelKey(),
                  name: DEFAULT_LEVEL_NAMES[current.length] ?? "",
                  responsibility: "",
                  approver_type: "ROLE",
                  role_id: "",
                  company_user_id: "",
                },
              ])
            }
          >
            <Add20Regular aria-hidden="true" />
            Add level
          </Button>
          <Button onClick={() => void save()} disabled={action.busy !== null}>
            <Save20Regular aria-hidden="true" />
            {action.isBusy("save") ? "Saving…" : "Save workflow"}
          </Button>
        </div>
      )}
    </div>
  )
}

/* ---------- Step ---------- */

type AccountingData = {
  accounts: GlAccount[]
  components: SalaryComponent[]
  mappings: Awaited<ReturnType<typeof payrollSetupApi.listMappings>>
  workflow: ApprovalWorkflow | null
  runWorkflow: ApprovalWorkflow | null
  arrearsWorkflow: ApprovalWorkflow | null
  recoveryWorkflow: ApprovalWorkflow | null
  approvers: ApproverOptions
}

async function loadAccounting(token: string): Promise<AccountingData> {
  const [accounts, components, mappings, workflow, runWorkflow, approvers, arrearsWorkflow, recoveryWorkflow] = await Promise.all([
    payrollSetupApi.listGlAccounts(token),
    payrollSetupApi.listComponents(token),
    payrollSetupApi.listMappings(token),
    payrollSetupApi.getWorkflow(token, "EMPLOYEE_ENROLLMENT"),
    payrollSetupApi.getWorkflow(token, "PAYROLL_RUN"),
    payrollSetupApi.approverOptions(token),
    payrollSetupApi.getWorkflow(token, "ARREARS"),
    payrollSetupApi.getWorkflow(token, "RECOVERY"),
  ])
  return { accounts, components, mappings, workflow, runWorkflow, approvers, arrearsWorkflow, recoveryWorkflow }
}

const RUN_STAGES = [{ name: "Review", label: "Reviewer" }, { name: "Approval", label: "Approver" }] as const

function RunWorkflowEditor({ workflow, options, canWrite, onSaved }: {
  workflow: ApprovalWorkflow | null
  options: ApproverOptions
  canWrite: boolean
  onSaved: () => void
}) {
  const action = useSetupAction()
  const [assignments, setAssignments] = React.useState<Record<string, string>>(() => Object.fromEntries(
    (workflow?.levels ?? []).map((level) => [level.name, `${level.approver_type}:${level.role_id ?? level.company_user_id}`]),
  ))

  async function save() {
    const levels = RUN_STAGES.flatMap(({ name }) => {
      const [type, id] = (assignments[name] ?? "").split(":")
      if (!id) return []
      const approver_type = type === "ROLE" ? "ROLE" as const : "USER" as const
      return [{ name, approver_type, role_id: type === "ROLE" ? Number(id) : null,
        company_user_id: type === "USER" ? Number(id) : null }]
    })
    const saved = await action.run("save", (token) => payrollSetupApi.saveWorkflow(token, "PAYROLL_RUN", {
      expected_version: workflow?.version,
      name: "Internal payroll run",
      is_active: levels.length > 0,
      levels,
    }), { success: "Payroll run workflow saved" })
    if (saved) onSaved()
  }

  return (
    <div className="flex flex-col gap-4">
      <FormGrid>
        {RUN_STAGES.map(({ name, label }) => {
          const permission = name === "Review" ? "can_review_run" : "can_approve_run"
          return <SelectField key={name} label={label} value={assignments[name] ?? "none"}
            disabled={!canWrite || action.busy !== null}
            options={[
              { value: "none", label: "Unassigned" },
              ...options.roles.filter((role) => role[permission] || assignments[name] === `ROLE:${role.id}`)
                .map((role) => ({ value: `ROLE:${role.id}`, label: `Role · ${role.display_name ?? humanize(role.name)}` })),
              ...options.users.filter((user) => user[permission] || assignments[name] === `USER:${user.id}`)
                .map((user) => ({ value: `USER:${user.id}`, label: `User · ${user.name || user.email}` })),
            ]}
            onChange={(value) => setAssignments((current) => ({ ...current, [name]: value }))} />
        })}
      </FormGrid>
      {canWrite ? <div><Button disabled={action.busy !== null} onClick={() => void save()}>Save payroll workflow</Button></div> : null}
    </div>
  )
}

/** Step 8: GL accounts, component postings and the enrollment approval chain. */
export function AccountingStep({ permissions, onChanged }: StepProps) {
  const query = useSetupData(loadAccounting)
  const actor = useDashboardActor()
  const [accountEditor, setAccountEditor] = React.useState<GlAccount | null | "new">(null)
  const [mappingRow, setMappingRow] = React.useState<MappingRow | null>(null)
  const [ledgerOpen, setLedgerOpen] = React.useState(false)

  const refresh = async () => {
    await query.reload()
    onChanged()
  }

  if (query.error) return <ProfileErrorState message={query.error} onRetry={() => void query.reload()} />
  if (!query.data) return <ProfileLoadingState label="Loading accounting and approvals…" />

  const { accounts, components, mappings, workflow, runWorkflow, approvers, arrearsWorkflow, recoveryWorkflow } = query.data
  const rows = mappingRows(components, mappings.mappings)
  const unmapped = rows.filter((row) => row.postingEvent !== "RECOVERY_RECEIPT" && !row.mapping).length

  return (
    <div className="flex flex-col gap-8">
      <StepSection title="Payroll ledger" description="Review posted journals, payroll account balances and accounting periods.">
        <Button appearance="secondary" onClick={() => setLedgerOpen(true)}>Open payroll ledger</Button>
        {ledgerOpen ? <PayrollLedgerWorkspace canWrite={canPerformPermission(actor.permissionLabels, "payroll:accounting")}
          canReview={canPerformPermission(actor.permissionLabels, "payroll:runs-approve") || canPerformPermission(actor.permissionLabels, "payroll:workflow-manage")}
          onClose={() => setLedgerOpen(false)} /> : null}
      </StepSection>
      <StepSection
        title="Posting rules"
        description="Debit and credit GL accounts for every salary component and for the net salary payment."
      >
        {unmapped ? (
          <ProfileNotice>
            {unmapped} item{unmapped === 1 ? " has" : "s have"} no GL mapping. Payroll journals need every component mapped.
          </ProfileNotice>
        ) : null}
        <SetupTable
          ariaLabel="GL posting rules"
          rows={rows}
          rowKey={(row) => row.key}
          onRowClick={permissions.canWrite ? setMappingRow : undefined}
          columns={[
            {
              key: "item",
              header: "Component",
              className: "min-w-40",
              cell: (row) => (
                <div className="min-w-0">
                  <div className="font-medium">{row.label}</div>
                  <div className="text-xs text-muted-foreground">{row.detail}</div>
                </div>
              ),
            },
            {
              key: "debit",
              header: "Debit",
              className: "min-w-32",
              cell: (row) => (row.mapping ? `${row.mapping.debitAccount.code} · ${row.mapping.debitAccount.name}` : <span className="text-amber-700 dark:text-amber-300">Not mapped</span>),
            },
            {
              key: "credit",
              header: "Credit",
              className: "min-w-32",
              cell: (row) => (row.mapping ? `${row.mapping.creditAccount.code} · ${row.mapping.creditAccount.name}` : "—"),
            },
          ]}
        />
      </StepSection>

      <StepSection
        title="GL accounts"
        description="Accounts available for payroll postings."
        actions={
          permissions.canWrite ? (
            <Button variant="outline" onClick={() => setAccountEditor("new")}>
              <Add20Regular aria-hidden="true" />
              New account
            </Button>
          ) : null
        }
      >
        <SetupTable
          ariaLabel="GL accounts"
          rows={[...accounts].sort((a, b) => a.code.localeCompare(b.code))}
          rowKey={(row) => row.id}
          onRowClick={permissions.canWrite ? setAccountEditor : undefined}
          columns={[
            { key: "code", header: "Code", cell: (row) => <span className="font-medium">{row.code}</span> },
            { key: "name", header: "Name", cell: (row) => row.name },
            { key: "type", header: "Type", cell: (row) => humanize(row.accountType) },
            { key: "status", header: "Status", cell: (row) => <SetupStatusTag status={row.status} /> },
          ]}
        />
      </StepSection>

      <StepSection
        title="Payroll run workflow"
        description="Assign a reviewer, an approver, or both. HR can finish the run after any assigned stages are complete."
      >
        <RunWorkflowEditor
          key={runWorkflow?.version ?? "new-run-workflow"}
          workflow={runWorkflow}
          options={approvers}
          canWrite={permissions.canWrite && canPerformPermission(actor.permissionLabels, "payroll:workflow-manage")}
          onSaved={() => void refresh()}
        />
      </StepSection>

      <StepSection
        title="Salary enrollment approvals"
        description="Who approves an employee's payroll enrollment, in order. Levels use roles or named users, so the chain can change without code."
      >
        {approvers.roles.length === 0 && approvers.users.length === 0 ? (
          <ProfileNotice>No roles or users are available to approve. Set up company roles first.</ProfileNotice>
        ) : null}
        <WorkflowEditor
          key={workflow ? `${workflow.id}-${workflow.version}` : "new"}
          workflow={workflow}
          options={approvers}
          canWrite={permissions.canWrite}
          onSaved={() => void refresh()}
        />
        {!workflow?.isActive ? (
          <p className="text-xs text-muted-foreground">
            <People20Regular className="mr-1 inline size-4 align-text-bottom" aria-hidden="true" />
            Validated enrollments are approved on submission while this workflow is inactive.
          </p>
        ) : null}
      </StepSection>

      {([
        { title: "Arrears approval", workflow: arrearsWorkflow, type: "ARREARS" },
        { title: "Recovery approval", workflow: recoveryWorkflow, type: "RECOVERY" },
      ] as const).map((item) => <StepSection key={item.type} title={item.title}>
        <WorkflowEditor key={item.workflow?.version ?? "new"} workflow={item.workflow} workflowType={item.type}
          defaultName={item.title} options={approvers} canWrite={permissions.canWrite} onSaved={() => void refresh()} />
      </StepSection>)}

      {accountEditor !== null ? (
        <AccountEditor
          open
          account={accountEditor === "new" ? null : accountEditor}
          onClose={() => setAccountEditor(null)}
          onSaved={() => {
            setAccountEditor(null)
            void refresh()
          }}
        />
      ) : null}

      {mappingRow ? (
        <MappingEditor
          row={mappingRow}
          accounts={accounts}
          onClose={() => setMappingRow(null)}
          onSaved={() => {
            setMappingRow(null)
            void refresh()
          }}
        />
      ) : null}
    </div>
  )
}
