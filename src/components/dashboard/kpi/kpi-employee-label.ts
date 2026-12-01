import type { AdminRecord } from "@/lib/admin-api"

export function kpiEmployeeLabel(row: AdminRecord): string {
  const read = (...keys: string[]) => keys.map((key) => row[key]).find((value): value is string => typeof value === "string" && !!value.trim())?.trim() ?? ""
  const name = read("full_name", "fullName", "name") || [read("first_name", "firstName"), read("last_name", "lastName")].filter(Boolean).join(" ")
  const membership = row.company_user && typeof row.company_user === "object" ? row.company_user as AdminRecord : null
  const user = membership?.user && typeof membership.user === "object" ? membership.user as AdminRecord : null
  const email = read("email", "work_email", "workEmail") || (typeof user?.email === "string" ? user.email : "")
  return [name || email || `Employee #${row.id}`, name && email ? `(${email})` : ""].filter(Boolean).join(" ")
}
