import { redirect } from "next/navigation"

export default function OfficialDutyBusinessTripsPage() {
  redirect("/dashboard/official-duty/activities?type=BUSINESS_TRIP")
}
