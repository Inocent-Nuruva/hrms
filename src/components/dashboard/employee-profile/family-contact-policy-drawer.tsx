"use client"

import * as React from "react"
import { Checkbox } from "@fluentui/react-components"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"
import {
  CONTACT_DESIGNATIONS,
  familyContactRequest,
  type Designation,
  type FamilyContactPolicy,
} from "@/lib/family-contacts"

const minimums = {
  minimum_relatives: "Minimum relatives",
  minimum_next_of_kin: "Minimum next of kin",
  minimum_emergency_contacts: "Minimum emergency contacts",
} as const

const switches = {
  allow_multiple_next_of_kin: "Allow multiple next of kin",
  allow_multiple_emergency_contacts: "Allow multiple emergency contacts",
  require_primary_next_of_kin: "Require a primary next of kin",
  allow_non_relative_emergency_contacts: "Allow non-relative emergency contacts",
  allow_multiple_designations: "Allow multiple designations per person",
  allow_self_service: "Allow employee self-service changes",
  require_hr_approval: "Require HR approval for employee changes",
  include_in_profile_completion: "Include in profile completion",
  maintain_change_history: "Keep detailed change history",
  allow_address: "Collect residential addresses",
} as const

const conditionalFields = {
  address_required_for: "Require residential address for",
  national_id_required_for: "Require national ID for",
  documents_required_for: "Require supporting documentation for",
} as const

const policyPath = "/api/hr/family-contact-policy"

export function FamilyContactPolicyDrawer({
  token,
  onClose,
  onSaved,
  initialPolicy,
}: {
  token: string
  onClose: () => void
  onSaved?: () => void
  initialPolicy?: FamilyContactPolicy
}) {
  const [draft, setDraft] = React.useState(initialPolicy)
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  React.useEffect(() => {
    if (initialPolicy) return
    const controller = new AbortController()
    void familyContactRequest<FamilyContactPolicy>(policyPath, { token, signal: controller.signal })
      .then(setDraft)
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => controller.abort()
  }, [initialPolicy, token])

  async function save() {
    if (!draft) return
    setSaving(true)
    setError("")
    try {
      await familyContactRequest<FamilyContactPolicy>(policyPath, { token, method: "PATCH", body: draft })
      onSaved?.()
      onClose()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the company policy.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppDrawer
      open
      onOpenChange={(open) => !open && onClose()}
      title="Family & Contacts requirements"
      busy={saving}
      description="Set a minimum of zero to make a designation optional."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!draft || saving}>
            Save requirements
          </Button>
        </>
      }
    >
      {draft ? (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(minimums) as Array<keyof typeof minimums>).map((key) => (
              <FormField key={key} label={minimums[key]}>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={String(draft[key])}
                  onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
                />
              </FormField>
            ))}
          </div>
          <div className="grid sm:grid-cols-2">
            {(Object.keys(switches) as Array<keyof typeof switches>).map((key) => (
              <Checkbox
                key={key}
                label={switches[key]}
                checked={draft[key]}
                onChange={(_, data) =>
                  setDraft({
                    ...draft,
                    [key]: data.checked === true,
                    ...(key === "allow_address" && data.checked !== true ? { address_required_for: [] } : {}),
                  })
                }
              />
            ))}
          </div>
          {(Object.keys(conditionalFields) as Array<keyof typeof conditionalFields>).map((key) => (
            <fieldset key={key} disabled={key === "address_required_for" && !draft.allow_address}>
              <legend className="text-sm font-medium">{conditionalFields[key]}</legend>
              <div className="flex flex-wrap">
                {(Object.keys(CONTACT_DESIGNATIONS) as Designation[]).map((role) => (
                  <Checkbox
                    key={role}
                    label={CONTACT_DESIGNATIONS[role]}
                    checked={draft[key].includes(role)}
                    onChange={(_, data) =>
                      setDraft({
                        ...draft,
                        [key]: data.checked ? [...draft[key], role] : draft[key].filter((value) => value !== role),
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      ) : !error ? (
        <UmojaLoader variant="content" compact label="Loading requirements" />
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </AppDrawer>
  )
}
