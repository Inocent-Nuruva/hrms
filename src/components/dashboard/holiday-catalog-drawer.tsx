"use client"

import * as React from "react"
import { CalendarStar20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FluentSelect } from "@/components/ui/fluent-select"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  getHolidayAutoLoad,
  updateHolidayAutoLoad,
  type HolidayAutoLoadSettings,
  deleteLeaveHoliday,
  getLeaveHolidayCatalog,
  importReviewedLeaveHolidays,
  type HolidayCatalogEntry,
  type HolidayCatalogResponse,
} from "@/lib/admin-api"
import { showErrorAlert } from "@/lib/error-alert"
import {
  defaultHolidayImportYear,
  HOLIDAY_IMPORT_COUNTRIES,
  holidayImportCountryLabel,
  type HolidayImportCountryCode,
} from "@/lib/holiday-catalog"
import { readStoredSessionTokens } from "@/lib/session-client"
import { showSuccessAlert } from "@/lib/success-alert"

type TypeFilter = "all" | "PUBLIC" | "RELIGIOUS"

const GROUPS: Array<{ type: HolidayCatalogEntry["type"]; label: string }> = [
  { type: "PUBLIC", label: "Public" },
  { type: "RELIGIOUS", label: "Religious" },
]

function entryKey(entry: Pick<HolidayCatalogEntry, "name" | "holiday_date">) {
  return `${entry.holiday_date}:${entry.name}`
}

function formatDay(date: string, withWeekday = true) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    ...(withWeekday ? { weekday: "short" as const } : {}),
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  })
}

function formatLongDay(date: string) {
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`
}

export type HolidayCatalogDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Shows the clean-up action for earlier imports the source no longer lists. */
  canDelete: boolean
  /** Called after holidays are added or removed, to reload the calendar. */
  onChanged: () => void | Promise<void>
}

/**
 * Loads public and religious holidays for a country and year (Google's holiday
 * calendar, with an offline list as fallback), lets HR review them, and adds
 * the approved ones to the shared company calendar.
 */
export function HolidayCatalogDrawer({ open, onOpenChange, canDelete, onChanged }: HolidayCatalogDrawerProps) {
  const [country, setCountry] = React.useState<HolidayImportCountryCode>("TZ")
  const [year, setYear] = React.useState(() => String(defaultHolidayImportYear()))
  const [catalog, setCatalog] = React.useState<HolidayCatalogResponse | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set())
  const [reference, setReference] = React.useState("")
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>("all")
  const [confirmCleanup, setConfirmCleanup] = React.useState(false)
  const [autoLoad, setAutoLoad] = React.useState<HolidayAutoLoadSettings | null>(null)
  const [autoLoadBusy, setAutoLoadBusy] = React.useState(false)

  const yearOptions = React.useMemo(() => {
    const current = new Date().getFullYear()
    return Array.from({ length: 6 }, (_, index) => String(current - 1 + index)).map((value) => ({
      value,
      label: value,
    }))
  }, [])

  const load = React.useCallback(async () => {
    const token = readStoredSessionTokens().accessToken
    if (!token) {
      setError("Authentication required. Please log in again.")
      return
    }
    setLoading(true)
    setError(null)
    setConfirmCleanup(false)
    try {
      const result = await getLeaveHolidayCatalog(token, country, Number(year))
      setCatalog(result)
      setSelected(new Set(result.holidays.filter((entry) => entry.status === "new").map(entryKey)))
    } catch (cause) {
      setCatalog(null)
      setSelected(new Set())
      setError(cause instanceof Error ? cause.message : "Could not load holidays.")
    } finally {
      setLoading(false)
    }
  }, [country, year])

  React.useEffect(() => {
    if (open) void load()
  }, [open, load])

  React.useEffect(() => {
    if (!open) return
    const token = readStoredSessionTokens().accessToken
    if (!token) return
    let current = true
    void getHolidayAutoLoad(token)
      .then((settings) => {
        if (!current) return
        setAutoLoad(settings)
        if (settings.enabled && settings.country) setCountry(settings.country as HolidayImportCountryCode)
      })
      .catch(() => {
        if (current) setAutoLoad(null)
      })
    return () => {
      current = false
    }
  }, [open])

  async function saveAutoLoad(enabled: boolean, nextCountry: HolidayImportCountryCode) {
    const token = readStoredSessionTokens().accessToken
    if (!token) return
    setAutoLoadBusy(true)
    try {
      const settings = await updateHolidayAutoLoad(token, { enabled, country: nextCountry })
      setAutoLoad(settings)
      showSuccessAlert(
        enabled
          ? `${holidayImportCountryLabel(nextCountry)} holidays will be added automatically. Next load: ${
              settings.next_load_on ? formatLongDay(settings.next_load_on) : "1 January"
            }.`
          : "Automatic holiday load is off.",
      )
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Could not change the automatic load.")
    } finally {
      setAutoLoadBusy(false)
    }
  }

  const closeDrawer = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setReference("")
      setConfirmCleanup(false)
    }
  }

  const holidays = catalog?.holidays ?? []
  const newEntries = holidays.filter((entry) => entry.status === "new")
  const approved = newEntries.filter((entry) => selected.has(entryKey(entry)))
  const provisionalApproved = approved.filter((entry) => entry.is_provisional).length
  const visibleNew = newEntries.filter((entry) => typeFilter === "all" || entry.type === typeFilter)
  const allVisibleSelected = visibleNew.length > 0 && visibleNew.every((entry) => selected.has(entryKey(entry)))
  const counts = {
    exists: holidays.filter((entry) => entry.status === "exists").length,
    moved: holidays.filter((entry) => entry.status === "moved").length,
  }
  const stale = catalog?.not_in_source ?? []
  const countryLabel = holidayImportCountryLabel(country)

  const toggle = (entry: HolidayCatalogEntry, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(entryKey(entry))
      else next.delete(entryKey(entry))
      return next
    })

  const toggleAllVisible = (checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const entry of visibleNew) {
        if (checked) next.add(entryKey(entry))
        else next.delete(entryKey(entry))
      }
      return next
    })

  async function addApproved() {
    const token = readStoredSessionTokens().accessToken
    if (!token || !approved.length || !reference.trim()) return
    setBusy(true)
    setError(null)
    try {
      const result = await importReviewedLeaveHolidays(token, {
        country,
        year: Number(year),
        approval_reference: reference.trim(),
        holidays: approved.map((entry) => ({
          name: entry.name,
          holiday_date: entry.holiday_date,
          type: entry.type,
          is_provisional: entry.is_provisional,
        })),
      })
      await onChanged()
      showSuccessAlert(
        `${plural(result.added, "holiday")} added for ${countryLabel} ${year}.` +
          (result.skipped ? ` ${result.skipped} already in the calendar.` : ""),
      )
      closeDrawer(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the holidays.")
    } finally {
      setBusy(false)
    }
  }

  async function removeStale() {
    const token = readStoredSessionTokens().accessToken
    if (!token || !stale.length) return
    setBusy(true)
    setError(null)
    let removed = 0
    try {
      for (const row of stale) {
        await deleteLeaveHoliday(token, row.id, { import_country_code: country, holiday_date: row.holiday_date })
        removed += 1
      }
      showSuccessAlert(`${plural(removed, "outdated holiday")} removed.`)
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Could not remove the outdated holidays.")
    } finally {
      setBusy(false)
      setConfirmCleanup(false)
      await onChanged()
      await load()
    }
  }

  return (
    <AppDrawer
      open={open}
      onOpenChange={closeDrawer}
      size="md"
      bodyClassName="space-y-4"
      icon={<CalendarStar20Regular />}
      busy={busy}
      title="Load public holidays"
      description="Load the public and religious holidays for a country and year, review them, then add them to the company calendar."
      footer={
        <>
          <button
            type="button"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm"
            onClick={() => closeDrawer(false)}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            onClick={() => void load()}
            disabled={loading || busy}
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
          <button
            type="button"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium !text-white disabled:cursor-not-allowed disabled:opacity-60"
            onClick={() => void addApproved()}
            disabled={loading || busy || approved.length === 0 || !reference.trim()}
          >
            {busy ? "Adding..." : `Add ${plural(approved.length, "holiday")}`}
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="block text-sm font-medium text-slate-700">Country</span>
          <FluentSelect
            ariaLabel="Country"
            className="w-full"
            value={country}
            disabled={busy}
            onChange={(value) => setCountry(value as HolidayImportCountryCode)}
            options={HOLIDAY_IMPORT_COUNTRIES.map((entry) => ({ value: entry.code, label: entry.label }))}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-sm font-medium text-slate-700">Year</span>
          <FluentSelect
            ariaLabel="Year"
            className="w-full"
            value={year}
            disabled={busy}
            onChange={setYear}
            options={yearOptions}
          />
        </label>
      </div>

      {autoLoad ? (
        <section
          aria-label="Automatic yearly load"
          className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">Load automatically every year</p>
              <p className="text-xs text-slate-600">
                {autoLoad.enabled && autoLoad.country
                  ? `On for ${holidayImportCountryLabel(autoLoad.country)}. Next load: ${
                      autoLoad.next_load_on ? formatLongDay(autoLoad.next_load_on) : "1 January"
                    }. Estimated dates are checked every Monday and updated when announced.`
                  : `Adds ${countryLabel}'s public holidays every 1 January and updates estimated dates every week. HR is notified of every change.`}
              </p>
            </div>
            <Switch
              size="sm"
              checked={autoLoad.enabled}
              disabled={autoLoadBusy}
              aria-label="Load public holidays automatically every year"
              onCheckedChange={(checked) =>
                void saveAutoLoad(
                  checked,
                  checked ? country : ((autoLoad.country as HolidayImportCountryCode | null) ?? country),
                )
              }
            />
          </div>
          {autoLoad.enabled && autoLoad.country && autoLoad.country !== country ? (
            <button
              type="button"
              className="text-xs font-medium text-primary underline underline-offset-2"
              disabled={autoLoadBusy}
              onClick={() => void saveAutoLoad(true, country)}
            >
              Use {countryLabel} instead
            </button>
          ) : null}
          {autoLoad.last_result?.load?.status === "done" || autoLoad.last_result?.check ? (
            <p className="text-xs text-slate-500">
              {autoLoad.last_result?.load?.status === "done"
                ? `Last load: ${autoLoad.last_result.load.year}, ${plural(autoLoad.last_result.load.added ?? 0, "holiday")} added${
                    autoLoad.last_result.load.source === "offline" ? " from the offline list" : ""
                  }. `
                : ""}
              {autoLoad.last_result?.check
                ? `Last check: ${formatLongDay(autoLoad.last_result.check.at)}, ${plural(autoLoad.last_result.check.updated, "date")} updated.`
                : ""}
            </p>
          ) : null}
        </section>
      ) : null}

      {error ? <p className="text-sm text-rose-600">{error}</p> : null}

      {loading && !catalog ? <p className="text-sm text-slate-600">Loading holidays...</p> : null}

      {catalog ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
            <span>
              {plural(holidays.length, "holiday")} found · {newEntries.length} new
              {counts.exists ? ` · ${counts.exists} already in the calendar` : ""}
              {counts.moved ? ` · ${counts.moved} recorded on another date` : ""}
            </span>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
              Source: {catalog.source === "google" ? "Google holiday calendar" : "Offline list"}
            </span>
          </div>

          {catalog.warning ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {catalog.warning}
            </p>
          ) : null}

          {stale.length ? (
            <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>
                {stale.length === 1 ? "1 holiday" : `${stale.length} holidays`} imported earlier for {countryLabel} {year}{" "}
                {stale.length === 1 ? "is" : "are"} not in this list. The date may have been wrong:
              </p>
              <ul className="list-disc pl-5">
                {stale.map((row) => (
                  <li key={row.id}>
                    {formatDay(row.holiday_date)} · {row.name}
                  </li>
                ))}
              </ul>
              {canDelete ? (
                <div className="flex gap-2">
                  {confirmCleanup ? (
                    <>
                      <button
                        type="button"
                        className="rounded-md bg-rose-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-60"
                        onClick={() => void removeStale()}
                        disabled={busy}
                      >
                        Confirm remove
                      </button>
                      <button
                        type="button"
                        className="rounded-md border border-amber-300 bg-white px-3 py-1 text-xs"
                        onClick={() => setConfirmCleanup(false)}
                        disabled={busy}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="rounded-md border border-rose-200 bg-white px-3 py-1 text-xs font-medium text-rose-700"
                      onClick={() => setConfirmCleanup(true)}
                      disabled={busy}
                    >
                      Remove {stale.length === 1 ? "it" : "them"}
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                className="size-4"
                checked={allVisibleSelected}
                disabled={busy || visibleNew.length === 0}
                onChange={(event) => toggleAllVisible(event.target.checked)}
              />
              Select all new
            </label>
            <div className="flex gap-1" role="group" aria-label="Show holiday type">
              {(["all", "PUBLIC", "RELIGIOUS"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={typeFilter === value}
                  className={
                    typeFilter === value
                      ? "rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-white"
                      : "rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                  }
                  onClick={() => setTypeFilter(value)}
                >
                  {value === "all" ? "All" : value === "PUBLIC" ? "Public" : "Religious"}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[22rem] space-y-3 overflow-y-auto rounded-md border p-3" aria-label="Holidays to add">
            {GROUPS.filter((group) => typeFilter === "all" || typeFilter === group.type).map((group) => {
              const rows = holidays.filter((entry) => entry.type === group.type)
              if (!rows.length) return null
              return (
                <section key={group.type} className="space-y-1.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.label}</h4>
                  {rows.map((entry) => {
                    const key = entryKey(entry)
                    const isNew = entry.status === "new"
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-2 text-sm ${isNew ? "" : "text-slate-400"}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4"
                          checked={isNew && selected.has(key)}
                          disabled={busy || !isNew}
                          onChange={(event) => toggle(entry, event.target.checked)}
                        />
                        <span className="w-24 shrink-0 tabular-nums">{formatDay(entry.holiday_date)}</span>
                        <span className="min-w-0 flex-1">
                          {entry.name}
                          {entry.status === "exists" ? (
                            <span className="ml-2 text-xs">
                              {entry.existing && entry.existing.name !== entry.name
                                ? `already added as “${entry.existing.name}”`
                                : "already added"}
                            </span>
                          ) : null}
                          {entry.status === "moved" && entry.existing ? (
                            <span className="ml-2 text-xs text-amber-700">
                              recorded on {formatDay(entry.existing.holiday_date, false)}; this source says{" "}
                              {formatDay(entry.holiday_date, false)}
                            </span>
                          ) : null}
                        </span>
                        {entry.is_provisional ? (
                          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                            Estimated
                          </span>
                        ) : null}
                      </label>
                    )
                  })}
                </section>
              )
            })}
            {!holidays.length ? <p className="text-sm text-slate-500">No holidays found for this year.</p> : null}
          </div>

          <label className="block space-y-1 text-sm">
            <span className="font-medium text-slate-700">Source or approval reference</span>
            <Input
              value={reference}
              maxLength={500}
              disabled={busy}
              placeholder="e.g. Government notice for the year, or HR sign-off"
              onChange={(event) => setReference(event.target.value)}
            />
          </label>
          {provisionalApproved ? (
            <p className="text-sm text-slate-600">
              {provisionalApproved === 1 ? "1 estimated date is" : `${provisionalApproved} estimated dates are`} saved as
              provisional. Edit {provisionalApproved === 1 ? "it" : "them"} when the government announces the final date.
            </p>
          ) : null}
        </>
      ) : null}
    </AppDrawer>
  )
}
