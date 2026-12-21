import { AUTH_STORAGE_KEYS } from "@/utils/constants"
export function readKpiToken() {
  if (typeof window === "undefined") return ""
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEYS.tokens)
    const tokens = raw ? JSON.parse(raw) as { accessToken?: string; access_token?: string } : null
    return tokens?.accessToken ?? tokens?.access_token ?? window.localStorage.getItem("hrms.admin.accessToken") ?? ""
  } catch { return window.localStorage.getItem("hrms.admin.accessToken") ?? "" }
}

export async function readKpiWorkspace<T>(token: string, read: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const changed = () => signal?.aborted || readKpiToken() !== token
  for (let attempt = 0; ; attempt++) {
    if (changed()) throw new DOMException("The operation was aborted.", "AbortError")
    try {
      const value = await read()
      if (changed()) throw new DOMException("The operation was aborted.", "AbortError")
      return value
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "AbortError" || changed() || attempt >= 3) throw error
      // Session hydration clears the admin GET cache before the workspace finishes its first read.
      await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)))
    }
  }
}
// The public flag is frozen into the frontend build. The backend enforces its own
// KPI_ENABLED switch and remains the authority for access to every record.
export const kpiEnabled = process.env.NEXT_PUBLIC_KPI_ENABLED !== "false"
export const scorecardsEnabled = kpiEnabled
export const achievementsEnabled = kpiEnabled
export const evaluationsEnabled = kpiEnabled
export const analyticsEnabled = kpiEnabled
export const reportsEnabled = kpiEnabled
