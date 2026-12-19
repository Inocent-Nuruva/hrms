"use client"

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { getEmployeeNumbering, updateEmployeeNumbering } from "@/lib/admin-api"
import { getSessionSnapshot, subscribeSession } from "@/lib/auth-session-store"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

const prefixPattern = /^[A-Z0-9]{2,20}$/

export function EmployeeSetupView() {
  const companyId = useSyncExternalStore(subscribeSession, () => getSessionSnapshot().companyId, () => null)
  return <EmployeeNumberPrefixForm key={companyId} />
}

function EmployeeNumberPrefixForm() {
  const actor = useDashboardActor()
  const canEdit = canPerformPermission(actor.companyWidePermissionLabels ?? actor.permissionLabels, "employee_numbering:update")
  const [savedPrefix, setSavedPrefix] = useState("")
  const [prefix, setPrefix] = useState("")
  const [savedPreview, setSavedPreview] = useState<string | null>(null)
  const [draftPreview, setDraftPreview] = useState<{ prefix: string; value: string | null } | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const validPrefix = prefixPattern.test(prefix)
  const draftPrefix = canEdit && validPrefix && prefix !== savedPrefix ? prefix : null
  const debouncedPrefix = useDebouncedValue(draftPrefix, 250)

  useEffect(() => {
    let active = true
    getEmployeeNumbering(readStoredSessionTokens().accessToken)
      .then((settings) => {
        if (!active) return
        const configured = typeof settings?.prefix === "string" ? settings.prefix : ""
        setSavedPrefix(configured)
        setPrefix(configured)
        setSavedPreview(typeof settings?.preview === "string" ? settings.preview : null)
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Unable to load employee numbering.")
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (loading || saving || !draftPrefix || debouncedPrefix !== draftPrefix) return
    let active = true
    getEmployeeNumbering(readStoredSessionTokens().accessToken, draftPrefix)
      .then((settings) => {
        if (!active) return
        setDraftPreview({ prefix: draftPrefix, value: typeof settings?.preview === "string" ? settings.preview : null })
      })
      .catch(() => {
        if (active) setDraftPreview({ prefix: draftPrefix, value: null })
      })
    return () => { active = false }
  }, [debouncedPrefix, draftPrefix, loading, saving])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canEdit || saving || !validPrefix || prefix === savedPrefix) return
    setError("")
    setStatus("")
    setSaving(true)
    try {
      const settings = await updateEmployeeNumbering(readStoredSessionTokens().accessToken, { prefix })
      setSavedPrefix(prefix)
      setSavedPreview(typeof settings?.preview === "string" ? settings.preview : null)
      setStatus("Employee number prefix saved.")
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save the employee number prefix.")
    } finally {
      setSaving(false)
    }
  }

  let preview = "Set a valid prefix to see the preview."
  if (loading) {
    preview = "Loading…"
  } else if (validPrefix && prefix === savedPrefix) {
    preview = savedPreview ?? "Preview unavailable."
  } else if (validPrefix && canEdit) {
    preview = draftPreview?.prefix === prefix ? draftPreview.value ?? "Preview unavailable." : "Loading preview…"
  }

  return (
    <form onSubmit={(event) => void save(event)} className="max-w-xl space-y-5 rounded-xl border bg-card p-5">
      <div className="space-y-2">
        <Label htmlFor="employee-number-prefix">Employee Number Prefix</Label>
        <Input
          id="employee-number-prefix"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          required
          minLength={2}
          maxLength={20}
          pattern="[A-Z0-9]{2,20}"
          value={prefix}
          aria-describedby="employee-number-prefix-help"
          disabled={loading || saving || !canEdit}
          onChange={(event) => {
            setPrefix(event.target.value.replace(/[a-z]/g, (letter) => letter.toUpperCase()))
            setDraftPreview(null)
          }}
        />
        <p className="text-sm text-muted-foreground" id="employee-number-prefix-help">
          Enter 2–20 letters or digits. A change applies to new employees and keeps the company sequence.
        </p>
      </div>
      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">Next employee number preview</p>
        <p aria-live="polite" className="font-mono font-medium tabular-nums">
          {preview}
        </p>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {status ? <p role="status" className="text-sm">{status}</p> : null}
      {canEdit ? <Button type="submit" disabled={loading || saving || !validPrefix || prefix === savedPrefix}>
        {saving ? "Saving…" : "Save prefix"}
      </Button> : null}
    </form>
  )
}
