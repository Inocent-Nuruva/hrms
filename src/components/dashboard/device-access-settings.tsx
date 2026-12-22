"use client"

import { ManageEmployeeAccessButton } from "./manage-employee-access"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Add16Regular, ArrowDownload16Regular } from "@fluentui/react-icons"
import { DoorOpenIcon, LayersIcon, ShieldCheckIcon } from "lucide-react"
import { PageShellBody, PageShellField, PageShellTabs, type PageShellTab } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FluentSearchBox } from "@/components/common/fluent-search-box"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import {
  assignAccessGroupDevices,
  assignAccessGroupDoors,
  commandAccessControlDoor,
  deleteAccessControlResourceById,
  getAccessControlDoorDeviceConfig,
  getAccessControlResourceById,
  listAccessControlResources,
  listAccessGroupDoors,
  removeAccessGroupDevice,
  removeAccessGroupDoor,
  syncAccessControlDoorToDevice,
  syncAccessOrganizationToDevice,
  syncAccessOrganizationsFromDevice,
  syncAccessScheduleTemplateToDevice,
  syncAccessWeekPlanToDevice,
  type AccessControlResourceKey,
  type AccessDoorLiveCommand,
  type AdminRecord,
  type DeviceSetupPreview,
} from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { DeviceDoorConfiguration, DeviceDoorEditor, resolveWeekPlanName } from "./access-control-management-view"
import { deviceRecordText } from "./device-activity"
import { DEVICE_RECORD_PAGE_SIZE, DeviceRecordTable, DeviceStatusTag, useDeviceRecords } from "./device-record-table"
import { WeekPlanSchedule } from "./week-plan-schedule"

type Allows = (permission: string) => boolean
type DoorImport = { run: () => Promise<void>; disabled: boolean; busy: boolean; error?: string }
type SharedResource = "organizations" | "schedule-templates" | "week-plans"
type AccessTab = "doors" | "groups" | SharedResource | "setup"
type SetupReview = { run: () => Promise<void>; loading: boolean; error: string | null; preview: DeviceSetupPreview | null }
const sharedResources = {
  organizations: {
    label: "Organizations",
    permission: "access_organizations",
    push: syncAccessOrganizationToDevice,
    columns: [
      { label: "Organization code", key: "org_code" },
      { label: "Sync status", key: "sync_status" },
    ],
  },
  "schedule-templates": {
    label: "Schedule templates",
    permission: "access_schedule_templates",
    push: syncAccessScheduleTemplateToDevice,
    columns: [
      { label: "Template number", key: "hikvision_template_no" },
      { label: "Week plan number", key: "hikvision_week_plan_no" },
      { label: "Type", key: "schedule_type" },
      { label: "Status", key: "status" },
    ],
  },
  "week-plans": {
    label: "Week plans",
    permission: "access_week_plans",
    push: syncAccessWeekPlanToDevice,
    columns: [
      { label: "Plan number", key: "hikvision_plan_no" },
      { label: "Enabled", key: "enable" },
    ],
  },
}

/** Messages above a flush table line up with the toolbar and rows. */
const feedbackClass = "space-y-1 border-b border-border px-4 py-2 text-sm sm:px-6"

function nameOf(row: AdminRecord) {
  return deviceRecordText(
    row,
    "door_name",
    "group_name",
    "template_name",
    "week_plan_name",
    "plan_name",
    "org_name",
    "organization_name",
    "name",
  )
}

function configurationName(resource: SharedResource, row: AdminRecord) {
  return resource === "week-plans" ? resolveWeekPlanName(row) : nameOf(row)
}

function useDeviceAction(onSuccess?: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  async function run(action: (token: string) => Promise<unknown>, message?: string) {
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setError("Please sign in again.")
      return
    }
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await action(token)
      if (message) setNotice(message)
      onSuccess?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the action.")
    } finally {
      setBusy(false)
    }
  }
  return {
    run,
    busy,
    hasFeedback: Boolean(error || notice),
    feedback: (
      <>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
      </>
    ),
  }
}

function RecordPicker({
  resource,
  label,
  value,
  onChange,
  deviceId,
}: {
  resource: AccessControlResourceKey
  label: string
  value: string
  onChange: (id: string) => void
  deviceId?: string
}) {
  const [typed, setTyped] = useState("")
  const search = useDebouncedValue(typed.trim(), 250)
  // The chosen record's label, kept when a new search or page no longer lists it.
  const [picked, setPicked] = useState<{ value: string; label: string } | null>(null)
  const load = useCallback(
    (token: string, page: number) =>
      listAccessControlResources(token, resource, {
        page,
        limit: DEVICE_RECORD_PAGE_SIZE,
        search,
        device_id: deviceId === undefined ? undefined : Number(deviceId),
      }),
    [resource, search, deviceId],
  )
  const records = useDeviceRecords(load)
  const options = records.rows.map((row) => ({ value: String(row.id), label: nameOf(row) }))
  if (value && picked?.value === value && !options.some((option) => option.value === value)) options.unshift(picked)
  return (
    <div className="grid gap-2">
      <div className="grid gap-0.5">
        <span className="text-xs font-semibold">{label}</span>
        <SearchableSelect
          ariaLabel={label}
          inlineList
          placeholder={records.loading && !typed ? "Loading…" : `Search or select ${label.toLowerCase()}`}
          value={value}
          options={options}
          onSearch={(query) => {
            setTyped(query)
            records.setPage(1)
          }}
          onChange={(next) => {
            setPicked(options.find((option) => option.value === next) ?? null)
            onChange(next)
          }}
        />
      </div>
      {records.error && (
        <p role="alert" className="text-sm text-destructive">
          {records.error}
        </p>
      )}
      {(records.page > 1 || records.hasNext) && (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={records.loading || records.page === 1}
            onClick={() => {
              onChange("")
              records.setPage(records.page - 1)
            }}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={records.loading || !records.hasNext}
            onClick={() => {
              onChange("")
              records.setPage(records.page + 1)
            }}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  )
}

export function DeviceAccessSettings({
  deviceId,
  deviceName,
  allows,
  showDoors,
  doorImport,
  hikvision,
  active,
  onChanged,
  setupReview,
}: {
  deviceId: string
  deviceName: string
  allows: Allows
  showDoors: boolean
  doorImport?: DoorImport
  hikvision: boolean
  active: boolean
  onChanged: () => void
  setupReview?: SetupReview
}) {
  const [selectedTab, setSelectedTab] = useState<AccessTab>("doors")
  const tabs: PageShellTab<AccessTab>[] = []
  if (showDoors) tabs.push({ id: "doors", label: "Doors" })
  if (allows("access_groups:read")) tabs.push({ id: "groups", label: "Access groups" })
  for (const resource of Object.keys(sharedResources) as SharedResource[]) {
    const { label, permission } = sharedResources[resource]
    if (allows(`${permission}:read`)) tabs.push({ id: resource, label })
  }
  if (setupReview) tabs.push({ id: "setup", label: "Setup review" })

  const currentTab = tabs.find((tab) => tab.id === selectedTab)?.id ?? tabs[0]?.id
  if (!currentTab) return null
  const live = hikvision && active

  return (
    <div className="min-w-0">
      <PageShellTabs tabs={tabs} active={currentTab} onChange={setSelectedTab} ariaLabel="Device access control" idPrefix="device-access" dense />
      <PageShellBody idPrefix="device-access" tabId={currentTab} flush>
        {currentTab === "doors" && (
          <DeviceDoors deviceId={deviceId} deviceName={deviceName} allows={allows} live={live} doorImport={doorImport} />
        )}
        {currentTab === "groups" && <DeviceGroups deviceId={deviceId} allows={allows} onChanged={onChanged} />}
        {currentTab === "setup" && setupReview && <DeviceSetupReview {...setupReview} deviceId={deviceId} />}
        {(currentTab === "organizations" || currentTab === "schedule-templates" || currentTab === "week-plans") && (
          <SharedConfigurationTable key={currentTab} deviceId={deviceId} deviceName={deviceName} resource={currentTab} allows={allows} live={live} />
        )}
      </PageShellBody>
    </div>
  )
}

function DeviceDoors({ deviceId, deviceName, allows, live, doorImport }: {
  deviceId: string
  deviceName: string
  allows: Allows
  live: boolean
  doorImport?: DoorImport
}) {
  const load = useCallback(
    (token: string, page: number) =>
      listAccessControlResources(token, "doors", {
        page,
        limit: DEVICE_RECORD_PAGE_SIZE,
        device_id: Number(deviceId),
        sortBy: "door_no",
        sortOrder: "ASC",
      }),
    [deviceId],
  )
  const records = useDeviceRecords(load)
  const [selected, setSelected] = useState<AdminRecord | null>(null)
  const [editing, setEditing] = useState<AdminRecord | "new" | null>(null)
  const selectedDoor = selected && (records.rows.find((row) => row.id === selected.id) ?? selected)
  const canAdd = allows("access_doors:create")

  return (
    <section aria-label="Door inventory">
      {doorImport?.error && <p role="alert" className={`${feedbackClass} text-destructive`}>{doorImport.error}</p>}
      <DeviceRecordTable
        label="Doors"
        records={records}
        rowKey={(row) => String(row.id)}
        flush
        onRowClick={setSelected}
        actions={[
          ...(doorImport
            ? [{
                id: "import",
                label: doorImport.busy ? "Importing doors…" : "Import doors from device",
                icon: <ArrowDownload16Regular />,
                disabled: doorImport.disabled,
                showFrom: "medium" as const,
                onClick: async () => {
                  await doorImport.run()
                  records.refresh()
                },
              }]
            : []),
          ...(canAdd ? [{ id: "add", label: "Add door", icon: <Add16Regular />, primary: true, onClick: () => setEditing("new") }] : []),
        ]}
        columns={[
          { label: "Door", width: 240, render: (row) => <span className="font-medium text-foreground">{nameOf(row)}</span> },
          { label: "Number", width: 90, render: (row) => <span className="tabular-nums">{deviceRecordText(row, "door_no")}</span> },
          { label: "Sync status", width: 130, render: (row) => <DeviceStatusTag value={deviceRecordText(row, "sync_status")} /> },
          {
            label: "Actions",
            width: 280,
            render: (row) => (
              // Stop clicks here, including ones inside the access drawer this
              // button portals out, from reaching the row and opening "Manage door".
              <div className="flex flex-wrap justify-end gap-2" onClick={(event) => event.stopPropagation()}>
                <ManageEmployeeAccessButton entry={{ door: { id: Number(row.id), label: nameOf(row) }, device: { id: Number(deviceId), label: deviceName } }} label="Manage door access" />
                <Button size="sm" variant="ghost" onClick={() => setSelected(row)}>Manage door</Button>
              </div>
            ),
          },
        ]}
      />
      {selectedDoor && (
        <DoorActions
          door={selectedDoor}
          deviceId={deviceId}
          deviceName={deviceName}
          allows={allows}
          live={live}
          close={() => setSelected(null)}
          edit={() => {
            setEditing(selectedDoor)
            setSelected(null)
          }}
          refresh={records.refresh}
        />
      )}
      {editing && (
        <DeviceDoorEditor
          deviceId={deviceId}
          deviceName={deviceName}
          canReadBranches={allows("branches:read")}
          door={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            records.refresh()
          }}
        />
      )}
    </section>
  )
}

const doorCommands: { label: string; command: AccessDoorLiveCommand }[] = [
  { label: "Open door", command: "open" },
  { label: "Close door", command: "close" },
  { label: "Hold open", command: "always-open" },
  { label: "Hold closed", command: "always-close" },
]

function DoorActions({
  door,
  deviceId,
  deviceName,
  allows,
  live,
  close,
  edit,
  refresh,
}: {
  door: AdminRecord
  deviceId: string
  deviceName: string
  allows: Allows
  live: boolean
  close: () => void
  edit: () => void
  refresh: () => void
}) {
  const [configuration, setConfiguration] = useState<AdminRecord | null>(null)
  const [confirmation, setConfirmation] = useState<{
    label: string
    operation: (token: string) => Promise<unknown>
    message: string
  } | null>(null)
  const action = useDeviceAction(refresh)
  const id = String(door.id)
  const busy = action.busy
  function confirm(label: string, operation: (token: string) => Promise<unknown>, message: string) {
    setConfirmation({ label, operation, message })
  }
  return (
    <AppDrawer
      open
      busy={busy}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      title={nameOf(door)}
      icon={<DoorOpenIcon />}
      description={`${deviceName} · Door ${deviceRecordText(door, "door_no", "doorNo")}`}
      footer={<Button variant="outline" disabled={busy} onClick={close}>Close</Button>}
    >
      <div className="space-y-4">
        {action.feedback}
        <DeviceDoorConfiguration door={door} />
        {confirmation && (
          <section aria-label="Confirm door action" className="space-y-2 border-l-2 border-primary py-1 pl-3">
            <p className="text-sm">{confirmation.label} for {nameOf(door)}?</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setConfirmation(null)}>Cancel</Button>
              <Button onClick={() => {
                setConfirmation(null)
                void action.run(confirmation.operation, confirmation.message)
              }}>{confirmation.label}</Button>
            </div>
          </section>
        )}
        <div className="flex flex-wrap gap-2" hidden={confirmation !== null}>
          {allows("access_doors:update") && (
            <Button variant="outline" disabled={busy} onClick={edit}>
              Edit door
            </Button>
          )}
          {allows("access_doors:delete") && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                confirm(
                  "Delete door",
                  async (token) => {
                    await deleteAccessControlResourceById(token, "doors", id, deviceId)
                    close()
                  },
                  "Door deleted.",
                )
              }
            >
              Delete door
            </Button>
          )}
          {live && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void action.run(async (token) =>
                  setConfiguration(await getAccessControlDoorDeviceConfig(token, id, deviceId)),
                )
              }
            >
              Read device configuration
            </Button>
          )}
          {live && allows("access_doors:update") && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                confirm(
                  "Sync door configuration",
                  (token) => syncAccessControlDoorToDevice(token, id, deviceId),
                  "Door synchronization completed.",
                )
              }
            >
              Sync configuration
            </Button>
          )}
        </div>
        {configuration && (
          <pre className="overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs">
            {JSON.stringify(configuration, null, 2)}
          </pre>
        )}
        {live && allows("access_doors:update") && !confirmation && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {doorCommands.map(({ label, command }) => (
              <Button
                key={command}
                variant="outline"
                disabled={busy}
                onClick={() =>
                  confirm(
                    label,
                    (token) => commandAccessControlDoor(token, id, command, deviceId),
                    "Door command completed.",
                  )
                }
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </AppDrawer>
  )
}

function DeviceGroups({
  deviceId,
  allows,
  onChanged,
}: {
  deviceId: string
  allows: Allows
  onChanged: () => void
}) {
  const load = useCallback(
    (token: string, page: number) =>
      listAccessControlResources(token, "groups", {
        page,
        limit: DEVICE_RECORD_PAGE_SIZE,
        device_id: Number(deviceId),
      }),
    [deviceId],
  )
  const records = useDeviceRecords(load)
  const [group, setGroup] = useState<AdminRecord | null>(null)
  const [assigning, setAssigning] = useState(false)
  const [selected, setSelected] = useState("")
  const action = useDeviceAction(() => {
    records.refresh()
    onChanged()
  })
  return (
    <div>
      <DeviceRecordTable
        label="Assigned access groups"
        records={records}
        rowKey={(row) => String(row.id)}
        flush
        actions={
          allows("access_groups:update")
            ? [{
                id: "assign",
                label: "Assign group",
                icon: <Add16Regular />,
                primary: true,
                onClick: () => {
                  setSelected("")
                  setAssigning(true)
                },
              }]
            : []
        }
        columns={[
          { label: "Group", width: 260, render: (row) => <span className="font-medium text-foreground">{nameOf(row)}</span> },
          { label: "Status", width: 130, render: (row) => <DeviceStatusTag value={deviceRecordText(row, "status")} /> },
          {
            label: "Actions",
            render: (row) => (
              <Button variant="ghost" size="sm" onClick={() => setGroup(row)}>
                View rules
              </Button>
            ),
          },
        ]}
      />
      {assigning && (
        <AppDrawer
          open
          busy={action.busy}
          title="Assign access group"
          icon={<ShieldCheckIcon />}
          size="sm"
          onOpenChange={(open) => {
            if (!open && !action.busy) setAssigning(false)
          }}
          footer={
            <>
            <Button variant="outline" disabled={action.busy} onClick={() => setAssigning(false)}>
              Cancel
            </Button>
            <Button
              disabled={!selected || action.busy}
              onClick={() =>
                void action.run(async (token) => {
                  await assignAccessGroupDevices(token, selected, [deviceId])
                  setAssigning(false)
                })
              }
            >
              Assign group
            </Button>
            </>
          }
        >
          <div className="space-y-3">
            {action.feedback}
            <RecordPicker resource="groups" label="Access group" value={selected} onChange={setSelected} />
          </div>
        </AppDrawer>
      )}
      {group && (
        <GroupRules
          deviceId={deviceId}
          group={group}
          allows={allows}
          close={() => setGroup(null)}
          onChanged={() => {
            records.refresh()
            onChanged()
          }}
        />
      )}
    </div>
  )
}

function GroupRules({
  deviceId,
  group,
  allows,
  close,
  onChanged,
}: {
  deviceId: string
  group: AdminRecord
  allows: Allows
  close: () => void
  onChanged: () => void
}) {
  const [rules, setRules] = useState<AdminRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [version, setVersion] = useState(0)
  const [add, setAdd] = useState(false)
  const [door, setDoor] = useState("")
  const [template, setTemplate] = useState("")
  const [organization, setOrganization] = useState<AdminRecord | null>(null)
  const groupId = String(group.id)
  const organizationId = Number(group.organization_id)
  const canReadTemplates = allows("access_schedule_templates:read")
  const canReadPlans = allows("access_week_plans:read")
  const canReadOrganization = allows("access_organizations:read")
  const action = useDeviceAction(() => {
    setVersion((value) => value + 1)
    onChanged()
  })

  useEffect(() => {
    let current = true
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setError("Please sign in again.")
      setLoading(false)
      return
    }
    setLoading(true)
    setError("")
    void listAccessGroupDoors(token, groupId, deviceId)
      .then(async (rows) => {
        const scoped = rows.filter((row) => row.device_id === null || String(row.device_id) === deviceId)
        const ids = [...new Set(scoped.map((row) => Number(row.schedule_template_id)).filter((id) => id > 0))]
        const templates = canReadTemplates
          ? await Promise.allSettled(
              ids.map((id) => getAccessControlResourceById(token, "schedule-templates", id)),
            )
          : []
        const templateById = new Map(
          templates.flatMap((result, index) =>
            result.status === "fulfilled" && result.value ? [[ids[index], result.value] as const] : [],
          ),
        )
        const planIds = [
          ...new Set(
            [...templateById.values()].map((row) => Number(row.week_plan_id)).filter((id) => id > 0),
          ),
        ]
        const plans = canReadPlans
          ? await Promise.allSettled(
              planIds.map((id) => getAccessControlResourceById(token, "week-plans", id)),
            )
          : []
        const planById = new Map(
          plans.flatMap((result, index) =>
            result.status === "fulfilled" && result.value
              ? [[planIds[index], nameOf(result.value)] as const]
              : [],
          ),
        )
        if (current)
          setRules(
            scoped.map((row) => {
              const schedule = templateById.get(Number(row.schedule_template_id))
              return {
                ...row,
                template_name: schedule ? nameOf(schedule) : null,
                week_plan_name: planById.get(Number(schedule?.week_plan_id)),
              }
            }),
          )
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : "Could not load access rules.")
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    if (organizationId > 0 && canReadOrganization)
      void getAccessControlResourceById(token, "organizations", organizationId)
        .then((row) => {
          if (current) setOrganization(row)
        })
        .catch(() => undefined)
    return () => {
      current = false
    }
  }, [deviceId, groupId, organizationId, canReadOrganization, canReadPlans, canReadTemplates, version])

  return (
    <AppDrawer
      open
      busy={action.busy}
      onOpenChange={(open) => {
        if (!open && !action.busy) close()
      }}
      title={nameOf(group)}
      icon={<ShieldCheckIcon />}
      description={organization ? `Door rules for this device · ${nameOf(organization)}` : "Door rules for this device"}
      footer={<Button variant="outline" disabled={action.busy} onClick={close}>Close</Button>}
    >
      <div className="space-y-4">
        {action.feedback}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {loading ? (
          <p role="status" className="text-sm">
            Loading rules…
          </p>
        ) : rules.length ? (
          <ul className="divide-y divide-border">
            {rules.map((rule) => (
              <li
                key={String(rule.id)}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <div>
                  Door {deviceRecordText(rule, "door_no")} ·{" "}
                  {deviceRecordText(rule, "template_name", "hikvision_template_no")}
                  {Boolean(rule.week_plan_name) && (
                    <div className="text-muted-foreground">Week plan · {String(rule.week_plan_name)}</div>
                  )}
                </div>
                {rule.device_id === null && <span className="text-muted-foreground">Shared rule</span>}
                {String(rule.device_id) === deviceId && allows("access_groups:update") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={action.busy}
                    onClick={async () => {
                      if (
                        await fluentConfirm("Remove this door rule from the group?", {
                          title: "Remove rule",
                          confirmLabel: "Remove rule",
                        })
                      ) {
                        await action.run(
                          (token) => removeAccessGroupDoor(token, groupId, String(rule.door_id), deviceId),
                          "Rule removed.",
                        )
                      }
                    }}
                  >
                    Remove rule
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          !error && <p className="text-sm text-muted-foreground">No door rules for this device.</p>
        )}
        {allows("access_groups:update") && (
          <div className="space-y-3 border-t border-border pt-3">
            {allows("access_doors:read") &&
              canReadTemplates &&
              (add ? (
                <>
                  <RecordPicker
                    resource="doors"
                    deviceId={deviceId}
                    label="Door"
                    value={door}
                    onChange={setDoor}
                  />
                  <RecordPicker
                    resource="schedule-templates"
                    deviceId={deviceId}
                    label="Schedule template"
                    value={template}
                    onChange={setTemplate}
                  />
                  <Button
                    disabled={!door || !template || action.busy}
                    onClick={() =>
                      void action.run(async (token) => {
                        await assignAccessGroupDoors(token, groupId, [
                          { door_id: door, schedule_template_id: template, device_id: deviceId },
                        ])
                        setAdd(false)
                        setDoor("")
                        setTemplate("")
                      }, "Door rule saved.")
                    }
                  >
                    Save rule
                  </Button>
                </>
              ) : (
                <Button variant="outline" onClick={() => setAdd(true)}>
                  Add or update door rule
                </Button>
              ))}
            {!loading && !error && !rules.some((rule) => String(rule.device_id) === deviceId) && (
              <Button
                variant="outline"
                disabled={action.busy}
                onClick={async () => {
                  if (
                    await fluentConfirm("Remove this device from the access group?", {
                      title: "Remove group assignment",
                      confirmLabel: "Remove assignment",
                    })
                  ) {
                    await action.run(async (token) => {
                      await removeAccessGroupDevice(token, groupId, deviceId)
                      close()
                    })
                  }
                }}
              >
                Remove group assignment
              </Button>
            )}
          </div>
        )}
        <Link
          className="inline-block text-sm text-primary underline"
          href={`/dashboard/access-control/groups/${groupId}`}
        >
          Manage shared group
        </Link>
      </div>
    </AppDrawer>
  )
}

function SharedConfigurationTable({
  deviceId,
  deviceName,
  resource,
  allows,
  live,
}: {
  deviceId: string
  deviceName: string
  resource: SharedResource
  allows: Allows
  live: boolean
}) {
  const definition = sharedResources[resource]
  const [search, setSearch] = useState("")
  const [scope, setScope] = useState("device")
  const [selected, setSelected] = useState<AdminRecord | null>(null)
  const scoped = resource !== "organizations" && scope === "device"
  const load = useCallback(
    (token: string, page: number) =>
      listAccessControlResources(token, resource, {
        page,
        limit: DEVICE_RECORD_PAGE_SIZE,
        search: search.trim() || undefined,
        device_id: scoped ? Number(deviceId) : undefined,
      }),
    [resource, search, scoped, deviceId],
  )
  const records = useDeviceRecords(load)
  const canDeploy = live && allows(`${definition.permission}:update`)
  const importAction = useDeviceAction(records.refresh)
  const changeScope = (value: string) => {
    setScope(value)
    records.setPage(1)
  }

  return (
    <div>
      {importAction.hasFeedback && <div className={feedbackClass}>{importAction.feedback}</div>}
      <DeviceRecordTable
        label={definition.label}
        records={records}
        rowKey={(row) => String(row.id)}
        flush
        search={
          <FluentSearchBox
            size="small"
            className="w-full !max-w-none"
            aria-label={`Search ${definition.label.toLowerCase()}`}
            placeholder={`Search ${definition.label.toLowerCase()}…`}
            value={search}
            onChange={(_event, data) => {
              setSearch(data.value)
              records.setPage(1)
            }}
          />
        }
        filters={
          resource !== "organizations" ? (
            <PageShellField label="Configuration scope">
              <FluentSelect
                ariaLabel="Configuration scope"
                size="small"
                value={scope}
                options={[
                  { value: "device", label: "This device" },
                  { value: "company", label: "Company catalog" },
                ]}
                onChange={changeScope}
              />
            </PageShellField>
          ) : undefined
        }
        activeFilters={
          resource !== "organizations" && scope === "company"
            ? [{ key: "scope", label: "Scope: Company catalog", clear: () => changeScope("device") }]
            : []
        }
        actions={
          resource === "organizations" && canDeploy
            ? [{
                id: "import",
                label: importAction.busy ? "Importing…" : "Import from this device",
                icon: <ArrowDownload16Regular />,
                disabled: importAction.busy,
                showFrom: "medium" as const,
                onClick: () =>
                  void importAction.run(
                    (token) => syncAccessOrganizationsFromDevice(token, deviceId),
                    "Organization import completed.",
                  ),
              }]
            : []
        }
        columns={[
          { label: "Name", width: 220, render: (row) => <span className="font-medium text-foreground">{configurationName(resource, row)}</span> },
          ...definition.columns.map(({ label, key }) => ({
            label, render: (row: AdminRecord) => key === "sync_status" || key === "status"
              ? <DeviceStatusTag value={deviceRecordText(row, key)} />
              : deviceRecordText(row, key),
          })),
          ...(resource !== "organizations" && scope === "company" ? [{
            label: "Device",
            render: (row: AdminRecord) => {
              const assignedDevice = deviceRecordText(row, "device_id", "deviceId")
              if (assignedDevice === "—") return assignedDevice
              return assignedDevice === deviceId ? deviceName : `Device ${assignedDevice}`
            },
          }] : []),
          {
            label: "Actions",
            render: (row) => (
              <Button variant="ghost" size="sm" onClick={() => setSelected(row)}>View configuration</Button>
            ),
          },
        ]}
      />
      {selected && (
        <SharedConfigurationDetails
          key={String(selected.id)}
          resource={resource}
          row={selected}
          deviceId={deviceId}
          deviceName={deviceName}
          canDeploy={canDeploy}
          close={() => setSelected(null)}
          refresh={records.refresh}
        />
      )}
    </div>
  )
}

function SharedConfigurationDetails({
  resource,
  row,
  deviceId,
  deviceName,
  canDeploy,
  close,
  refresh,
}: {
  resource: SharedResource
  row: AdminRecord
  deviceId: string
  deviceName: string
  canDeploy: boolean
  close: () => void
  refresh: () => void
}) {
  const definition = sharedResources[resource]
  const recordId = String(row.id)
  const [record, setRecord] = useState<AdminRecord | null>(null)
  const [loadError, setLoadError] = useState("")
  const [confirming, setConfirming] = useState(false)
  const action = useDeviceAction(refresh)

  useEffect(() => {
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setLoadError("Please sign in again.")
      return
    }
    let current = true
    void getAccessControlResourceById(token, resource, recordId)
      .then((details) => {
        if (!current) return
        if (details) setRecord(details)
        else setLoadError("Configuration could not be found.")
      })
      .catch((cause: unknown) => {
        if (current) setLoadError(cause instanceof Error ? cause.message : "Could not load configuration.")
      })
    return () => { current = false }
  }, [resource, recordId])

  function sync() {
    setConfirming(false)
    void action.run(async (token) => {
      const result = (await definition.push(token, recordId, { device_id: Number(deviceId) })) as AdminRecord | null
      const failed =
        result?.ok === false ||
        result?.status === "FAILED" ||
        result?.status === "PARTIAL" ||
        (Array.isArray(result?.results) && result.results.some((item) => item?.status === "FAILED"))
      if (failed) throw new Error("Synchronization did not complete. Review the device synchronization history.")
    }, "Synchronization request completed. Review the device history for the result.")
  }

  return (
    <AppDrawer
      open
      busy={action.busy}
      onOpenChange={(open) => { if (!open) close() }}
      title={configurationName(resource, record ?? row)}
      icon={<LayersIcon />}
      footer={<Button variant="outline" disabled={action.busy} onClick={close}>Close</Button>}
    >
      <div className="space-y-4 text-sm">
        {action.feedback}
        {loadError ? <p role="alert" className="text-destructive">{loadError}</p> : !record ? (
          <p role="status" className="text-muted-foreground">Loading configuration…</p>
        ) : (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              {[...definition.columns, { label: "Description", key: "description" }].map(({ label, key }) =>
                record[key] != null && (
                  <div key={key} className="min-w-0">
                    <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 break-words">
                      {key === "sync_status" || key === "status" ? <DeviceStatusTag value={deviceRecordText(record, key)} /> : deviceRecordText(record, key)}
                    </dd>
                  </div>
                ),
              )}
            </dl>
            {resource === "week-plans" && <WeekPlanSchedule segments={record.segments} enabled={record.enable} />}
            {canDeploy && (
              confirming ? (
                <section aria-label="Confirm synchronization" className="space-y-2 border-l-2 border-primary py-1 pl-3">
                  <p>Sync this configuration to {deviceName}?</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
                    <Button onClick={sync}>Sync</Button>
                  </div>
                </section>
              ) : (
                <Button variant="outline" disabled={action.busy} onClick={() => setConfirming(true)}>
                  Sync to this device
                </Button>
              )
            )}
          </>
        )}
      </div>
    </AppDrawer>
  )
}

function DeviceSetupReview({ deviceId, run, loading, error, preview }: SetupReview & { deviceId: string }) {
  const report = String(preview?.device.id) === deviceId ? preview : null
  type Group = DeviceSetupPreview["groups"][number]
  const columns: Column<Group>[] = [
    {
      key: "group",
      label: "Access group",
      defaultWidth: 220,
      sortable: false,
      render: (group) => (
        <Link href={`/dashboard/access-control/groups/${group.id}`} className="font-medium text-primary hover:underline">
          {group.name}
        </Link>
      ),
    },
    {
      key: "readiness",
      label: "Readiness",
      defaultWidth: 170,
      sortable: false,
      render: (group) => <DeviceStatusTag value={group.ready ? "Ready for group sync" : "Needs review"} />,
    },
    {
      key: "employees",
      label: "Employees",
      defaultWidth: 100,
      sortable: false,
      numeric: true,
      render: (group) => <span className="tabular-nums">{group.included_employee_count}</span>,
    },
    {
      key: "issues",
      label: "Issues",
      defaultWidth: 320,
      sortable: false,
      render: (group) =>
        group.issues.length > 0 ? (
          <ul className="space-y-1 py-1">
            {group.issues.map((issue, index) => (
              <li key={index} className={issue.severity === "error" ? "text-destructive" : "text-muted-foreground"}>
                {issue.message}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ]
  return (
    <div className="text-sm">
      {error && <p role="alert" className={`${feedbackClass} text-destructive`}>{error}</p>}
      <PageShellToolbar
        summary={report ? `Connection ${report.device.health.status} · ${report.included_employee_count} employees included` : undefined}
        actions={[{ id: "review", label: loading ? "Reviewing…" : "Review setup", disabled: loading, primary: true, onClick: () => void run() }]}
      />
      <ResizableTable<Group>
        title="Setup review"
        data={report?.groups ?? []}
        columns={columns}
        getRowId={(group) => String(group.id)}
        loading={loading}
        itemsPerPage={50}
        storageKey="device-records:setup-review"
        compact
        modern
        fluent
        wrapCells
        showSort={false}
        showExport={false}
        emptyContent={
          report ? "No access groups are linked to this device." : "Run a setup review to check group readiness."
        }
        showToolbar={false}
        pinFirstColumn
        className="[&>div:last-child]:mb-2"
        frameClassName="rounded-none border-0 shadow-none"
      />
      {report && report.notes.length > 0 && (
        <ul className="space-y-1 border-t border-border px-4 py-3 text-muted-foreground sm:px-6">
          {report.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  )
}
