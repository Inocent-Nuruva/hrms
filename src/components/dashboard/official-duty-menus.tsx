"use client"

import { usePathname } from "next/navigation"
import { Menu, MenuButton, MenuItemLink, MenuList, MenuPopover, MenuTrigger } from "@fluentui/react-components"
import { Button } from "@/components/ui/button"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { canAccessDashboardRoute } from "@/lib/dashboard-permissions"

const root = "/dashboard/official-duty"

type MenuItem = { title: string; path: string }

function DutyPageMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const actor = useDashboardActor()
  const pathname = usePathname()
  const visible = items.filter(({ path }) => actor.ready &&
    canAccessDashboardRoute(root + path, actor.permissionLabels, actor.accessMode))

  if (!visible.length) return null

  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <MenuButton appearance="outline" size="small">{label}</MenuButton>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {visible.map(({ title, path }) => (
            <MenuItemLink key={path} href={root + path} aria-current={pathname === root + path ? "page" : undefined}>
              {title}
            </MenuItemLink>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  )
}

export function DutyFieldTools({ team = false, showRequests = false }: { team?: boolean; showRequests?: boolean }) {
  const items = team ? [
    { title: "Field overview", path: "/field/overview" },
    { title: "Team field visits", path: "/field/visits" },
    { title: "Visit map", path: "/field/map" },
  ] : [
    { title: "My field visits", path: "/my-field/visits" },
    { title: "My field plans", path: "/my-field/plans" },
    { title: "My follow-ups", path: "/my-field/follow-ups" },
  ]
  if (showRequests) items.unshift({ title: "Field requests", path: "/activities?type=FIELD_VISIT" + (team ? "&view=team" : "") })

  return <DutyPageMenu label="Field tools" items={items} />
}

export function DutyManageMenu() {
  return <DutyPageMenu label="Manage" items={[
    { title: "Field parties", path: "/field/parties" },
    { title: "Field policies & setup", path: "/field/setup" },
  ]} />
}

export function DailyReportScopeButton({ team = false }: { team?: boolean }) {
  const actor = useDashboardActor()
  if (!actor.ready || !canAccessDashboardRoute(root + "/team-activities", actor.permissionLabels, actor.accessMode)) return null

  return (
    <Button variant="outline" size="sm" render={<a href={root + (team ? "/daily-activities" : "/team-activities")} />}>
      {team ? "My Reports" : "Team Reports"}
    </Button>
  )
}
