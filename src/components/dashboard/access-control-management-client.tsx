"use client"

import dynamic from "next/dynamic"
import type { AccessControlSectionKey } from "./access-control-management-view"

const AccessControlManagementView = dynamic(
  () =>
    import("@/components/dashboard/access-control-management-view").then(
      (module) => module.AccessControlManagementView
    ),
  { ssr: false }
)

export function AccessControlManagementClient({
  section,
  moduleTitle,
}: {
  section: AccessControlSectionKey
  moduleTitle?: string
}) {
  return <AccessControlManagementView section={section} moduleTitle={moduleTitle} />
}
