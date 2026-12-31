import { z } from "zod"
import { apiRequest } from "@/services/api"

const id = z.number().int().positive()
const profileSchema = z.object({
  id,
  name: z.string(),
  slug: z.string(),
  status: z.enum(["active", "suspended"]),
  version: z.string(),
  legal_name: z.string(),
  registration_number: z.string(),
  contact_email: z.string(),
  contact_phone: z.string(),
  address: z.string(),
  workforce_reporting_enabled: z.boolean().optional(),
})

const companySchema = z.object({ id, name: z.string(), slug: z.string() })
const candidateSchema = z.object({ id, name: z.string(), email: z.string() })
const appointmentSchema = z.object({
  id,
  user_id: id,
  user_name: z.string(),
  role: z.enum(["ORGANIZATION_ADMIN", "CENTRAL_HR"]),
  all_companies: z.boolean(),
  company_ids: z.array(id),
  valid_from: z.iso.date(),
  valid_to: z.iso.date().nullable(),
  revoked_at: z.iso.datetime().nullable(),
})

export type OrganizationProfile = z.infer<typeof profileSchema>
export type OrganizationAppointment = z.infer<typeof appointmentSchema>
export type AppointmentCandidate = z.infer<typeof candidateSchema>

type CompanyInput = {
  company_name: string
  company_slug?: string
  admin_first_name: string
  admin_last_name: string
  admin_email: string
  admin_phone: string
  admin_password: string
}

type CentralHrInput = {
  user_id: number
  all_companies: boolean
  company_ids: number[]
  valid_from?: string
  valid_to?: string
  reason: string
}

export function organizationManagementApi(
  organizationId: number,
  token: string
) {
  const base = `/api/organizations/${organizationId}`
  return {
    profile: (signal: AbortSignal) =>
      apiRequest(`${base}/profile`, profileSchema, { token, signal }),
    saveProfile: (
      body: Omit<OrganizationProfile, "id" | "slug" | "status" | "workforce_reporting_enabled">,
      signal: AbortSignal
    ) =>
      apiRequest(`${base}/profile`, profileSchema, {
        token,
        signal,
        method: "PATCH",
        body,
      }),
    setWorkforce: (body: { version: string; enabled: boolean; reason: string }, signal: AbortSignal) =>
      apiRequest(`${base}/workforce-settings`, profileSchema, { token, signal, method: "PATCH", body }),
    provisionCompany: (body: CompanyInput, signal: AbortSignal) =>
      apiRequest(`${base}/companies`, companySchema, {
        token,
        signal,
        method: "POST",
        body,
      }),
    appointments: (signal: AbortSignal) =>
      apiRequest(`${base}/appointments`, z.array(appointmentSchema), {
        token,
        signal,
      }),
    candidates: (search: string, signal: AbortSignal) =>
      apiRequest(
        `${base}/appointment-candidates?${new URLSearchParams({ search })}`,
        z.array(candidateSchema),
        { token, signal }
      ),
    grantCentralHr: (body: CentralHrInput, signal: AbortSignal) =>
      apiRequest(
        `${base}/appointments`,
        appointmentSchema.omit({ user_name: true }),
        { token, signal, method: "POST", body: { ...body, role: "CENTRAL_HR" } }
      ),
    revoke: (appointmentId: number, reason: string, signal: AbortSignal) =>
      apiRequest(
        `${base}/appointments/${appointmentId}/revoke`,
        z.object({ id, revoked_at: z.iso.datetime() }),
        { token, signal, method: "POST", body: { reason } }
      ),
  }
}
