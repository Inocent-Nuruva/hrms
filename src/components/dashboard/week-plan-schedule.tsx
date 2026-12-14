const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

type WeekPlanSegment = {
  week?: unknown
  enable?: unknown
  TimeSegment?: { beginTime?: unknown; endTime?: unknown }
}

function readWeekPlanSegment(value: unknown, index: number) {
  if (!value || typeof value !== "object") return null

  const segment = value as WeekPlanSegment
  // Revisions store each segment as [day, slot, enabled, start, end].
  const [day, enabled, beginTime, endTime] = Array.isArray(value)
    ? [value[0], value[2], value[3], value[4]]
    : [segment.week, segment.enable, segment.TimeSegment?.beginTime, segment.TimeSegment?.endTime]

  if (typeof day !== "string" || typeof beginTime !== "string" || typeof endTime !== "string") {
    return null
  }

  const start = beginTime.replace(/^(\d{2}:\d{2}):00$/, "$1")
  const end = endTime.replace(/^(\d{2}:\d{2}):00$/, "$1")
  return {
    index,
    day: day.trim().toLowerCase(),
    enabled: enabled !== false,
    range: `${start}–${end}`,
    empty: start === "00:00" && end === "00:00",
  }
}

export function WeekPlanSchedule({ segments, enabled }: { segments: unknown; enabled?: unknown }) {
  const slots = (Array.isArray(segments) ? segments : [])
    .map(readWeekPlanSegment)
    .filter((slot) => slot !== null)

  return (
    <div className="space-y-2">
      {enabled === false && <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Week plan is disabled.</p>}
      <table className="w-full text-sm">
        <caption className="caption-top pb-2 text-left text-sm font-semibold text-foreground">Weekly schedule</caption>
        <thead className="border-y border-border bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th scope="col" className="w-28 px-3 py-2 font-semibold">Day</th>
            <th scope="col" className="px-3 py-2 font-semibold">Time segments</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-b border-border">
          {WEEKDAYS.map((day) => {
            const daySlots = slots.filter((slot) => slot.day === day.toLowerCase())
            const active = daySlots.filter((slot) => slot.enabled)
            const disabled = daySlots.filter((slot) => !slot.enabled)
            const disabledRanges = disabled.filter((slot) => !slot.empty).map((slot) => slot.range)
            return (
              <tr key={day}>
                <th scope="row" className="px-3 py-2 text-left align-top font-medium">{day}</th>
                <td className="space-y-1 px-3 py-2 align-top">
                  {active.length > 0 ? (
                    <ul className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                      {active.map((slot) => <li className="whitespace-nowrap" key={slot.index}>{slot.range}</li>)}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">No enabled segments</p>
                  )}
                  {disabled.length > 0 && (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {disabled.length} disabled {disabled.length === 1 ? "slot" : "slots"}
                      {disabledRanges.length > 0 && ` (${disabledRanges.join(", ")})`}
                    </p>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
