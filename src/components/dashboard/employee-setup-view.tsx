"use client"

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { getEmployeeNumbering, updateEmployeeNumbering } from "@/lib/admin-api"
import { getSessionSnapshot, subscribeSession } from "@/lib/auth-session-store"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { employeeNumberPrefixPattern, formatEmployeeNumber } from "@/lib/employee-number-format"
import { readStoredSessionTokens } from "@/lib/session-client"

export function EmployeeSetupView() {
  const companyId = useSyncExternalStore(subscribeSession, () => getSessionSnapshot().companyId, () => null)
  return <EmployeeNumberPrefixForm key={companyId} />
}

function EmployeeNumberPrefixForm() {
  const actor = useDashboardActor()
  const canEdit = canPerformPermission(actor.companyWidePermissionLabels ?? actor.permissionLabels, "employee_numbering:update")
  const [savedPrefix, setSavedPrefix] = useState("")
  const [prefix, setPrefix] = useState("")
  const [next, setNext] = useState("1")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")

  useEffect(() => {
    let active = true
    getEmployeeNumbering(readStoredSessionTokens().accessToken)
      .then((settings) => {
        if (!active) return
        const configured = typeof settings?.prefix === "string" ? settings.prefix : ""
        setSavedPrefix(configured)
        setPrefix(configured)
        setNext(String(settings?.next_number ?? 1))
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Unable to load employee numbering.")
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canEdit || saving || !employeeNumberPrefixPattern.test(prefix)) return
    setError("")
    setStatus("")
    setSaving(true)
    try {
      const settings = await updateEmployeeNumbering(readStoredSessionTokens().accessToken, { prefix })
      setSavedPrefix(prefix)
      setNext(String(settings?.next_number ?? next))
      setStatus("Employee number prefix saved.")
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save the employee number prefix.")
    } finally {
      setSaving(false)
    }
  }

  const preview = formatEmployeeNumber(prefix, next)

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
          onChange={(event) => setPrefix(event.target.value.replace(/[a-z]/g, (letter) => letter.toUpperCase()))}
        />
        <p className="text-sm text-muted-foreground" id="employee-number-prefix-help">
          Enter 2–20 letters or digits. A change applies to new employees and keeps the company sequence.
        </p>
      </div>
      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">Next employee number preview</p>
        <p aria-live="polite" className="font-mono font-medium tabular-nums">
          {loading ? "Loading…" : preview ?? "Set a valid prefix to see the preview."}
        </p>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {status ? <p role="status" className="text-sm">{status}</p> : null}
      {canEdit ? <Button type="submit" disabled={loading || saving || !preview || prefix === savedPrefix}>
        {saving ? "Saving…" : "Save prefix"}
      </Button> : null}
    </form>
  )
}
