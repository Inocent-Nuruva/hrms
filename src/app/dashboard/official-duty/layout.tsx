import { OfficialDutyNavigation } from "@/components/dashboard/official-duty-navigation"

export default function OfficialDutyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 max-w-full flex-col">
      <OfficialDutyNavigation />
      <div className="min-w-0 max-w-full">{children}</div>
    </div>
  )
}
