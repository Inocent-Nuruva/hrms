import { AttendanceBusinessTripsView } from "@/components/dashboard/attendance-business-trips-view"

export default async function OfficialDutyActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; new?: string; view?: string; request?: string }>
}) {
  const params = await searchParams
  return (
    <AttendanceBusinessTripsView
      key={`${params.type ?? "all"}:${params.new ?? ""}:${params.view ?? ""}:${params.request ?? ""}`}
      initialType={params.type}
      createInitially={params.new === "1"}
      initialView={params.view === "team" ? "team" : "mine"}
      initialRequest={params.request}
    />
  )
}
