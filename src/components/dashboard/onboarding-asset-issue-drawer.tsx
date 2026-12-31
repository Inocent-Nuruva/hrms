"use client"

import * as React from "react"
import { Button, Field, Input, Text } from "@fluentui/react-components"
import { AppDrawer } from "@/components/ui/app-drawer"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { FluentSelect } from "@/components/ui/fluent-select"

export type OnboardingAssetIssue = {
  asset_type: string
  asset_identifier?: string
  condition_at_issue?: string
}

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

export function OnboardingAssetIssueDrawer({
  title,
  saving,
  onClose,
  onSubmit,
}: {
  title: string | null
  saving: boolean
  onClose: () => void
  onSubmit: (details: OnboardingAssetIssue) => void
}) {
  const [assetType, setAssetType] = React.useState("")
  const [identifier, setIdentifier] = React.useState("")
  const [condition, setCondition] = React.useState("")
  const [error, setError] = React.useState("")

  const requestClose = () => {
    if (saving) return
    if (!assetType && !identifier && !condition) {
      onClose()
      return
    }
    void fluentConfirm("Discard the asset handover details?", {
      title: "Discard changes?",
      confirmLabel: "Discard",
      cancelLabel: "Keep editing",
    }).then((confirmed) => {
      if (confirmed) onClose()
    })
  }

  return <AppDrawer
    open={title !== null}
    onOpenChange={(open) => { if (!open) onClose() }}
    title="Record asset handover"
    description="Record the item given to the employee. It will appear in the issued asset register and later in their offboarding returns."
    size="sm"
    busy={saving}
    dirty={Boolean(assetType || identifier || condition)}
    footer={<>
      <Button appearance="secondary" disabled={saving} onClick={requestClose}>Cancel</Button>
      <Button appearance="primary" disabled={saving} onClick={() => {
        if (!assetType) { setError("Select an asset type."); return }
        setError("")
        onSubmit({
          asset_type: assetType,
          asset_identifier: identifier.trim() || undefined,
          condition_at_issue: condition.trim() || undefined,
        })
      }}>{saving ? "Recording…" : "Record handover"}</Button>
    </>}
  >
    <div className="grid gap-4">
      <Text weight="semibold">{title}</Text>
      <FluentSelect label="Asset type *" value={assetType} onChange={setAssetType} options={assetTypes} placeholder="Select asset type" disabled={saving} />
      <Field label="Asset tag or serial number" hint="Optional for items without a unique identifier. An identifier can be used only once within the company.">
        <Input value={identifier} onChange={(_event, data) => setIdentifier(data.value)} maxLength={120} disabled={saving} />
      </Field>
      <Field label="Condition when issued" hint="Optional, for example New or Good.">
        <Input value={condition} onChange={(_event, data) => setCondition(data.value)} maxLength={50} disabled={saving} />
      </Field>
      {error ? <Text role="alert" className="text-destructive">{error}</Text> : null}
    </div>
  </AppDrawer>
}
