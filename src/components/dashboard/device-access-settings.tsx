"use client"

import { ManageEmployeeAccessButton } from "./manage-employee-access"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { FluentSelect } from "@/components/ui/fluent-select"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { Input } from "@/components/ui/input"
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
} from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { DeviceDoorEditor } from "./access-control-management-view"
import { deviceRecordText } from "./device-activity"
import { DEVICE_RECORD_PAGE_SIZE, DeviceRecordTable, useDeviceRecords } from "./device-record-table"

type Allows = (permission: string) => boolean
type SharedResource = "organizations" | "schedule-templates" | "week-plans"
const sharedResources = {
  organizations: {
    label: "Organizations",
    permission: "access_organizations",
    push: syncAccessOrganizationToDevice,
  },
  "schedule-templates": {
    label: "Schedule templates",
    permission: "access_schedule_templates",
    push: syncAccessScheduleTemplateToDevice,
  },
  "week-plans": { label: "Week plans", permission: "access_week_plans", push: syncAccessWeekPlanToDevice },
}

function nameOf(row: AdminRecord) {
  return deviceRecordText(
    row,
    "door_name",
    "group_name",
    "template_name",
    "week_plan_name",
    "plan_name",
    "organization_name",
    "name",
  )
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
  const [search, setSearch] = useState("")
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
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm">
        Search {label.toLowerCase()}
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            records.setPage(1)
            onChange("")
          }}
        />
      </label>
      <FluentSelect
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={[
          { value: "", label: records.loading ? "Loading…" : `Select ${label.toLowerCase()}` },
          ...records.rows.map((row) => ({ value: String(row.id), label: nameOf(row) })),
        ]}
      />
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
  allows,
  hikvision,
  active,
  onChanged,
}: {
  deviceId: string
  allows: Allows
  hikvision: boolean
  active: boolean
  onChanged: () => void
}) {
  const shared = (Object.keys(sharedResources) as SharedResource[]).filter((key) =>
    allows(`${sharedResources[key].permission}:read`),
  )
  const [deploying, setDeploying] = useState<SharedResource | null>(null)
  return (
    <div className="space-y-6">
      {allows("access_doors:read") && (
        <DeviceDoors deviceId={deviceId} allows={allows} live={hikvision && active} />
      )}
      {allows("access_groups:read") && (
        <DeviceGroups deviceId={deviceId} allows={allows} onChanged={onChanged} />
      )}
      {shared.length > 0 && (
        <section className="space-y-2 border-t border-border pt-4">
          <h2 className="text-sm font-semibold">Shared configuration</h2>
          <div className="flex flex-wrap gap-2">
            {shared.map((key) => (
              <Button key={key} size="sm" variant="outline" onClick={() => setDeploying(key)}>
                {sharedResources[key].label}
              </Button>
            ))}
          </div>
        </section>
      )}
      {deploying && (
        <SharedConfiguration
          key={deploying}
          deviceId={deviceId}
          resource={deploying}
          allows={allows}
          live={hikvision && active}
          close={() => setDeploying(null)}
        />
      )}
    </div>
  )
}

function DeviceDoors({ deviceId, allows, live }: { deviceId: string; allows: Allows; live: boolean }) {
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
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Doors</h2>
        {allows("access_doors:create") && (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            Add door
          </Button>
        )}
      </div>
      <DeviceRecordTable
        label="Doors"
        records={records}
        rowKey={(row) => String(row.id)}
        columns={[
          { label: "Door", render: nameOf },
          { label: "Number", render: (row) => deviceRecordText(row, "door_no") },
          { label: "Sync status", render: (row) => deviceRecordText(row, "sync_status") },
          {
            label: "Actions",
            render: (row) => (
              <div className="flex flex-wrap gap-2">
                <ManageEmployeeAccessButton entry={{ door: { id: Number(row.id), label: nameOf(row) }, device: { id: Number(deviceId), label: deviceRecordText(row, "device_name") || `Reader ${deviceId}` } }} label="Manage door access" />
                <Button size="sm" variant="ghost" onClick={() => setSelected(row)}>Manage door</Button>
              </div>
            ),
          },
        ]}
      />
      {selected && (
        <DoorActions
          door={selected}
          deviceId={deviceId}
          allows={allows}
          live={live}
          close={() => setSelected(null)}
          edit={() => {
            setEditing(selected)
            setSelected(null)
          }}
          refresh={records.refresh}
        />
      )}
      {editing && (
        <DeviceDoorEditor
          deviceId={deviceId}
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
  allows,
  live,
  close,
  edit,
  refresh,
}: {
  door: AdminRecord
  deviceId: string
  allows: Allows
  live: boolean
  close: () => void
  edit: () => void
  refresh: () => void
}) {
  const [configuration, setConfiguration] = useState<AdminRecord | null>(null)
  const action = useDeviceAction(refresh)
  const id = String(door.id)
  async function confirm(label: string, operation: (token: string) => Promise<unknown>, message: string) {
    if (await fluentConfirm(`${label} for ${nameOf(door)}?`, { title: label, confirmLabel: label }))
      await action.run(operation, message)
  }
  return (
    <AppDrawer
      open
      busy={action.busy}
      onOpenChange={(open) => {
        if (!open && !action.busy) close()
      }}
      title={nameOf(door)}
      description={`Door ${deviceRecordText(door, "door_no")}`}
    >
      <div className="space-y-4">
        {action.feedback}
        <div className="flex flex-wrap gap-2">
          {allows("access_doors:update") && (
            <Button variant="outline" disabled={action.busy} onClick={edit}>
              Edit door
            </Button>
          )}
          {allows("access_doors:delete") && (
            <Button
              variant="outline"
              disabled={action.busy}
              onClick={() =>
                void confirm(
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
              disabled={action.busy}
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
              disabled={action.busy}
              onClick={() =>
                void confirm(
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
        {live && allows("access_doors:update") && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {doorCommands.map(({ label, command }) => (
              <Button
                key={command}
                variant="outline"
                disabled={action.busy}
                onClick={() =>
                  void confirm(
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
    <section className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Access groups and rules</h2>
        {allows("access_groups:update") && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setSelected("")
              setAssigning(true)
            }}
          >
            Assign group
          </Button>
        )}
      </div>
      <DeviceRecordTable
        label="Assigned access groups"
        records={records}
        rowKey={(row) => String(row.id)}
        columns={[
          { label: "Group", render: nameOf },
          { label: "Status", render: (row) => deviceRecordText(row, "status") },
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
          onOpenChange={(open) => {
            if (!open && !action.busy) setAssigning(false)
          }}
          footer={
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
    </section>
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
      description="Door rules for this device"
    >
      <div className="space-y-4">
        {action.feedback}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {organization && <p className="text-sm">Organization · {nameOf(organization)}</p>}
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

function SharedConfiguration({
  deviceId,
  resource,
  allows,
  live,
  close,
}: {
  deviceId: string
  resource: SharedResource
  allows: Allows
  live: boolean
  close: () => void
}) {
  const definition = sharedResources[resource]
  const [selected, setSelected] = useState("")
  const [record, setRecord] = useState<AdminRecord | null>(null)
  const [version, setVersion] = useState(0)
  const canDeploy = live && allows(`${definition.permission}:update`)
  const action = useDeviceAction()
  return (
    <AppDrawer
      open
      busy={action.busy}
      onOpenChange={(open) => {
        if (!open && !action.busy) close()
      }}
      title={definition.label}
    >
      <div className="space-y-4">
        {action.feedback}
        <RecordPicker
          key={version}
          resource={resource}
          label={definition.label}
          value={selected}
          onChange={(value) => {
            setSelected(value)
            setRecord(null)
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!selected || action.busy}
            onClick={() =>
              void action.run(async (token) =>
                setRecord(await getAccessControlResourceById(token, resource, selected)),
              )
            }
          >
            View configuration
          </Button>
          {canDeploy && (
            <Button
              variant="outline"
              disabled={!selected || action.busy}
              onClick={async () => {
                if (
                  await fluentConfirm("Synchronize the selected configuration to this device?", {
                    title: "Sync to this device",
                    confirmLabel: "Sync",
                  })
                ) {
                  await action.run(async (token) => {
                    const result = (await definition.push(token, selected, {
                      device_id: Number(deviceId),
                    })) as AdminRecord | null
                    const failed =
                      result?.ok === false ||
                      result?.status === "FAILED" ||
                      result?.status === "PARTIAL" ||
                      (Array.isArray(result?.results) &&
                        result.results.some((item) => item?.status === "FAILED"))
                    if (failed)
                      throw new Error(
                        "Synchronization did not complete. Review the device synchronization history.",
                      )
                  }, "Synchronization request completed. Review the device history for the result.")
                }
              }}
            >
              Sync to this device
            </Button>
          )}
          {canDeploy && resource === "organizations" && (
            <Button
              variant="outline"
              disabled={action.busy}
              onClick={() =>
                void action.run(async (token) => {
                  await syncAccessOrganizationsFromDevice(token, deviceId)
                  setSelected("")
                  setRecord(null)
                  setVersion((value) => value + 1)
                }, "Organization import completed.")
              }
            >
              Import from this device
            </Button>
          )}
        </div>
        {record && (
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-muted-foreground">Name</dt>
              <dd>{nameOf(record)}</dd>
            </div>
            {[
              ["Status", "status"],
              ["Template number", "hikvision_template_no"],
              ["Week plan number", "hikvision_week_plan_no"],
              ["Plan number", "hikvision_plan_no"],
              ["Schedule type", "schedule_type"],
              ["Description", "description"],
            ].map(
              ([label, key]) =>
                record[key] != null && (
                  <div key={key}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{deviceRecordText(record, key)}</dd>
                  </div>
                ),
            )}
          </dl>
        )}
        {record && Array.isArray(record.segments) && record.segments.length > 0 && (
          <ul className="divide-y divide-border text-sm">
            {record.segments.map((segment: AdminRecord) => {
              const range = segment.TimeSegment as AdminRecord
              return (
                <li key={`${segment.week}-${segment.id}`} className="flex flex-wrap gap-3 py-2">
                  <span>{deviceRecordText(segment, "week")}</span>
                  <span>
                    {range
                      ? `${deviceRecordText(range, "beginTime")}–${deviceRecordText(range, "endTime")}`
                      : "—"}
                  </span>
                  {segment.enable === false && <span className="text-muted-foreground">Inactive</span>}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </AppDrawer>
  )
}
