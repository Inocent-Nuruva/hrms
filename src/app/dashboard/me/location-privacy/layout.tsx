import { EmployeeWorkspaceLayout } from "@/components/dashboard/employee-workspace-layout";

export default function LocationPrivacyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <EmployeeWorkspaceLayout>{children}</EmployeeWorkspaceLayout>;
}
