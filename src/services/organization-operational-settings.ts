import { z } from "zod"
import { apiRequest } from "@/services/api"

const retention = z.number().int().min(7).max(3650)
const defaults = z.object({
  attendance_queue_retention_days: retention.optional(),
  allow_hr_own_leave: z.boolean().optional(),
}).strict()
const settings = defaults.extend({ employee_number_prefix: z.string().regex(/^[A-Za-z0-9]{2,20}$/).optional() })
const row = z.object({ company_slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/), settings }).strict()
export const configurationFile = z.object({ rows: z.array(row).min(1).max(100) }).strict()
const previewRow = row.extend({
  company_name: z.string(),
  expected: defaults.extend({ employee_number_prefix: z.string().nullable().optional() }),
})
const sharedDefaults = z.object({
  revision: z.number().int().nonnegative(),
  settings: defaults,
  approval_reference: z.string().nullable(),
})
export type SharedOperationalDefaults = z.infer<typeof sharedDefaults>
export type OperationalSettings = z.infer<typeof settings>
export type ConfigurationRow = z.infer<typeof row>
export type ConfigurationPreview = z.infer<typeof previewRow>

export function organizationOperationalApi(organizationId: number, token: string) {
  const base = `/api/organizations/${organizationId}/portfolio/configuration`
  return {
    defaults: (signal: AbortSignal, manage = false) =>
      apiRequest(`${base}/defaults${manage ? "/manage" : ""}`, sharedDefaults, { token, signal }),
    publish: (revision: number, settings: OperationalSettings, approval_reference: string) =>
      apiRequest(`${base}/defaults/manage`, sharedDefaults, { token, method: "PUT", body: { revision, settings, approval_reference } }),
    preview: (rows: ConfigurationRow[], defaults_revision?: number) =>
      apiRequest(`${base}/preview`, z.object({ rows: z.array(previewRow) }), { token, method: "POST", body: { rows, defaults_revision } }),
    apply: (rows: ConfigurationPreview[], approval_reference: string, defaults_revision?: number) =>
      apiRequest(`${base}/apply`, z.object({ changed_companies: z.number().int().nonnegative() }), {
        token, method: "POST", body: {
          rows: rows.map(({ company_slug, settings, expected }) => ({ company_slug, settings, expected })),
          approval_reference, defaults_revision,
        },
      }),
  }
}
