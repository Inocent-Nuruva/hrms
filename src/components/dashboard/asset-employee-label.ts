import type { AdminRecord } from "@/lib/admin-api"

const text = (value: unknown) => value == null ? "" : String(value).trim()

export function assetEmployeeNumber(row: AdminRecord) {
  return text(row.employeeNo) || text(row.employee_no)
}

export function assetEmployeeName(row: AdminRecord) {
  const fullName = text(row.fullName) || text(row.full_name)
  const name = fullName || [row.firstName ?? row.first_name, row.middleName ?? row.middle_name, row.lastName ?? row.last_name]
    .map(text).filter(Boolean).join(" ")
  return name || assetEmployeeNumber(row) || `Employee #${text(row.id) || "unknown"}`
}

export function assetEmployeeOptionLabel(row: AdminRecord) {
  const name = assetEmployeeName(row)
  const number = assetEmployeeNumber(row)
  return number && number !== name ? `${name} (${number})` : name
}
