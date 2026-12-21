import { EnrollmentDetailView } from "@/components/dashboard/payroll-enrollment/enrollment-detail-view"

export default async function PayrollApprovalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  return <EnrollmentDetailView enrollmentId={id} listUrl="/dashboard/payroll/approvals" />
}
