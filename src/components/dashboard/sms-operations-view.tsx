"use client"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import * as React from "react"
import { CompanySmsGatewaySettings, SmsGatewaySettingsPanel } from "@/components/dashboard/sms-gateway-settings"
import { Textarea } from "@/components/ui/textarea"
import { MessageSquareTextIcon, RefreshCwIcon, SendIcon } from "lucide-react";
import { toast } from "@/components/ui/fluent-toast-store"

import { SearchToggleField } from "@/components/common/search-toggle-field"
import { RecordDetailsDialog } from "@/components/dashboard/admin-view-shared"
import {
  StatusChip,
  actionButtonClass,
  optionLabel,
  prettify,
  primaryButtonClass,
  readBoolean,
  readString,
  rowId,
  secondaryButtonClass,
  textareaClass,
} from "@/components/dashboard/talent-visuals"
import { AppDrawer } from "@/components/ui/app-drawer"
import {
  PageShell,
  PageShellBody,
  PageShellHeader,
  PageShellTabs,
} from "@/components/dashboard/page-shell"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import {
  getPlatformSmsGlobalSetting,
  getPlatformSmsRegistryItem,
  getSmsGlobalSetting,
  getSmsRegistryItem,
  listPlatformSmsLogs,
  listPlatformSmsRegistry,
  listSmsLogs,
  listSmsRegistry,
  retryPlatformSmsLog,
  retrySmsLog,
  sendTestSms,
  updatePlatformSmsGlobalSetting,
  updatePlatformSmsRegistryItem,
  updateSmsGlobalSetting,
  updateSmsRegistryItem,
  type AdminRecord,
} from "@/lib/admin-api"
import {
  canAccessDashboardRoute,
  canPerformPermission,
  COMPANY_MANAGEMENT_ROUTE_PERMISSION,
  SMS_LOGS_RETRY_PERMISSION,
  SMS_SETTINGS_UPDATE_PERMISSION,
  SMS_TEST_PERMISSION,
} from "@/lib/dashboard-permissions"
import { useForbiddenRouteGuard, useLeaveIfForbidden } from "@/hooks/use-forbidden-route-guard"
import { readStoredSessionTokens } from "@/lib/session-client"
import { FluentSelect } from "@/components/ui/fluent-select"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { SmsRecipientPhoneInput } from "@/components/dashboard/sms-recipient-phone"
import {
  DEFAULT_SMS_DIAL_DIGITS,
  composeE164,
} from "@/components/dashboard/sms-recipient-phone-utils"

export type SmsOpsTab = "overview" | "registry" | "logs" | "platform"

function readStoredToken() {
  return readStoredSessionTokens().accessToken.trim()
}

function registryCode(row: AdminRecord) {
  return readString(row, ["code", "notificationCode", "notification_code"])
}

function settingEnabled(row: AdminRecord | null) {
  return readBoolean(row, ["isEnabled", "is_enabled"])
}

export function SmsOperationsView({ activeTab }: { activeTab: SmsOpsTab }) {
  const actor = useDashboardActor()
  const smsRoute =
    activeTab === "platform" ? "/dashboard/sms/platform" : `/dashboard/sms/${activeTab}`
  const canAccess =
    actor.ready &&
    canAccessDashboardRoute(smsRoute, actor.permissionLabels, actor.accessMode)
  const leaveIfForbidden = useLeaveIfForbidden()
  useForbiddenRouteGuard(canAccess)
  const hasPlatformAccess =
    actor.ready && actor.scope === "platform" && canPerformPermission(actor.permissionLabels, COMPANY_MANAGEMENT_ROUTE_PERMISSION)
  const canUpdateSettings =
    actor.ready && canPerformPermission(actor.permissionLabels, SMS_SETTINGS_UPDATE_PERMISSION)
  const canRetryLogs =
    actor.ready && canPerformPermission(actor.permissionLabels, SMS_LOGS_RETRY_PERMISSION)
  const canSendTest =
    actor.ready && canPerformPermission(actor.permissionLabels, SMS_TEST_PERMISSION)

  const [global, setGlobal] = React.useState<AdminRecord | null>(null)
  const [platformGlobal, setPlatformGlobal] = React.useState<AdminRecord | null>(null)
  const [registry, setRegistry] = React.useState<AdminRecord[]>([])
  const [logs, setLogs] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [search, setSearch] = React.useState("")
  const [detail, setDetail] = React.useState<AdminRecord | null>(null)
  const [createOpen, setCreateOpen] = React.useState(false)
  const [createMode, setCreateMode] = React.useState<"test" | "registry">("test")
  const [form, setForm] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [busyId, setBusyId] = React.useState("")
  const [platformKind, setPlatformKind] = React.useState<"global" | "registry" | "logs">("global")
  const [logStatus, setLogStatus] = React.useState("")

  const load = React.useCallback(async () => {
    const token = readStoredToken()
    if (!token) {
      setError("Authentication required. Please log in again.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const tasks: Array<Promise<unknown>> = []
    if (activeTab === "overview") {
      tasks.push(
        getSmsGlobalSetting(token).then(setGlobal).catch((errorObject) => {
          setGlobal(null)
          throw errorObject
        }),
        listSmsLogs(token, { limit: 20 }).then(setLogs).catch(() => setLogs([])),
      )
    }
    if (activeTab === "registry") {
      tasks.push(listSmsRegistry(token).then(setRegistry).catch((errorObject) => {
        setRegistry([])
        throw errorObject
      }))
    }
    if (activeTab === "logs") {
      tasks.push(
        listSmsLogs(token, {
          limit: 50,
          ...(logStatus ? { status: logStatus } : {}),
        }).then(setLogs).catch((errorObject) => {
          setLogs([])
          throw errorObject
        }),
      )
    }
    if (activeTab === "platform") {
      if (!hasPlatformAccess) {
        setError("Platform SMS controls need companies:read.")
        setLoading(false)
        return
      }
      if (platformKind === "global") {
        tasks.push(getPlatformSmsGlobalSetting(token).then(setPlatformGlobal).catch((errorObject) => {
          setPlatformGlobal(null)
          throw errorObject
        }))
      }
      if (platformKind === "registry") {
        tasks.push(listPlatformSmsRegistry(token).then(setRegistry).catch((errorObject) => {
          setRegistry([])
          throw errorObject
        }))
      }
      if (platformKind === "logs") {
        tasks.push(
          listPlatformSmsLogs(token, {
            limit: 50,
            ...(logStatus ? { status: logStatus } : {}),
          }).then(setLogs).catch((errorObject) => {
            setLogs([])
            throw errorObject
          }),
        )
      }
    }
    const results = await Promise.allSettled(tasks)
    const first = results.find((result) => result.status === "rejected")
    if (first && first.status === "rejected") {
      // Company SMS pages stay open and show the API error. Only platform
      // SMS is fail-closed (same "platform access required" case as Companies).
      if (activeTab === "platform" && leaveIfForbidden(first.reason)) {
        setLoading(false)
        return
      }
      setError(first.reason instanceof Error ? first.reason.message : "Could not load SMS data.")
    }
    setLoading(false)
  }, [activeTab, hasPlatformAccess, leaveIfForbidden, logStatus, platformKind])

  React.useEffect(() => {
    if (!canAccess) return
    void load()
  }, [canAccess, load])

  const rows = activeTab === "registry" || (activeTab === "platform" && platformKind === "registry") ? registry : logs
  const visible = rows.filter((row) => !search || JSON.stringify(row).toLowerCase().includes(search.toLowerCase()))

  async function toggleGlobal(platform: boolean) {
    const token = readStoredToken()
    const current = platform ? platformGlobal : global
    if (!token || !current) return
    setBusyId(platform ? "platform-global" : "global")
    try {
      const next = !settingEnabled(current)
      if (platform) {
        await updatePlatformSmsGlobalSetting(token, { is_enabled: next })
        setPlatformGlobal({ ...current, isEnabled: next, is_enabled: next })
      } else {
        await updateSmsGlobalSetting(token, { is_enabled: next })
        setGlobal(await getSmsGlobalSetting(token))
      }
      toast.success(next ? "SMS enabled." : "SMS disabled.")
    } catch (errorObject) {
      toast.error(errorObject instanceof Error ? errorObject.message : "Could not update SMS.")
    } finally {
      setBusyId("")
    }
  }

  const retry = React.useCallback(async (row: AdminRecord, platform: boolean) => {
    const token = readStoredToken()
    const id = rowId(row)
    if (!token || !id) return
    setBusyId(`retry-${id}`)
    try {
      const result = (platform ? await retryPlatformSmsLog(token,id) : await retrySmsLog(token,id)) as AdminRecord | null
      const record = result?.data && typeof result.data === "object" ? result.data as AdminRecord : result
      const status = readString(record, ["status"])
      if (status === "FAILED" || status === "SKIPPED") toast.error(readString(record,["errorMessage","error_message"],"The retry did not send an SMS."))
      else toast.success(status === "SENT" ? "SMS sent." : "Retry recorded.")
      await load()
    } catch (errorObject) {
      toast.error(errorObject instanceof Error ? errorObject.message : "Could not retry.")
    } finally {
      setBusyId("")
    }
  }, [load])

  async function onSave() {
    const token = readStoredToken()
    if (!token) return
    setSaving(true)
    setFormError(null)
    try {
      if (createMode === "test") {
        const recipientPhone = composeE164(
          form.country_code || DEFAULT_SMS_DIAL_DIGITS,
          form.phone_digits ?? "",
        )
        if (!recipientPhone || !form.message) {
          throw new Error("Enter a country code, 9-digit phone number, and message.")
        }
        const result = await sendTestSms(token, {
          recipient_phone: recipientPhone,
          message: form.message,
        })
        if (!["SENT", "DELIVERED"].includes(readString(result, ["delivery_status"]))) throw new Error(readString(result, ["error"], "The test SMS was not sent."))
      } else {
        if (!form.code) throw new Error("Registry code is missing.")
        const payload = {
          is_enabled: form.is_enabled === "true",
          sms_template: form.sms_template || undefined,
          description: form.description || undefined,
        }
        if (form.platform === "true") await updatePlatformSmsRegistryItem(token, form.code, payload)
        else await updateSmsRegistryItem(token, form.code, payload)
      }
      toast.success(createMode === "test" ? "Test SMS sent." : "Registry item saved.")
      setCreateOpen(false)
      await load()
    } catch (errorObject) {
      setFormError(errorObject instanceof Error ? errorObject.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  const columns = React.useMemo<Column<AdminRecord>[]>(() => {
    if (activeTab === "registry" || (activeTab === "platform" && platformKind === "registry")) {
      return [
        { key: "code", label: "Code", render: (row) => registryCode(row) || optionLabel(row) },
        { key: "name", label: "Name", render: (row) => readString(row, ["name", "notificationName", "notification_name"], "—") },
        { key: "module", label: "Module", render: (row) => prettify(readString(row, ["module"], "—")) },
        { key: "status", label: "Status", render: (row) => <StatusChip value={settingEnabled(row) ? "ENABLED" : "DISABLED"} /> },
        ...(canUpdateSettings
          ? [
              {
                key: "actions",
                label: "Actions",
                render: (row: AdminRecord) => (
                  <button
                    type="button"
                    className={actionButtonClass}
                    onClick={(event) => {
                      event.stopPropagation()
                      setCreateMode("registry")
                      setForm({
                        code: registryCode(row),
                        sms_template: readString(row, ["smsTemplate", "sms_template"]),
                        description: readString(row, ["description"]),
                        is_enabled: (typeof row.companyEnabled === "boolean" ? row.companyEnabled : settingEnabled(row)) ? "true" : "false",
                        platform: activeTab === "platform" ? "true" : "false",
                      })
                      setCreateOpen(true)
                    }}
                  >
                    Edit
                  </button>
                ),
              } satisfies Column<AdminRecord>,
            ]
          : []),
      ]
    }
    return [
      { key: "to", label: "Recipient", render: (row) => readString(row, ["recipientPhone", "recipient_phone"], "—") },
      { key: "code", label: "Code", render: (row) => readString(row, ["notificationCode", "notification_code"], "—") },
      { key: "status", label: "Status", render: (row) => <StatusChip value={readString(row, ["status"], "PENDING")} /> },
      { key: "segments", label: "Segments", render: (row) => readString(row, ["segmentCount", "segment_count"], "—") },
      { key: "cost", label: "Estimated cost", render: (row) => {
        const cost = readString(row, ["estimatedCost", "estimated_cost"])
        const currency = readString(row, ["costCurrency", "cost_currency"])
        return cost && currency ? `${currency} ${Number(cost).toLocaleString(undefined, { maximumFractionDigits: 6 })}` : "—"
      } },
      { key: "error", label: "Error", render: (row) => readString(row, ["errorMessage", "error_message"], "—") },
      ...(canRetryLogs
        ? [
            {
              key: "actions",
              label: "Actions",
              render: (row: AdminRecord) => (
                <button
                  type="button"
                  className={actionButtonClass}
                  disabled={busyId === `retry-${rowId(row)}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    void retry(row, activeTab === "platform")
                  }}
                >
                  Retry
                </button>
              ),
            } satisfies Column<AdminRecord>,
          ]
        : []),
    ]
  }, [activeTab, busyId, canRetryLogs, canUpdateSettings, platformKind, retry])

  if (!canAccess) return null

  const showTable = activeTab === "registry" || activeTab === "logs" || (activeTab === "platform" && platformKind !== "global")

  const refreshButton = (
    <button type="button" className={secondaryButtonClass} onClick={() => void load()} disabled={loading}>
      {loading ? <FluentLoadingIndicator className="size-4 animate-spin" /> : <RefreshCwIcon className="size-4" />}
      Refresh
    </button>
  )
  const errorBanner = error ? (
    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>
  ) : null

  return (
    <PageShell className="overflow-hidden">
      <PageShellHeader
        withTabs={activeTab === "platform"}
        icon={MessageSquareTextIcon}
        title={
          activeTab === "overview"
            ? "Company SMS"
            : activeTab === "registry"
              ? "SMS registry"
              : activeTab === "logs"
                ? "SMS logs"
                : "Platform SMS"
        }
        description={
          activeTab === "overview"
            ? "Enable company SMS, inspect recent logs, and send a test message. Shown only if you have an SMS grant."
            : activeTab === "platform"
              ? "Platform registry and logs. Hidden without companies:read."
              : "Templates and delivery logs for the current company."
        }
        stats={
          activeTab === "overview"
            ? [
                { label: "Company SMS", value: global ? (settingEnabled(global) ? "On" : "Off") : "—", tone: global && settingEnabled(global) ? "success" : "default" },
                { label: "Recent logs", value: logs.length },
                { label: "Failed", value: logs.filter((row) => readString(row, ["status"]).toUpperCase() === "FAILED").length, tone: "danger" },
              ]
            : undefined
        }
        actions={
          <>
            {refreshButton}
            {activeTab === "overview" && canSendTest ? (
              <button
                type="button"
                className={primaryButtonClass}
                onClick={() => {
                  setCreateMode("test")
                  setForm({
                    country_code: DEFAULT_SMS_DIAL_DIGITS,
                    phone_digits: "",
                    message: "",
                  })
                  setCreateOpen(true)
                }}
              >
                Send test
              </button>
            ) : null}
          </>
        }
      />

      {activeTab === "platform" ? (
        <PageShellTabs
          tabs={(["global", "registry", "logs"] as const).map((kind) => ({ id: kind, label: prettify(kind) }))}
          active={platformKind}
          onChange={setPlatformKind}
          ariaLabel="Platform SMS sections"
          idPrefix="sms-platform"
        />
      ) : null}

      {activeTab === "overview" ? (
        <PageShellBody className="space-y-4">
          {errorBanner}
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Company SMS settings</h2>
                <p className="text-sm text-muted-foreground">{readString(global, ["description"], "Turns company SMS notifications on or off.")}</p>
                {global && <p className="text-sm">Platform SMS is {global.platformEnabled ? "on" : "off"}. Company SMS is {settingEnabled(global) ? "on" : "off"}. {global.effectiveEnabled ? "Both switches allow delivery." : "Both switches must be on for this company to send SMS."}</p>}
              </div>
              {canUpdateSettings ? (
                <button type="button" className={actionButtonClass} disabled={!global || busyId === "global"} onClick={() => void toggleGlobal(false)}>
                  {settingEnabled(global) ? "Disable" : "Enable"}
                </button>
              ) : null}
            </div>
          </div>
          {canAccess && <CompanySmsGatewaySettings canEdit={canUpdateSettings} />}
        </PageShellBody>
      ) : null}

      {activeTab === "platform" && platformKind === "global" ? (
        <PageShellBody className="space-y-4" idPrefix="sms-platform" tabId={platformKind}>
          <div className="rounded-lg border border-border bg-card p-4">
            {error ? <div className="mb-3">{errorBanner}</div> : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Platform SMS</h2>
                <p className="text-sm text-muted-foreground">{readString(platformGlobal, ["description"], "Turns platform SMS on or off.")}</p>
              </div>
              {canUpdateSettings ? (
                <button type="button" className={actionButtonClass} disabled={!platformGlobal || busyId === "platform-global"} onClick={() => void toggleGlobal(true)}>
                  {settingEnabled(platformGlobal) ? "Disable" : "Enable"}
                </button>
              ) : null}
            </div>
          </div>
          {hasPlatformAccess && canAccess && <SmsGatewaySettingsPanel canEdit={canUpdateSettings} />}
        </PageShellBody>
      ) : null}

      {showTable ? (
        <PageShellBody flush idPrefix={activeTab === "platform" ? "sms-platform" : undefined} tabId={activeTab === "platform" ? platformKind : undefined}>
          {error ? <div className="px-4 pt-4 sm:px-6">{errorBanner}</div> : null}
          <ResizableTable
            title="SMS records"
            data={visible}
            columns={columns}
            loading={loading}
            itemsPerPage={20}
            showExport={false}
            storageKey={`sms-${activeTab}-${platformKind}`}
            toolbarClassName="mb-0 border-b border-border bg-muted/[0.12] px-4 py-2 sm:px-6"
            frameClassName="rounded-none border-0 shadow-none"
            toolbarStart={
              <div className="flex flex-wrap items-center gap-2">
                <SearchToggleField value={search} onChange={setSearch} placeholder="Search" />
                {activeTab === "logs" || (activeTab === "platform" && platformKind === "logs") ? (
                  <FluentSelect
                    ariaLabel="Log status"
                    className="max-w-40"
                    value={logStatus}
                    placeholder="All statuses"
                    onChange={setLogStatus}
                    options={[
                      { value: "", label: "All statuses" },
                      { value: "PENDING", label: "Pending" },
                      { value: "SENT", label: "Sent" },
                      { value: "FAILED", label: "Failed" },
                    ]}
                  />
                ) : null}
              </div>
            }
            onRowSelect={(_, row) => {
              if (!row) return
              setDetail(row)
              const token = readStoredToken()
              const code = registryCode(row)
              if (token && code && (activeTab === "registry" || platformKind === "registry")) {
                const loader = activeTab === "platform" ? getPlatformSmsRegistryItem : getSmsRegistryItem
                void loader(token, code).then((record) => record && setDetail(record)).catch(() => undefined)
              }
            }}
          />
        </PageShellBody>
      ) : null}

      <RecordDetailsDialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)} title={optionLabel(detail)} row={detail} />

      <AppDrawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        size="md"
        busy={saving}
        icon={createMode === "test" ? <SendIcon /> : <MessageSquareTextIcon />}
        title={createMode === "test" ? "Send test SMS" : "Update registry item"}
        description="Send a test message or update this registry item."
        footer={
          <>
            <button type="button" className={secondaryButtonClass} onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</button>
            <button type="button" className={primaryButtonClass} onClick={() => void onSave()} disabled={saving}>{saving ? <FluentLoadingIndicator className="size-4 animate-spin" /> : "Save"}</button>
          </>
        }
      >
          <div className="grid gap-3">
            {createMode === "test" ? (
              <>
                <SmsRecipientPhoneInput
                  countryCode={form.country_code || DEFAULT_SMS_DIAL_DIGITS}
                  nationalDigits={form.phone_digits ?? ""}
                  onChange={({ countryCode, nationalDigits }) =>
                    setForm((current) => ({
                      ...current,
                      country_code: countryCode,
                      phone_digits: nationalDigits,
                    }))
                  }
                />
                <label className="grid gap-1.5 text-sm"><span className="font-medium">Message</span><Textarea className={textareaClass} value={form.message ?? ""} onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))} /></label>
              </>
            ) : (
              <>
                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Enabled</span>
                  <FluentSelect
                    ariaLabel="Enabled"
                    value={form.is_enabled ?? "true"}
                    onChange={(value) => setForm((current) => ({ ...current, is_enabled: value }))}
                    options={[
                      { value: "true", label: "Enabled" },
                      { value: "false", label: "Disabled" },
                    ]}
                  />
                </label>
                <label className="grid gap-1.5 text-sm"><span className="font-medium">Template</span><Textarea className={textareaClass} value={form.sms_template ?? ""} onChange={(event) => setForm((current) => ({ ...current, sms_template: event.target.value }))} /></label>
                <label className="grid gap-1.5 text-sm"><span className="font-medium">Description</span><Textarea className={textareaClass} value={form.description ?? ""} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
              </>
            )}
            {formError ? <p className="text-sm text-rose-600">{formError}</p> : null}
          </div>
      </AppDrawer>
    </PageShell>
  )
}
