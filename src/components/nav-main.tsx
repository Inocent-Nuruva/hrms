"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  CounterBadge,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Nav,
  NavCategory,
  NavCategoryItem,
  NavItem,
  NavSubItemGroup,
  SplitNavItem,
  makeStyles,
  tokens,
} from "@fluentui/react-components"
import { Home24Regular, ArrowSort20Regular, Pin20Filled, Pin20Regular, type FluentIcon } from "@fluentui/react-icons"

import { useSidebar } from "@/components/ui/sidebar"
import type { AdminResourceKey } from "@/lib/admin-api"
import { routesNeedAttention } from "@/lib/notification-attention"

type NavMainNode = {
  title: string
  url?: string
  matchUrls?: string[]
  resource?: AdminResourceKey
  items?: NavMainNode[]
  disabled?: boolean
  activeIcon?: FluentIcon
}

type NavMainItem = NavMainNode & {
  icon?: FluentIcon
}

const OPEN_GROUPS_STORAGE_KEY = "hrms.sidebar.fluent-open-groups.v1"
const PINNED_LINKS_STORAGE_KEY = "hrms.sidebar.pinned-links.v1"
const NAV_SORT_STORAGE_KEY = "hrms.sidebar.sort-order.v1"
const NAV_USAGE_STORAGE_KEY = "hrms.sidebar.link-usage.v1"
const Home = Home24Regular

const useStyles = makeStyles({
  nav: {
    backgroundColor: "var(--sidebar)",
    color: "var(--sidebar-foreground)",
    fontFamily: 'var(--font-comfortaa), "Comfortaa", sans-serif',
    rowGap: 0,
  },
  iconBadge: {
    color: "var(--sidebar-icon-color)",
    display: "inline-flex",
    width: "24px",
    height: "24px",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    "& svg": {
      width: "22px",
      height: "22px",
      strokeWidth: "1.75",
    },
  },
  item: {
    minHeight: "42px",
    height: "auto",
    width: "calc(100% - 16px)",
    marginInline: "8px",
    paddingTop: "7px",
    paddingBottom: "7px",
    paddingInlineStart: "12px",
    paddingInlineEnd: "10px",
    columnGap: "11px",
    borderRadius: "9px",
    backgroundColor: "transparent",
    color: "var(--sidebar-foreground)",
    fontFamily: 'var(--font-comfortaa), "Comfortaa", sans-serif',
    fontSize: "14px",
    lineHeight: "21px",
    "& .fui-NavItem__icon": {
      minWidth: "18px",
      minHeight: "18px",
      fontSize: "18px",
    },
    "& .fui-NavCategoryItem__icon": {
      minWidth: "18px",
      minHeight: "18px",
      fontSize: "18px",
    },
    "& .fui-NavCategoryItem__expandIcon": {
      width: "16px",
      height: "16px",
      fontSize: "16px",
    },
    '&[data-active-category="true"] .fui-NavCategoryItem__icon': {
      color: "var(--sidebar-icon-color)",
    },
    '&[aria-current="page"], &[data-active="true"]': {
      color: "var(--sidebar-active-link-color)",
      fontWeight: 600,
      backgroundColor: "var(--sidebar-accent)",
      "&::after": {
        backgroundColor: "var(--sidebar-active-link-color) !important",
      },
      "& .fui-NavItem__icon": {
        color: "var(--sidebar-active-link-color)",
      },
    },
    "::after": {
      width: "3px",
      marginInlineStart: "-8px",
      backgroundColor: "var(--sidebar-active-link-color)",
    },
    ":hover": {
      backgroundColor: "var(--sidebar-hover, var(--sidebar-accent))",
    },
  },
  subItem: {
    minHeight: "36px",
    height: "auto",
    width: "calc(100% - 16px)",
    marginInline: "8px",
    paddingTop: "6px",
    paddingBottom: "6px",
    paddingInlineStart: "44px",
    paddingInlineEnd: "10px",
    borderRadius: "8px",
    backgroundColor: "transparent",
    color: "var(--sidebar-foreground)",
    fontFamily: 'var(--font-comfortaa), "Comfortaa", sans-serif',
    fontSize: "13px",
    lineHeight: "18px",
    '&[aria-current="page"], &[data-active="true"]': {
      color: "var(--sidebar-active-link-color)",
      fontWeight: 600,
      backgroundColor: "var(--sidebar-accent)",
      "&::after": {
        backgroundColor: "var(--sidebar-active-link-color) !important",
      },
      "& .fui-NavItem__icon": {
        color: "var(--sidebar-active-link-color)",
      },
    },
    "::after": {
      width: "3px",
      marginInlineStart: "-8px",
      backgroundColor: "var(--sidebar-active-link-color)",
    },
    ":hover": {
      backgroundColor: "var(--sidebar-hover, var(--sidebar-accent))",
    },
  },
  label: {
    display: "flex",
    flexGrow: 1,
    minWidth: 0,
    width: "100%",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    "& > span:first-child": {
      minWidth: 0,
      overflowWrap: "anywhere",
      whiteSpace: "normal",
    },
  },
  splitItem: {
    marginInline: "8px",
    backgroundColor: "transparent",
    ":hover": {
      backgroundColor: "transparent",
    },
    ":active": {
      backgroundColor: "transparent",
    },
  },
  pinButton: {
    display: "inline-flex",
    marginLeft: "auto",
    alignItems: "center",
    justifyContent: "center",
    width: "22px",
    height: "22px",
    padding: 0,
    border: 0,
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: "transparent",
    color: "var(--sidebar-icon-color)",
    cursor: "pointer",
    opacity: 0,
    ":hover": {
      backgroundColor: "var(--sidebar-hover)",
      color: "var(--sidebar-active-link-color)",
    },
    ":focus-visible": {
      opacity: 1,
      outlineStyle: "solid",
      outlineWidth: "2px",
      outlineColor: "var(--sidebar-ring)",
    },
  },
  pinButtonPinned: {
    color: "var(--sidebar-active-link-color)",
    opacity: 1,
  },
  pinButtonFixed: {
    color: "var(--sidebar-icon-color)",
    cursor: "default",
    opacity: 1,
  },
  arranger: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 0,
    padding: "14px 16px 7px",
  },
  sectionLabel: {
    padding: "0",
    color: "var(--sidebar-section-foreground, var(--muted-foreground))",
    fontFamily: 'var(--font-comfortaa), "Comfortaa", sans-serif',
    fontSize: "11px",
    fontWeight: 700,
    letterSpacing: "0.09em",
    textTransform: "uppercase",
  },
  arrangerButton: {
    display: "inline-flex",
    alignItems: "center",
    width: "28px",
    height: "28px",
    padding: 0,
    border: 0,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: "transparent",
    color: "var(--sidebar-foreground)",
    cursor: "pointer",
    fontFamily: 'var(--font-comfortaa), "Comfortaa", sans-serif',
    fontSize: "11px",
    ":hover": {
      backgroundColor: "var(--sidebar-hover)",
      color: "var(--sidebar-active-link-color)",
    },
  },
})

type NavSortOrder = "alpha-asc" | "alpha-desc" | "usage" | "random"

const NAV_SORT_LABELS: Record<NavSortOrder, string> = {
  "alpha-asc": "A–Z",
  "alpha-desc": "Z–A",
  usage: "Most used",
  random: "Random",
}

function normalizedPath(url: string) {
  const path = url.split("?")[0] ?? url
  return path.endsWith("/") && path.length > 1 ? path.slice(0, -1) : path
}

function pathMatches(url: string | undefined, currentPath: string): boolean {
  if (!url) return false
  const candidate = normalizedPath(url)
  const current = normalizedPath(currentPath)
  if (candidate === "/dashboard/me") return current === candidate
  return current === candidate || current.startsWith(`${candidate}/`)
}

function nodeContainsCurrentPath(node: NavMainNode, currentPath: string): boolean {
  return (
    pathMatches(node.url, currentPath) ||
    (node.matchUrls ?? []).some((url) => pathMatches(url, currentPath)) ||
    (node.items ?? []).some((child) => nodeContainsCurrentPath(child, currentPath))
  )
}

function categoryValue(item: NavMainNode) {
  return `category:${item.title}`
}

function nodeNeedsAttention(node: NavMainNode, attentionUrls: string[]): boolean {
  const ownUrls = [node.url, ...(node.matchUrls ?? [])].filter(
    (url): url is string => Boolean(url),
  )
  return routesNeedAttention(ownUrls, attentionUrls) ||
    (node.items ?? []).some((child) => nodeNeedsAttention(child, attentionUrls))
}

function AttentionLabel({
  title,
  attention,
  className,
  pinButtonClassName,
  fixedPinned = false,
  pinButtonFixedClassName,
}: {
  title: string
  attention: boolean
  className: string
  pinButtonClassName?: string
  fixedPinned?: boolean
  pinButtonFixedClassName?: string
}) {
  return (
    <span className={className}>
      <span>{title}</span>
      {attention ? (
        <CounterBadge
          dot
          size="tiny"
          color="danger"
          aria-label={`${title} needs attention`}
          title="Unread attention — clears when its page is opened"
        />
      ) : null}
      {fixedPinned ? (
        <span
          className={`${pinButtonClassName ?? ""} ${pinButtonFixedClassName ?? ""}`}
          title="Pinned by default"
          aria-label="Pinned by default"
        >
          <Pin20Filled />
        </span>
      ) : null}
    </span>
  )
}

function collectLeafNodes(nodes: NavMainNode[]): NavMainNode[] {
  return nodes.flatMap((node) =>
    node.items?.length ? collectLeafNodes(node.items) : node.url ? [node] : [],
  )
}

function collectPinnableNodes(nodes: NavMainNode[]): NavMainNode[] {
  return nodes.flatMap((node) =>
    node.items?.length ? collectPinnableNodes(node.items) : node.url ? [node] : [],
  )
}

function selectedNavValue(items: NavMainItem[], currentPath: string) {
  if (normalizedPath(currentPath) === "/dashboard") return "/dashboard"
  return collectLeafNodes(items)
    .map((node) => ({
      node,
      matchLength: [node.url, ...(node.matchUrls ?? [])]
        .filter((url): url is string => Boolean(url) && pathMatches(url, currentPath))
        .reduce(
          (longest, url) => Math.max(longest, normalizedPath(url).length),
          -1,
        ),
    }))
    .filter(({ matchLength }) => matchLength >= 0)
    .sort((left, right) => right.matchLength - left.matchLength)[0]?.node.url
}

function renderSubItems(
  nodes: NavMainNode[],
  subItemClassName: string,
  labelClassName: string,
  attentionUrls: string[],
  pinnedUrls: string[],
  togglePin: (url: string) => void,
  pinButtonClassName: string,
  splitItemClassName: string,
): React.ReactNode {
  return nodes.map((node) => {
    const key = `${node.title}-${node.url ?? "section"}`

    if (node.items?.length) {
      return renderSubItems(
        node.items,
        subItemClassName,
        labelClassName,
        attentionUrls,
        pinnedUrls,
        togglePin,
        pinButtonClassName,
        splitItemClassName,
      )
    }

    if (!node.url) return null
    if (pinnedUrls.includes(node.url)) return null

    return (
      <SplitNavItem
        key={key}
        className={splitItemClassName}
        navItem={{ value: node.url, disabled: node.disabled, className: subItemClassName }}
        toggleButton={{
          checked: false,
          icon: <Pin20Regular />,
          className: pinButtonClassName,
          "aria-label": `Pin ${node.title}`,
          title: `Pin ${node.title}`,
          onClick: () => togglePin(node.url!),
        }}
      >
        <AttentionLabel
          title={node.title}
          attention={nodeNeedsAttention(node, attentionUrls)}
          className={labelClassName}
        />
      </SplitNavItem>
    )
  })
}

export function NavMain({
  items,
  attentionUrls = [],
}: {
  items: NavMainItem[]
  attentionUrls?: string[]
  activeResource?: AdminResourceKey
  onSelectResource?: (resource: AdminResourceKey) => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const styles = useStyles()
  const currentPath = pathname ?? "/dashboard"
  const selectedValue = selectedNavValue(items, currentPath) ?? ""
  const selectedCategory = items.find(
    (item) => item.items?.length && nodeContainsCurrentPath(item, currentPath),
  )
  const activeCategoryValue = selectedCategory ? categoryValue(selectedCategory) : ""
  const [openCategories, setOpenCategories] = React.useState<string[]>([])
  const [pinnedUrls, setPinnedUrls] = React.useState<string[]>([])
  const [sortOrder, setSortOrder] = React.useState<NavSortOrder>("alpha-asc")
  const [randomOrder, setRandomOrder] = React.useState<string[]>([])
  const [linkUsage, setLinkUsage] = React.useState<Record<string, number>>({})
  const pinnableNodes = React.useMemo(() => collectPinnableNodes(items.filter((item) => item.title !== "My dashboard")), [items])
  const todoItem = React.useMemo(() => items.find((item) => item.title === "To do"), [items])
  const myDashboardItem = React.useMemo(() => items.find((item) => item.title === "My dashboard"), [items])
  const pinnedItems = React.useMemo(
    () => pinnedUrls
      .map((url) => pinnableNodes.find((node) => node.url === url))
      .filter((node): node is NavMainNode & { url: string } => Boolean(node?.url)),
    [pinnableNodes, pinnedUrls],
  )
  const arrangedItems = React.useMemo(() => {
    const compareTitle = (left: NavMainItem, right: NavMainItem) =>
      left.title.localeCompare(right.title, undefined, { sensitivity: "base" })
    const next = items.filter((item) => item.title !== "To do" && item.title !== "My dashboard")

    if (sortOrder === "alpha-desc") return next.sort((left, right) => compareTitle(right, left))
    if (sortOrder === "usage") {
      return next.sort((left, right) => {
        const leftUsage = [left.url, ...(left.matchUrls ?? [])]
          .filter((url): url is string => Boolean(url))
          .reduce((total, url) => total + (linkUsage[url] ?? 0), 0)
        const rightUsage = [right.url, ...(right.matchUrls ?? [])]
          .filter((url): url is string => Boolean(url))
          .reduce((total, url) => total + (linkUsage[url] ?? 0), 0)
        return rightUsage - leftUsage || compareTitle(left, right)
      })
    }
    if (sortOrder === "random") {
      const position = new Map(randomOrder.map((title, index) => [title, index]))
      return next.sort((left, right) =>
        (position.get(left.title) ?? Number.MAX_SAFE_INTEGER) -
        (position.get(right.title) ?? Number.MAX_SAFE_INTEGER),
      )
    }
    return next.sort(compareTitle)
  }, [items, linkUsage, randomOrder, sortOrder])

  const navigateTo = React.useCallback(
    (url: string) => {
      setLinkUsage((current) => ({ ...current, [url]: (current[url] ?? 0) + 1 }))
      const destinationGroup = items.find((item) => item.items?.length && nodeContainsCurrentPath(item, url))
      setOpenCategories(destinationGroup ? [categoryValue(destinationGroup)] : [])
      router.push(url)
      if (isMobile) setOpenMobile(false)
    },
    [isMobile, items, router, setOpenMobile],
  )

  const togglePin = React.useCallback((url: string) => {
    setPinnedUrls((current) =>
      current.includes(url) ? current.filter((item) => item !== url) : [...current, url],
    )
  }, [])

  const applySortOrder = React.useCallback((nextOrder: NavSortOrder) => {
    setSortOrder(nextOrder)
    if (nextOrder === "random") {
      setRandomOrder((current) => {
        const source = current.length === items.length ? [...current] : items.map((item) => item.title)
        for (let index = source.length - 1; index > 0; index -= 1) {
          const target = Math.floor(Math.random() * (index + 1))
          ;[source[index], source[target]] = [source[target]!, source[index]!]
        }
        return source
      })
    }
  }, [items])

  React.useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const stored = JSON.parse(
        window.localStorage.getItem(PINNED_LINKS_STORAGE_KEY) ?? "[]",
      ) as unknown
      if (Array.isArray(stored)) {
        setPinnedUrls(
          stored.filter(
            (value): value is string =>
              typeof value === "string" && pinnableNodes.some((node) => node.url === value),
          ),
        )
      }
    } catch {
      // Ignore invalid navigation preferences.
    }
  }, [pinnableNodes])

  React.useEffect(() => {
    if (typeof window === "undefined") return
    const storedSort = window.localStorage.getItem(NAV_SORT_STORAGE_KEY)
    if (storedSort === "alpha-asc" || storedSort === "alpha-desc" || storedSort === "usage") {
      setSortOrder(storedSort)
    }
    try {
      const storedUsage = JSON.parse(window.localStorage.getItem(NAV_USAGE_STORAGE_KEY) ?? "{}") as unknown
      if (storedUsage && typeof storedUsage === "object" && !Array.isArray(storedUsage)) {
        setLinkUsage(
          Object.fromEntries(
            Object.entries(storedUsage).filter(([, value]) => typeof value === "number" && value >= 0),
          ),
        )
      }
    } catch {
      // Ignore invalid navigation preferences.
    }
  }, [])

  // A deep link opens its group and closes any previously expanded group.
  React.useEffect(() => {
    setOpenCategories(activeCategoryValue ? [activeCategoryValue] : [])
  }, [activeCategoryValue])

  React.useEffect(() => {
    window.localStorage.setItem(OPEN_GROUPS_STORAGE_KEY, JSON.stringify(openCategories))
  }, [openCategories])

  React.useEffect(() => {
    if (typeof window === "undefined") return
    window.localStorage.setItem(PINNED_LINKS_STORAGE_KEY, JSON.stringify(pinnedUrls))
  }, [pinnedUrls])

  React.useEffect(() => {
    if (typeof window === "undefined" || sortOrder === "random") return
    window.localStorage.setItem(NAV_SORT_STORAGE_KEY, sortOrder)
  }, [sortOrder])

  React.useEffect(() => {
    if (typeof window === "undefined") return
    window.localStorage.setItem(NAV_USAGE_STORAGE_KEY, JSON.stringify(linkUsage))
  }, [linkUsage])

  return (
    <Nav
      aria-label="Main navigation"
      density="small"
      selectedValue={selectedValue}
      openCategories={openCategories}
      className={`${styles.nav} w-full min-w-0`}
      onNavCategoryItemToggle={(_event, data) => {
        const value = String(data.categoryValue ?? data.value)
        setOpenCategories((current) =>
          current.includes(value)
            ? []
            : [value],
        )
      }}
      onNavItemSelect={(_event, data) => {
        const url = String(data.value)
        if (url.startsWith("/")) navigateTo(url)
      }}
    >
      <NavItem
        value="/dashboard"
        icon={<span className={styles.iconBadge} aria-hidden="true"><Home /></span>}
        className={styles.item}
      >
        <AttentionLabel
          title="Dashboard"
          attention={routesNeedAttention(["/dashboard"], attentionUrls)}
          className={styles.label}
        />
      </NavItem>

      {myDashboardItem?.url && (
        <NavItem
          value={myDashboardItem.url}
          icon={<span className={styles.iconBadge} aria-hidden="true"><Home /></span>}
          className={styles.item}
        >
          <AttentionLabel title={myDashboardItem.title} attention={false} className={styles.label} />
        </NavItem>
      )}

      {todoItem?.items?.length ? (() => {
        const isActive = nodeContainsCurrentPath(todoItem, currentPath)
        const Icon = todoItem.icon ?? todoItem.activeIcon
        const value = categoryValue(todoItem)
        return (
          <NavCategory key={value} value={value}>
            <NavCategoryItem
              icon={Icon ? <span className={styles.iconBadge} aria-hidden="true"><Icon /></span> : undefined}
              className={styles.item}
              data-active-category={isActive ? "true" : undefined}
            >
              <AttentionLabel
                title={todoItem.title}
                attention={nodeNeedsAttention(todoItem, attentionUrls)}
                className={styles.label}
                fixedPinned
                pinButtonClassName={styles.pinButton}
                pinButtonFixedClassName={styles.pinButtonFixed}
              />
            </NavCategoryItem>
            <NavSubItemGroup className="!overflow-visible">
              {renderSubItems(
                todoItem.items,
                styles.subItem,
                styles.label,
                attentionUrls,
                pinnedUrls,
                togglePin,
                styles.pinButton,
                styles.splitItem,
              )}
            </NavSubItemGroup>
          </NavCategory>
        )
      })() : null}

      {pinnedItems.map((item) => (
        <SplitNavItem
          key={`pinned-${item.url}`}
          className={styles.splitItem}
          navItem={{
            value: item.url,
            disabled: item.disabled,
            icon: <span className={styles.iconBadge} aria-hidden="true"><Pin20Filled /></span>,
            className: styles.item,
          }}
          toggleButton={{
            checked: true,
            icon: <Pin20Filled />,
            className: styles.pinButtonPinned,
            "aria-label": `Unpin ${item.title}`,
            title: `Unpin ${item.title}`,
            onClick: () => togglePin(item.url),
          }}
        >
          <AttentionLabel
            title={item.title}
            attention={nodeNeedsAttention(item, attentionUrls)}
            className={styles.label}
          />
        </SplitNavItem>
      ))}

      <div className={styles.arranger}>
        <span className={styles.sectionLabel}>Workspaces</span>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <button
              type="button"
              className={styles.arrangerButton}
              aria-label={`Arrange navigation links, currently ${NAV_SORT_LABELS[sortOrder]}`}
              title={`Arrange links (${NAV_SORT_LABELS[sortOrder]})`}
            >
              <ArrowSort20Regular />
            </button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => applySortOrder("alpha-asc")}>Alphabetical: A–Z</MenuItem>
              <MenuItem onClick={() => applySortOrder("alpha-desc")}>Alphabetical: Z–A</MenuItem>
              <MenuItem onClick={() => applySortOrder("usage")}>Most used</MenuItem>
              <MenuItem onClick={() => applySortOrder("random")}>Randomize</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>

      {arrangedItems.map((group) => {
        const visibleDestinations = group.items?.length
          ? collectPinnableNodes(group.items).filter((node) => node.url && !pinnedUrls.includes(node.url))
          : []
        if (group.items?.length && visibleDestinations.length === 0) return null
        // Keep the module name even when it links directly to its only destination.
        const item: NavMainItem = visibleDestinations.length === 1
          ? { ...group, ...visibleDestinations[0], title: group.title, items: undefined }
          : group
        const isActive = nodeContainsCurrentPath(item, currentPath)
        const Icon = item.icon ?? item.activeIcon

        if (item.items?.length) {
          const value = categoryValue(item)
          const isActiveCategory = isActive
          return (
            <NavCategory key={value} value={value}>
              <NavCategoryItem
              icon={Icon ? <span className={styles.iconBadge} aria-hidden="true"><Icon /></span> : undefined}
                className={styles.item}
                data-active-category={isActiveCategory ? "true" : undefined}
              >
                <AttentionLabel
                  title={item.title}
                  attention={item.title === "Attendance" ? false : nodeNeedsAttention(item, attentionUrls)}
                  className={styles.label}
                />
              </NavCategoryItem>
              <NavSubItemGroup className="!overflow-visible">
                {renderSubItems(
                  item.items,
                  styles.subItem,
                  styles.label,
                  attentionUrls,
                  pinnedUrls,
                  togglePin,
                  styles.pinButton,
                  styles.splitItem,
                )}
              </NavSubItemGroup>
            </NavCategory>
          )
        }

        if (!item.url) return null
        if (pinnedUrls.includes(item.url)) return null

        return (
          <SplitNavItem
            key={`${item.title}-${item.url}`}
            className={styles.splitItem}
            navItem={{
              value: item.url,
              icon: Icon ? <span className={styles.iconBadge} aria-hidden="true"><Icon /></span> : undefined,
              disabled: item.disabled,
              className: styles.item,
            }}
            toggleButton={{
              checked: false,
              icon: <Pin20Regular />,
              className: styles.pinButton,
              "aria-label": `Pin ${item.title}`,
              title: `Pin ${item.title}`,
              onClick: () => togglePin(item.url!),
            }}
          >
            <AttentionLabel
              title={item.title}
              attention={nodeNeedsAttention(item, attentionUrls)}
              className={styles.label}
            />
          </SplitNavItem>
        )
      })}
    </Nav>
  )
}
