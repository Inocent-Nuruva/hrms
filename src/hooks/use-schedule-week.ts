"use client"

import { useEffect, useMemo, useState } from "react"

import { adminRequest, listDatedSchedules, type AdminRecord } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"

/** One person's expected day, as attendance and payroll work it out. */
export type PlannedDay = {
  employee_id: number
  date: string
  status: "WORK" | "OFF" | "HOLIDAY" | "NONE"
  source: string
  shift_id: number | null
  schedule_name: string | null
  starts_at: string | null
  ends_at: string | null
  holiday_name: string | null
  note: string | null
  availability: Array<"ON_CALL" | "STANDBY">
}

const EMPLOYEES_PER_REQUEST = 50

type ScheduleWeek = { key: string; dated: AdminRecord[]; planned: Map<string, PlannedDay>; error: string; done: boolean }

/** Loads the visible dates: day changes that can be edited, and the resolved plan behind them. */
export function useScheduleWeek(employees: AdminRecord[], from: string, through: string, version: number) {
  const employeeIds = useMemo(
    () => [...new Set(employees.map((employee) => Number(employee.id)).filter((id) => Number.isInteger(id) && id > 0))].join(","),
    [employees],
  )
  const key = `${from}:${through}:${employeeIds}`
  const request = `${key}:${version}`
  const [week, setWeek] = useState<ScheduleWeek>()
  const [finished, setFinished] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const token = readStoredSessionTokens().accessToken ?? ""

    const load = async () => {
      let dated: AdminRecord[] = []
      const planned = new Map<string, PlannedDay>()
      let error = ""
      try {
        dated = await listDatedSchedules(token, from, through, signal)
        const ids = employeeIds ? employeeIds.split(",") : []
        for (let start = 0; start < ids.length; start += EMPLOYEES_PER_REQUEST) {
          const query = new URLSearchParams({ from, through, employee_ids: ids.slice(start, start + EMPLOYEES_PER_REQUEST).join(",") })
          const days = await adminRequest<PlannedDay[]>(`/api/attendance/schedule-calendar?${query}`, { token, signal, cacheTtlMs: 0 })
          days.forEach((day) => planned.set(`${day.employee_id}:${day.date}`, day))
          if (signal.aborted) return
          const loadedSoFar = new Map(planned)
          // A refresh keeps the week on screen until everything is back.
          setWeek((current) => current?.key === key && current.done
            ? current
            : { key, dated, planned: loadedSoFar, error: "", done: false })
        }
      } catch (problem) {
        error = problem instanceof Error ? problem.message : "Could not load this week's schedules."
      }
      if (signal.aborted) return
      setWeek((current) => error && current?.key === key
        ? { ...current, error }
        : { key, dated, planned, error, done: true })
      setFinished(request)
    }
    void load()
    return () => controller.abort()
  }, [employeeIds, from, key, request, through])

  const current = week?.key === key ? week : undefined
  return {
    dated: current?.dated ?? NO_ROWS,
    planned: current?.planned ?? NO_DAYS,
    error: current?.error ?? "",
    loading: finished !== request,
  }
}

const NO_ROWS: AdminRecord[] = []
const NO_DAYS = new Map<string, PlannedDay>()
