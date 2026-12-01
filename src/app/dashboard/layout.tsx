import { Suspense } from "react"

import AdminDashboardView from "@/components/dashboard/admin-dashboard-view"
import { headers } from "next/headers"
import { DashboardShellSkeleton } from "@/components/ui/access-skeleton"

export async function generateMetadata() {
  return { title: decodeURIComponent((await headers()).get("x-hrms-page-title") ?? "Dashboard") }
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Suspense at the server layout boundary so any client child that uses
  // useSearchParams (or similar CSR hooks) can static-prerender cleanly.
  return (
    <Suspense fallback={<DashboardShellSkeleton />}>
      <AdminDashboardView>{children}</AdminDashboardView>
    </Suspense>
  )
}
