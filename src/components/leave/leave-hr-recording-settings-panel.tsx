"use client"

import * as React from "react"

import { Switch } from "@/components/ui/switch"
import { showErrorAlert } from "@/lib/error-alert"
import {
  getHrLeaveRecordSettings,
  updateHrLeaveRecordSettings,
  type HrLeaveRecordSettings,
} from "@/lib/leave-engine-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { showSuccessAlert } from "@/lib/success-alert"

const token = () => readStoredSessionTokens().accessToken ?? ""
const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

/** Company administrators decide whether HR may record their own leave. */
export function LeaveHrRecordingSettingsPanel() {
  const [settings, setSettings] = React.useState<HrLeaveRecordSettings | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    let current = true
    getHrLeaveRecordSettings(token())
      .then((result) => {
        if (current) setSettings(result)
      })
      .catch((e: unknown) => {
        if (current) setError(errorText(e, "Could not load the settings."))
      })
    return () => {
      current = false
    }
  }, [])

  async function save(allowOwnLeave: boolean) {
    setSaving(true)
    try {
      setSettings(await updateHrLeaveRecordSettings(token(), allowOwnLeave))
      showSuccessAlert(allowOwnLeave ? "HR can now record their own leave." : "HR can no longer record their own leave.")
    } catch (e) {
      showErrorAlert(errorText(e, "Could not save the setting."))
    } finally {
      setSaving(false)
    }
  }

  if (error)
    return (
      <p role="alert" className="text-sm text-red-700">
        {error}
      </p>
    )
  if (!settings) return <p className="text-sm text-muted-foreground">Loading…</p>

  return (
    <section aria-label="HR recording" className="max-w-3xl rounded-lg border border-border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold">Allow HR to record their own leave</p>
          <p className="text-sm text-muted-foreground">
            For companies with only one HR person. HR can record, activate, edit and cancel their own leave without
            approval. They must give a reason each time, and it is kept in the audit history.
          </p>
        </div>
        <Switch
          checked={settings.allow_own_leave}
          disabled={saving}
          aria-label="Allow HR to record their own leave"
          onCheckedChange={(checked) => void save(checked)}
        />
      </div>
      <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
        {settings.reviewers.length
          ? `Notified when HR does this: ${settings.reviewers.map((reviewer) => reviewer.name).join(", ")}. Nobody is notified about their own leave.`
          : "Nobody will be notified, because no active user can manage this setting company-wide."}
      </p>
    </section>
  )
}
