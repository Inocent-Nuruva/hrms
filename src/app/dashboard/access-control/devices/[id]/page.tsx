import { AttendanceDeviceDetailView } from "@/components/dashboard/attendance-device-detail-view"

export default async function AccessControlDeviceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string | string[] }>
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams])
  const showBiometricAccess = tab === "biometric-access"

  return <AttendanceDeviceDetailView key={`${id}:${showBiometricAccess}`} deviceId={id} showBiometricAccess={showBiometricAccess} />
}
