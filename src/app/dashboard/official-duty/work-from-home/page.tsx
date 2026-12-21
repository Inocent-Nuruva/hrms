import { redirect } from "next/navigation"

export default async function OfficialDutyWorkFromHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = new URLSearchParams({ type: "WORK_FROM_HOME" })
  for (const [key, value] of Object.entries(await searchParams)) {
    if (key === "type" || value === undefined) continue
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item)
  }
  if (!query.has("view")) query.set("view", "team")
  redirect(`/dashboard/official-duty/activities?${query}`)
}
