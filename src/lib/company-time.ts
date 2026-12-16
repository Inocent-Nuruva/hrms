const dayMs = 86_400_000

/** Minutes a time zone is ahead of UTC at a moment. */
function offsetAt(moment: number, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(moment).map(({ type, value }) => [type, Number(value)]))
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - moment) / 60_000)
}

/** A company-local date and time as the timestamp the API accepts. */
export function companyTimestamp(date: string, time: string, timeZone: string) {
  const local = Date.parse(`${date}T${time}:00Z`)
  const first = local - offsetAt(local, timeZone) * 60_000
  // The second pass settles times next to a daylight-saving change.
  return new Date(local - offsetAt(first, timeZone) * 60_000).toISOString().replace(".000Z", "Z")
}

/** Start and end timestamps of a period; an end at or before the start is the next day. */
export function companyPeriod(date: string, start: string, end: string, timeZone: string) {
  const endDate = end > start ? date : new Date(Date.parse(`${date}T00:00:00Z`) + dayMs).toISOString().slice(0, 10)
  return { starts_at: companyTimestamp(date, start, timeZone), ends_at: companyTimestamp(endDate, end, timeZone) }
}

/** Today's date in a time zone, or on this device when none is given. */
export function dateToday(timeZone?: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10)
}
