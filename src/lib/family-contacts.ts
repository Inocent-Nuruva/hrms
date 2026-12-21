import { adminRequest } from "@/lib/admin-api"

export const CONTACT_DESIGNATIONS = {
  relative: "Relative",
  next_of_kin: "Next of Kin",
  emergency_contact: "Emergency Contact",
} as const

export type Designation = keyof typeof CONTACT_DESIGNATIONS
export type ContactFilter = "all" | Designation

export type FamilyContact = {
  id: number
  full_name: string
  relationship: string
  phone: string | null
  alternative_phone: string | null
  email: string | null
  address: string | null
  occupation: string | null
  gender: string | null
  date_of_birth: string | null
  notes: string | null
  national_id_provided: boolean
  supporting_document_id: number | null
  designations: Designation[]
  is_primary_next_of_kin: boolean
  emergency_priority: number | null
  review_required: boolean
  revision: string
}

export type FamilyContactPolicy = {
  minimum_relatives: number
  minimum_next_of_kin: number
  minimum_emergency_contacts: number
  allow_multiple_next_of_kin: boolean
  allow_multiple_emergency_contacts: boolean
  require_primary_next_of_kin: boolean
  allow_non_relative_emergency_contacts: boolean
  allow_multiple_designations: boolean
  allow_self_service: boolean
  require_hr_approval: boolean
  include_in_profile_completion: boolean
  maintain_change_history: boolean
  allow_address: boolean
  address_required_for: Designation[]
  national_id_required_for: Designation[]
  documents_required_for: Designation[]
}

export type ContactChange = {
  id: number
  record_id: number | null
  action: "CREATE" | "UPDATE" | "DELETE" | "ROLLBACK"
  status: "PENDING_HR" | "APPLIED" | "REJECTED" | "CANCELLED"
  reason: string | null
  review_comment: string | null
  created_at: string
  reviewed_at: string | null
  can_roll_back: boolean
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
}

export type ContactRequirements = {
  complete: boolean
  include_in_profile_completion?: boolean
  review_count: number
  missing: Record<string, { label: string; count: number }>
}

export type FamilyContactWorkspace = {
  contacts: FamilyContact[]
  policy: FamilyContactPolicy
  requirements: ContactRequirements
  exception: { reason: string; expires_at: string } | null
  changes: ContactChange[]
  capabilities: Record<
    | "create"
    | "update"
    | "remove"
    | "next_of_kin"
    | "emergency_contact"
    | "history"
    | "grant_exception"
    | "manage_policy",
    boolean
  >
}

export const MY_FAMILY_CONTACTS_URL = "/dashboard/me/profile?tab=personal&section=family-contacts#family-contacts"
export const FAMILY_CONTACT_POLICY_PERMISSION = "employee_family_contacts:manage-policy"

export function familyContactPath(employeeId?: number) {
  return employeeId === undefined ? "/api/me/family-contacts" : `/api/employees/${employeeId}/family-contacts`
}

export async function familyContactRequest<T>(
  path: string,
  options: {
    token: string
    method?: "GET" | "POST" | "PATCH" | "DELETE"
    body?: Record<string, unknown>
    signal?: AbortSignal
  }
): Promise<T> {
  const result = await adminRequest<T | { data: T }>(path, options)
  return result && typeof result === "object" && "data" in result ? result.data : (result as T)
}

export function getContactFilter(value?: string | null): ContactFilter {
  const key = value?.trim().toLowerCase().replaceAll("-", "_")
  if (key === "relative" || key === "relatives") return "relative"
  if (key === "next_of_kin" || key === "nextofkin") return "next_of_kin"
  if (key === "emergency_contact" || key === "emergency_contacts") return "emergency_contact"
  return "all"
}
