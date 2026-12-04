"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import {
  deleteEmployeeDeviceCard,
  deleteEmployeeDevicePassword,
  listAccessCredentials,
  listEmployeeDeviceCards,
  syncEmployeeDeviceCard,
  type AdminRecord,
} from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { deviceRecordText } from "./device-activity"
import { DEVICE_RECORD_PAGE_SIZE, DeviceRecordTable, useDeviceRecords } from "./device-record-table"

export function DeviceCredentialInventory({ deviceId }: { deviceId: string }) {
  const load = useCallback(
    (token: string, page: number) =>
      listAccessCredentials(token, {
        page,
        limit: DEVICE_RECORD_PAGE_SIZE,
        device_id: Number(deviceId),
      }),
    [deviceId],
  )
  const records = useDeviceRecords(load)
  return (
    <DeviceRecordTable
      label="Device credentials"
      records={records}
      rowKey={(row) => String(row.id)}
      columns={[
        { label: "Employee number", render: (row) => deviceRecordText(row, "employee_no") },
        { label: "Type", render: (row) => deviceRecordText(row, "credential_type") },
        {
          label: "Card or fingerprint slot",
          render: (row) => deviceRecordText(row, "card_no", "fingerprint_id"),
        },
        { label: "Status", render: (row) => deviceRecordText(row, "credential_status") },
        {
          label: "Synchronization",
          render: (row) => deviceRecordText(row, "sync_status", "device_sync_status"),
        },
      ]}
    />
  )
}

export function EmployeeDeviceCards({
  deviceId,
  employeeId,
  canUpdate,
  canDelete,
  canRemovePassword,
}: {
  deviceId: string
  employeeId: number
  canUpdate: boolean
  canDelete: boolean
  canRemovePassword: boolean
}) {
  const [cards, setCards] = useState<AdminRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let current = true
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setError("Please sign in again.")
      setLoading(false)
      return
    }
    setLoading(true)
    void listEmployeeDeviceCards(token, employeeId, deviceId)
      .then((rows) => {
        if (current) setCards(rows)
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : "Could not load the cards.")
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [deviceId, employeeId, version])

  async function run(label: string, action: (token: string) => Promise<unknown>) {
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setError("Please sign in again.")
      return
    }
    if (
      !(await fluentConfirm(`${label} for this employee on the selected device?`, {
        title: label,
        confirmLabel: label,
      }))
    )
      return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await action(token)
      setNotice("Credential operation completed.")
      setVersion((value) => value + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Credential operation failed.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3 border-t border-border pt-4">
      <h3 className="text-sm font-semibold">Saved cards</h3>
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
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading cards…
        </p>
      ) : cards.length ? (
        <ul className="divide-y divide-border">
          {cards.map((card) => {
            const id = String(card.id)
            const syncStatus =
              card.device_sync_status ??
              (String(card.source_device_id) === deviceId ? card.sync_status : null)
            const status =
              typeof syncStatus === "string" ? syncStatus.replaceAll("_", " ") : "Available to sync"
            const canRemove = syncStatus != null && syncStatus !== "DELETED"
            const number = deviceRecordText(card, "card_no", "cardNo")
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {number.length > 4 ? `•••• ${number.slice(-4)}` : number} · {status}
                </span>
                <span className="flex flex-wrap gap-1">
                  {canUpdate && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run("Sync card to this device", (token) =>
                          syncEmployeeDeviceCard(token, employeeId, deviceId, id),
                        )
                      }
                    >
                      Sync to device
                    </Button>
                  )}
                  {canDelete && canRemove && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run("Remove card from device", (token) =>
                          deleteEmployeeDeviceCard(token, employeeId, deviceId, id, true),
                        )
                      }
                    >
                      Remove from device
                    </Button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        !error && <p className="text-sm text-muted-foreground">No saved cards for this assignment.</p>
      )}
      {canRemovePassword && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            void run("Remove PIN or password", (token) =>
              deleteEmployeeDevicePassword(token, employeeId, deviceId),
            )
          }
        >
          Remove PIN or password
        </Button>
      )}
    </section>
  )
}
