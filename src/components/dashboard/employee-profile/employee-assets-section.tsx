"use client"

import * as React from "react"
import { Badge, Button, Card, Field, Input, Text } from "@fluentui/react-components"
import { AppDrawer } from "@/components/ui/app-drawer"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FluentSelect } from "@/components/ui/fluent-select"
import { createEmployeeAsset, listEmployeeAssets, type AdminRecord } from "@/lib/admin-api"

const assetTypes = [
  { value: "laptop", label: "Laptop" },
  { value: "phone", label: "Phone" },
  { value: "sim_card", label: "SIM card" },
  { value: "id_card", label: "ID card" },
  { value: "access_card", label: "Access card" },
  { value: "keys", label: "Keys" },
  { value: "vehicle", label: "Vehicle" },
  { value: "other", label: "Other" },
]

const asText = (value: unknown) => typeof value === "string" ? value : value == null ? "" : String(value)

export function EmployeeAssetsSection({ employeeId, token, canRegister }: {
  employeeId: number
  token: string | null
  canRegister: boolean
}) {
  const [assets, setAssets] = React.useState<AdminRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState("")
  const [open, setOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [assetType, setAssetType] = React.useState("")
  const [label, setLabel] = React.useState("")
  const [identifier, setIdentifier] = React.useState("")
  const [condition, setCondition] = React.useState("")
  const [formError, setFormError] = React.useState("")

  const refresh = React.useCallback(async () => {
    if (!token) { setError("Sign in to view issued assets."); setLoading(false); return }
    setLoading(true)
    try {
      setAssets(await listEmployeeAssets(token, employeeId))
      setError("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load issued assets.")
    } finally {
      setLoading(false)
    }
  }, [employeeId, token])

  React.useEffect(() => { void refresh() }, [refresh])

  function requestClose() {
    if (saving) return
    if (!assetType && !label && !identifier && !condition) { setOpen(false); return }
    void fluentConfirm("Discard the asset registration details?", {
      title: "Discard changes?",
      confirmLabel: "Discard",
      cancelLabel: "Keep editing",
    }).then((confirmed) => { if (confirmed) setOpen(false) })
  }

  async function register() {
    if (!token || !canRegister || saving) return
    if (!assetType || !label.trim()) { setFormError("Asset type and name are required."); return }
    setSaving(true)
    setFormError("")
    try {
      await createEmployeeAsset(token, employeeId, {
        asset_type: assetType,
        asset_label: label.trim(),
        asset_identifier: identifier.trim() || undefined,
        condition_at_issue: condition.trim() || undefined,
      })
      setOpen(false)
      setAssetType("")
      setLabel("")
      setIdentifier("")
      setCondition("")
      await refresh()
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Could not register the asset.")
    } finally {
      setSaving(false)
    }
  }

  return <section className="space-y-4" aria-label="Issued assets">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <Text as="h2" size={500} weight="semibold">Issued Assets</Text>
        <p className="text-sm text-muted-foreground">Items recorded for this employee, including onboarding handovers and offboarding returns.</p>
      </div>
      {canRegister ? <Button appearance="primary" onClick={() => setOpen(true)}>Register issued asset</Button> : null}
    </div>
    {error ? <Card><Text role="alert">{error}</Text><Button onClick={() => void refresh()}>Retry</Button></Card> : null}
    {loading ? <Text role="status">Loading issued assets…</Text> : null}
    {!loading && !error && assets.length === 0 ? <Card><Text>No assets have been registered for this employee.</Text></Card> : null}
    {!loading && !error && assets.length > 0 ? <div className="grid gap-3 sm:grid-cols-2">
      {assets.map((asset) => <Card key={asText(asset.id)}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <Text weight="semibold">{asText(asset.asset_label)}</Text>
            <p className="text-sm text-muted-foreground">{asText(asset.asset_type).replaceAll("_", " ")} · Asset #{asText(asset.id)}</p>
          </div>
          <Badge appearance="tint" color={asset.status === "ACTIVE" ? "success" : "informative"}>{asText(asset.status)}</Badge>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div><dt className="text-muted-foreground">Issued</dt><dd>{asText(asset.issued_at) || "—"}</dd></div>
          <div><dt className="text-muted-foreground">Tag / serial</dt><dd>{asText(asset.asset_identifier) || "—"}</dd></div>
          <div className="col-span-2"><dt className="text-muted-foreground">Condition at issue</dt><dd>{asText(asset.condition_at_issue) || "—"}</dd></div>
        </dl>
      </Card>)}
    </div> : null}
    <AppDrawer open={open} onOpenChange={setOpen} title="Register issued asset" description="Record an item already handed to this employee. Onboarding asset tasks register their items automatically." size="sm" busy={saving} dirty={Boolean(assetType || label || identifier || condition)} footer={<>
      <Button disabled={saving} onClick={requestClose}>Cancel</Button>
      <Button appearance="primary" disabled={saving} onClick={() => void register()}>{saving ? "Saving…" : "Register asset"}</Button>
    </>}>
      <div className="grid gap-4">
        <FluentSelect label="Asset type *" value={assetType} onChange={setAssetType} options={assetTypes} placeholder="Select asset type" disabled={saving} />
        <Field label="Asset name" required><Input value={label} onChange={(_event, data) => setLabel(data.value)} maxLength={180} disabled={saving} /></Field>
        <Field label="Asset tag or serial number" hint="Optional; must be unique within the company."><Input value={identifier} onChange={(_event, data) => setIdentifier(data.value)} maxLength={120} disabled={saving} /></Field>
        <Field label="Condition when issued"><Input value={condition} onChange={(_event, data) => setCondition(data.value)} maxLength={50} disabled={saving} /></Field>
        {formError ? <Text role="alert">{formError}</Text> : null}
      </div>
    </AppDrawer>
  </section>
}
