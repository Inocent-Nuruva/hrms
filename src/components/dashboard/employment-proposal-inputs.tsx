"use client"

import { FluentSelect } from "@/components/ui/fluent-select"
import { EMPLOYMENT_PROPOSAL_FIELDS } from "@/lib/employment-classification"

export function EmploymentProposalInputs({ values, onChange, disabled }: {
  values: Record<string, string | undefined>
  onChange: (key: string, value: string) => void
  disabled?: boolean
}) {
  return EMPLOYMENT_PROPOSAL_FIELDS.map(({ key, label, options }) => (
    <FluentSelect
      key={key}
      label={label}
      value={values[key] ?? ""}
      placeholder="Not specified"
      onChange={(value) => onChange(key, value)}
      disabled={disabled}
      options={[
        { value: "", label: "Not specified" },
        ...Object.entries(options).map(([value, label]) => ({ value, label })),
      ]}
    />
  ))
}
