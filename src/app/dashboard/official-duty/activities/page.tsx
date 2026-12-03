import { AttendanceBusinessTripsView } from "@/components/dashboard/attendance-business-trips-view"

export default async function OfficialDutyActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; new?: string }>
}) {
  const params = await searchParams
  return <AttendanceBusinessTripsView key={`${params.type ?? "all"}:${params.new ?? ""}`} initialType={params.type} createInitially={params.new === "1"} />
}
