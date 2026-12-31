import { listEmployees, type AdminRecord } from "@/lib/admin-api"

/** Load every employee in the caller's authorized scope, showing each page as it arrives. */
export async function loadAssetEmployees(
  token: string,
  search: string,
  signal: AbortSignal,
  onPage: (employees: AdminRecord[]) => void,
) {
  const employees: AdminRecord[] = []
  const seen = new Set<number>()

  for (let page = 1; !signal.aborted; page += 1) {
    const result = await listEmployees(token, { page, limit: 100, search: search || undefined }, { signal })
    if (signal.aborted) return employees

    let added = 0
    for (const employee of result.rows) {
      const id = Number(employee.id)
      if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue
      seen.add(id)
      employees.push(employee)
      added += 1
    }
    onPage([...employees])

    if (
      result.rows.length === 0 ||
      added === 0 ||
      (result.totalPages !== null && page >= result.totalPages) ||
      (result.total !== null && employees.length >= result.total)
    ) return employees
  }
  return employees
}
