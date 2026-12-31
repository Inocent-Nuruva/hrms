"use client"

import * as React from "react"
import { FileSpreadsheetIcon, UserPlusIcon } from "lucide-react"

import { EmployeeImportView } from "@/components/dashboard/employee-import-view"
import { EmployeeRegisterForm } from "@/components/dashboard/employee-register-form"
import { PageShell, PageShellBody, PageShellHeader, PageShellTabs } from "@/components/dashboard/page-shell"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { EMPLOYEE_REGISTRATION_PERMISSION, hasPermission } from "@/lib/dashboard-permissions"

type RegistrationTab = "manual" | "import"

const TABS = [
  { id: "manual", label: "Manual registration", icon: UserPlusIcon },
  { id: "import", label: "Bulk import", icon: FileSpreadsheetIcon },
] as const

/**
 * Add employees: the shared page shell with Manual / Bulk import tabs.
 */
export function EmployeeRegistrationView({ initialBatchId }: { initialBatchId?: string }) {
  const actor = useDashboardActor()
  const importOnly = actor.ready && hasPermission(actor.permissionLabels, { permissions: ["employee_import:read-history"] }) &&
    !hasPermission(actor.permissionLabels, EMPLOYEE_REGISTRATION_PERMISSION)
  const [selectedTab, setSelectedTab] = React.useState<RegistrationTab>(initialBatchId ? "import" : "manual")
  const activeTab = importOnly ? "import" : selectedTab

  return (
    <PageShell>
        <PageShellHeader
          withTabs
          title="Add employees"
          description="Register one employee or validate and import an Excel employee list."
        />
      <PageShellTabs
        tabs={importOnly ? TABS.slice(1) : TABS}
        active={activeTab}
        onChange={setSelectedTab}
        ariaLabel="Employee registration mode"
        idPrefix="registration"
      />
      <PageShellBody idPrefix="registration" tabId={activeTab} flush={activeTab === "manual"}>
        {activeTab === "manual" ? <EmployeeRegisterForm /> : <EmployeeImportView initialBatchId={initialBatchId} />}
      </PageShellBody>
    </PageShell>
  )
}
